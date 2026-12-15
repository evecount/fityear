// FitYear server: preview, one-time Stripe Checkout, signature-verified
// webhook, token-gated plan + ICS, static files. Node built-ins only.
//
// Paid generation happens HERE, server-side, from answers stored at checkout
// time. The browser never receives the plan logic's paid output without a
// token whose order a verified webhook has marked paid.
//
// createApp({ store, stripe, core, config, now }) -> (req, res) handler.
// `core` is injected (main.mjs passes ../core/index.mjs) so tests can use a
// small fake. `stripe` may be omitted; a REST client is then built from
// config. `now` returns epoch ms and is injectable for tests.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, missingStripeEnv } from './config.mjs';
import { createMemoryStore } from './store.mjs';
import { createStripeClient, verifyWebhookSignature } from './stripe.mjs';

const DEFAULT_PUBLIC_DIR = resolve(fileURLToPath(new URL('../../public', import.meta.url)));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

export const sha256Hex = (s) => createHash('sha256').update(s).digest('hex');

function securityHeaders(res, { api }) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  // No CORS headers at all: same-origin only by default.
  res.setHeader('Content-Security-Policy', api
    ? "default-src 'none'; frame-ancestors 'none'"
    : "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
}

function sendJson(res, status, body) {
  securityHeaders(res, { api: true });
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const fail = (res, status, error, message, extra = {}) =>
  sendJson(res, status, { error, message, ...extra });

async function readBody(req, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error('body too large');
      err.code = 'BODY_TOO_LARGE';
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createApp({ store = createMemoryStore(), stripe, core, config = {}, now = () => Date.now() } = {}) {
  if (!core) throw new Error('createApp requires an injected core (see src/core/index.mjs)');
  const cfg = { ...DEFAULTS, ...config, rateLimits: { ...DEFAULTS.rateLimits, ...(config.rateLimits ?? {}) } };
  const publicDir = cfg.publicDir ? resolve(cfg.publicDir) : DEFAULT_PUBLIC_DIR;
  let stripeClient = stripe ?? null;
  const getStripe = () => (stripeClient ??= createStripeClient({ secretKey: cfg.stripeSecretKey }));

  // Fixed-window per-IP rate limits. In-memory, so per instance (documented).
  const buckets = new Map(); // `${name}:${ip}` -> { count, windowStart }
  function rateLimited(name, ip) {
    const { limit, windowMs } = cfg.rateLimits[name];
    const key = `${name}:${ip}`;
    const t = now();
    let b = buckets.get(key);
    if (!b || t - b.windowStart >= windowMs) {
      b = { count: 0, windowStart: t };
      buckets.set(key, b);
      if (buckets.size > 10000) { // opportunistic prune
        for (const [k, v] of buckets) if (t - v.windowStart >= windowMs) buckets.delete(k);
      }
    }
    b.count += 1;
    return b.count > limit;
  }

  const clientIp = (req) => {
    if (cfg.trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
    }
    return req.socket?.remoteAddress ?? 'unknown';
  };

  async function readJson(req, res) {
    let raw;
    try {
      raw = await readBody(req, cfg.maxBodyBytes);
    } catch (e) {
      fail(res, 413, 'body_too_large', 'Request body too large.');
      return null;
    }
    try {
      const parsed = JSON.parse(raw.toString('utf8') || '{}');
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
      return parsed;
    } catch {
      fail(res, 400, 'invalid_json', 'Request body must be a JSON object.');
      return null;
    }
  }

  // Validate + screen. Returns { answers, screening } or null after replying.
  function validateAndScreen(res, input) {
    const result = core.validateAnswers(input?.answers);
    if (!result.ok) {
      fail(res, 400, 'invalid_answers', 'Some answers are missing or invalid.', { errors: result.errors ?? [] });
      return null;
    }
    return { answers: result.answers, screening: core.assessScreening(result.answers) };
  }

  function orderFromToken(req) {
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
    if (!m) return { error: [401, 'missing_token', 'An access token is required.'] };
    const order = store.getOrderByTokenHash(sha256Hex(m[1].trim()));
    if (!order) return { error: [401, 'invalid_token', 'That access token is not recognised.'] };
    return { order };
  }

  // Paid, not revoked. Returns the order or null after replying.
  function requirePaidOrder(req, res) {
    const { order, error } = orderFromToken(req);
    if (error) { fail(res, ...error); return null; }
    if (order.status === 'refunded') {
      fail(res, 403, 'entitlement_revoked', 'This order was refunded, so the plan is no longer available.');
      return null;
    }
    if (order.status !== 'paid') {
      fail(res, 402, 'payment_required', 'Payment has not been confirmed for this order yet.');
      return null;
    }
    return order;
  }

  async function handlePreview(req, res) {
    if (rateLimited('preview', clientIp(req))) return fail(res, 429, 'rate_limited', 'Too many previews; try again in a few minutes.');
    const input = await readJson(req, res);
    if (!input) return;
    const checked = validateAndScreen(res, input);
    if (!checked) return;
    const { answers, screening } = checked;
    // No sample workout for someone the screening has stopped.
    sendJson(res, 200, {
      screening,
      preview: screening.status === 'ok' ? core.generatePreview(answers) : null,
      disclaimer: core.DISCLAIMER,
    });
  }

  async function handleCheckout(req, res) {
    if (rateLimited('checkout', clientIp(req))) return fail(res, 429, 'rate_limited', 'Too many checkout attempts; try again in a few minutes.');
    const input = await readJson(req, res);
    if (!input) return;
    const checked = validateAndScreen(res, input);
    if (!checked) return;
    const { answers, screening } = checked;
    if (screening.status !== 'ok') {
      // Screening gate: no order, no Stripe call, no money taken.
      return fail(res, 422, 'screening_refused', screening.message || 'FitYear is not suitable right now.', { screening });
    }
    const missing = missingStripeEnv(cfg);
    if (missing.length) {
      return fail(res, 503, 'stripe_not_configured', 'Payments are not configured yet.', { missing });
    }

    const accessToken = randomBytes(32).toString('base64url');
    const order = store.createOrderWithReservation(
      { id: `ord_${randomUUID()}`, answers, accessTokenHash: sha256Hex(accessToken) },
      {
        foundingCap: cfg.foundingCap, nowMs: now(), reservationTtlMs: cfg.reservationTtlMs,
        foundingAmountUsd: cfg.foundingAmountUsd, standardAmountUsd: cfg.standardAmountUsd,
      },
    );

    let session;
    try {
      session = await getStripe().createCheckoutSession({
        mode: 'payment', // one-time only, never a subscription
        line_items: [{
          price: order.tier === 'founding' ? cfg.priceFounding : cfg.priceStandard,
          quantity: 1,
        }],
        client_reference_id: order.id,
        metadata: { orderId: order.id }, // orderId ONLY: answers stay on this server
        payment_intent_data: { metadata: { orderId: order.id } },
        expires_at: Math.floor((now() + cfg.checkoutSessionTtlMs) / 1000),
        success_url: `${cfg.publicBaseUrl}${cfg.successPath}?orderId=${encodeURIComponent(order.id)}`,
        cancel_url: `${cfg.publicBaseUrl}${cfg.cancelPath}`,
      }, { idempotencyKey: `fityear-checkout-${order.id}` });
    } catch (e) {
      store.updateOrder(order.id, { status: 'checkout_failed' }); // frees any founding slot
      return fail(res, 502, 'stripe_error', 'Could not start checkout. Please try again.');
    }
    store.updateOrder(order.id, { checkoutSessionId: session.id });

    // The token is returned once, here. It is inactive until the webhook
    // confirms payment, and only its hash is stored.
    sendJson(res, 200, {
      orderId: order.id,
      tier: order.tier,
      amountUsd: order.amountUsd,
      checkoutUrl: session.url,
      accessToken,
    });
  }

  function markPaidFromSession(session) {
    const orderId = session.client_reference_id || session.metadata?.orderId;
    const order = orderId ? store.getOrder(orderId) : null;
    if (!order || order.status === 'paid' || order.status === 'refunded') return;
    if (session.payment_status !== 'paid') return;
    if (order.checkoutSessionId && session.id && order.checkoutSessionId !== session.id) return;
    // Defence in depth: the session must be for the amount this order was
    // priced at, when Stripe reports it.
    if (session.amount_total != null && session.amount_total !== order.amountUsd * 100) return;
    if (session.currency && session.currency !== 'usd') return;
    store.updateOrder(order.id, {
      status: 'paid', // confirms any founding slot permanently
      paidAt: now(),
      paymentIntentId: typeof session.payment_intent === 'string'
        ? session.payment_intent : session.payment_intent?.id ?? order.paymentIntentId,
      checkoutSessionId: session.id ?? order.checkoutSessionId,
    });
  }

  function applyWebhookEvent(event) {
    const obj = event.data?.object ?? {};
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        markPaidFromSession(obj);
        break;
      case 'checkout.session.expired': {
        const orderId = obj.client_reference_id || obj.metadata?.orderId;
        const order = orderId ? store.getOrder(orderId) : null;
        if (order?.status === 'pending') store.updateOrder(order.id, { status: 'expired' });
        break;
      }
      case 'charge.refunded': {
        const order = store.getOrderByPaymentIntent(
          typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id);
        if (!order) break;
        const fullyRefunded = obj.refunded === true
          || (obj.amount != null && obj.amount_refunded >= obj.amount);
        if (fullyRefunded && order.status === 'paid') {
          store.updateOrder(order.id, { status: 'refunded', refundedAt: now() });
        }
        break;
      }
      case 'payment_intent.payment_failed': {
        const order = (obj.metadata?.orderId && store.getOrder(obj.metadata.orderId))
          || store.getOrderByPaymentIntent(obj.id);
        if (order && order.status === 'pending') {
          // Record only: the buyer may still retry inside the same session.
          store.updateOrder(order.id, {
            lastPaymentFailure: {
              at: now(),
              code: obj.last_payment_error?.code ?? null,
              message: obj.last_payment_error?.message ?? null,
            },
          });
        }
        break;
      }
      default:
        break; // unknown events are acknowledged, not errors
    }
  }

  async function handleWebhook(req, res) {
    if (!cfg.stripeWebhookSecret) return fail(res, 503, 'stripe_not_configured', 'Webhook secret is not configured.');
    let raw;
    try {
      raw = await readBody(req, cfg.maxWebhookBodyBytes);
    } catch {
      return fail(res, 413, 'body_too_large', 'Webhook body too large.');
    }
    if (!verifyWebhookSignature(raw, req.headers['stripe-signature'], cfg.stripeWebhookSecret,
      { nowMs: now(), toleranceSec: cfg.webhookToleranceSec })) {
      return fail(res, 400, 'invalid_signature', 'Webhook signature verification failed.');
    }
    let event;
    try { event = JSON.parse(raw.toString('utf8')); } catch {
      return fail(res, 400, 'invalid_json', 'Webhook body is not JSON.');
    }
    if (!event?.id || !event?.type) return fail(res, 400, 'invalid_event', 'Webhook event has no id/type.');
    // Idempotent by event id. Synchronous check -> apply -> record, so a
    // duplicate delivery in this process cannot double-apply.
    if (!store.hasProcessedEvent(event.id)) {
      applyWebhookEvent(event);
      store.recordProcessedEvent(event.id);
    }
    sendJson(res, 200, { received: true });
  }

  async function serveStatic(req, res, pathname) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return fail(res, 400, 'bad_path', 'Bad path.'); }
    if (rel === '/') rel = '/index.html';
    if (rel.split('/').some((p) => p.startsWith('.') && p.length > 1)) {
      return fail(res, 404, 'not_found', 'Not found.'); // no dotfiles
    }
    let filePath = resolve(join(publicDir, normalize(rel)));
    if (filePath !== publicDir && !filePath.startsWith(publicDir + sep)) {
      return fail(res, 404, 'not_found', 'Not found.'); // no traversal
    }
    let info;
    try {
      info = await stat(filePath);
    } catch {
      // A single-page frontend may handle the Stripe return itself.
      if (rel !== '/success.html') return fail(res, 404, 'not_found', 'Not found.');
      filePath = join(publicDir, 'index.html');
      try { info = await stat(filePath); } catch { return fail(res, 404, 'not_found', 'Not found.'); }
    }
    if (!info.isFile()) return fail(res, 404, 'not_found', 'Not found.');
    securityHeaders(res, { api: false });
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : await readFile(filePath));
  }

  return async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      const { pathname } = url;
      const route = `${req.method} ${pathname}`;

      if (route === 'GET /api/health') {
        return sendJson(res, 200, { ok: true, service: 'fityear', stripeConfigured: missingStripeEnv(cfg).length === 0 });
      }
      if (route === 'POST /api/preview') return await handlePreview(req, res);
      if (route === 'POST /api/checkout') return await handleCheckout(req, res);
      if (route === 'POST /api/stripe/webhook') return await handleWebhook(req, res);
      if (route === 'GET /api/plan') {
        const order = requirePaidOrder(req, res);
        if (!order) return;
        return sendJson(res, 200, {
          orderId: order.id, tier: order.tier,
          plan: core.generatePlan(order.answers), disclaimer: core.DISCLAIMER,
        });
      }
      if (route === 'GET /api/plan.ics') {
        const order = requirePaidOrder(req, res);
        if (!order) return;
        const ics = core.planToICS(core.generatePlan(order.answers), {});
        securityHeaders(res, { api: true });
        res.writeHead(200, {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="fityear.ics"',
          'Cache-Control': 'no-store',
        });
        return res.end(ics);
      }
      if (route === 'GET /api/order-status') {
        const { order, error } = orderFromToken(req);
        // A token that does not match the asked-about order learns nothing.
        if (error || order.id !== url.searchParams.get('orderId')) {
          return fail(res, 404, 'not_found', 'Not found.');
        }
        return sendJson(res, 200, { orderId: order.id, status: order.status, tier: order.tier });
      }
      if (pathname.startsWith('/api/')) return fail(res, 404, 'not_found', 'Not found.');
      if (req.method === 'GET' || req.method === 'HEAD') return await serveStatic(req, res, pathname);
      return fail(res, 405, 'method_not_allowed', 'Method not allowed.');
    } catch (e) {
      if (!res.headersSent) fail(res, 500, 'internal_error', 'Something went wrong.');
      else res.end();
    }
  };
}
