// FitYear server: preview, one-time Stripe Checkout, signature-verified
// webhook, token-gated plan + ICS, HMAC-signed download, static files.
// Node built-ins only.
//
// Paid generation happens HERE, server-side, from answers stored at checkout
// time. The browser never receives the plan logic's paid output without a
// token whose order a verified webhook has marked paid, or a valid signed
// download link. Buyer answers stay on this server; Stripe receives the
// orderId only.
//
// createApp({ store, stripe, fetchImpl, core, config, now, log })
//   -> (req, res) handler.
// `core` is injected (main.mjs passes ../core/index.mjs) so tests can use a
// small fake. `stripe` may be omitted; a REST client is then built from
// config. `now` returns epoch ms and is injectable for tests.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULTS, missingStripeEnv, requestBaseUrl } from './config.mjs';
import { createMemoryStore } from './store.mjs';
import { createStripeClient, verifyWebhookSignature } from './stripe.mjs';
import { downloadUrl, sendDownloadEmail, verifyDownloadToken } from './email.mjs';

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
  let tooLarge = false;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      // Keep draining but stop buffering, so the client still gets a clean
      // 413 instead of a reset socket; give up entirely on absurd bodies.
      tooLarge = true;
      chunks.length = 0;
      if (size > maxBytes + 4 * 1024 * 1024) { req.destroy(); break; }
      continue;
    }
    chunks.push(chunk);
  }
  if (tooLarge) {
    const err = new Error('body too large');
    err.code = 'BODY_TOO_LARGE';
    throw err;
  }
  return Buffer.concat(chunks);
}

function sessionEmail(session) {
  const email = session?.customer_details?.email || session?.customer_email || '';
  return typeof email === 'string' && email.includes('@') ? email.trim() : '';
}

export function createApp({
  store = createMemoryStore(), stripe, fetchImpl, core, config = {}, now = () => Date.now(),
  log = console,
} = {}) {
  if (!core) throw new Error('createApp requires an injected core (see src/core/index.mjs)');
  const cfg = { ...DEFAULTS, ...config, rateLimits: { ...DEFAULTS.rateLimits, ...(config.rateLimits ?? {}) } };
  const publicDir = cfg.publicDir ? resolve(cfg.publicDir) : DEFAULT_PUBLIC_DIR;
  let stripeClient = stripe ?? null;
  const getStripe = () => (stripeClient ??= createStripeClient({
    secretKey: cfg.stripeSecretKey,
    ...(fetchImpl ? { fetchImpl } : {}),
  }));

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
    } catch {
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

  async function orderFromToken(req) {
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? '');
    if (!m) return { error: [401, 'missing_token', 'An access token is required.'] };
    const order = await store.getOrderByTokenHash(sha256Hex(m[1].trim()));
    if (!order) return { error: [401, 'invalid_token', 'That access token is not recognised.'] };
    return { order };
  }

  async function orderFromSignedLink(url) {
    if (!cfg.downloadLinkSecret) {
      return { error: [503, 'download_not_configured', 'Download links are not configured yet.'] };
    }
    const orderId = url.searchParams.get('orderId') || '';
    const sig = url.searchParams.get('sig') || '';
    if (!orderId || !verifyDownloadToken(orderId, sig, cfg.downloadLinkSecret)) {
      return { error: [403, 'invalid_download_link', 'That download link is not valid.'] };
    }
    const order = await store.getOrder(orderId);
    if (!order) return { error: [404, 'not_found', 'Not found.'] };
    return { order };
  }

  function paidOrReply(res, order) {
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

  // Paid, not revoked. Returns the order or null after replying.
  async function requirePaidOrder(req, res) {
    const { order, error } = await orderFromToken(req);
    if (error) { fail(res, ...error); return null; }
    return paidOrReply(res, order);
  }

  async function requirePaidSignedOrder(req, res, url) {
    if (rateLimited('download', clientIp(req))) {
      fail(res, 429, 'rate_limited', 'Too many downloads; try again in a few minutes.');
      return null;
    }
    const { order, error } = await orderFromSignedLink(url);
    if (error) { fail(res, ...error); return null; }
    return paidOrReply(res, order);
  }

  function sendPlan(res, order) {
    return sendJson(res, 200, {
      orderId: order.id, tier: order.tier,
      plan: core.generatePlan(order.answers), disclaimer: core.DISCLAIMER,
    });
  }

  function sendPdf(res, order) {
    if (!core.planToPDF) {
      fail(res, 500, 'internal_error', 'PDF download is not available.');
      return;
    }
    const pdf = core.planToPDF(core.generatePlan(order.answers));
    securityHeaders(res, { api: true });
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="fityear-plan.pdf"',
      'Content-Length': pdf.length,
      'Cache-Control': 'no-store',
    });
    return res.end(pdf);
  }

  function sendIcs(res, order) {
    const ics = core.planToICS(core.generatePlan(order.answers), {});
    securityHeaders(res, { api: true });
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="fityear.ics"',
      'Cache-Control': 'no-store',
    });
    return res.end(ics);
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
      return fail(res, 503, 'stripe_not_configured', 'Payments are not configured yet. Nothing has been charged.', { missing });
    }
    const baseUrl = requestBaseUrl(req, cfg);
    if (!baseUrl) {
      return fail(res, 503, 'stripe_not_configured', 'Payments are not configured yet. Nothing has been charged.', { missing: ['APP_BASE_URL'] });
    }

    const accessToken = randomBytes(32).toString('base64url');
    const order = await store.createOrderWithReservation(
      { id: `ord_${randomUUID()}`, answers, accessTokenHash: sha256Hex(accessToken) },
      {
        foundingEnabled: Boolean(cfg.foundingEnabled),
        foundingCap: cfg.foundingCap, nowMs: now(), reservationTtlMs: cfg.reservationTtlMs,
        foundingAmountCents: cfg.foundingAmountCents, amountCents: cfg.amountCents,
        currency: cfg.currency,
      },
    );

    const price = order.tier === 'founding' ? cfg.priceFounding : cfg.priceStandard;
    let session;
    try {
      session = await getStripe().createCheckoutSession({
        mode: 'payment', // one-time only, never a subscription
        line_items: [{ price, quantity: 1 }], // server chooses the price
        client_reference_id: order.id,
        metadata: { orderId: order.id }, // orderId ONLY: answers stay on this server
        payment_intent_data: { metadata: { orderId: order.id } },
        allow_promotion_codes: false, // a discounted amount must not unlock the product
        expires_at: Math.floor((now() + cfg.checkoutSessionTtlMs) / 1000),
        success_url: `${baseUrl}${cfg.successPath}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}${cfg.cancelPath}`,
      }, { idempotencyKey: `fityear-checkout-${order.id}` });
    } catch {
      await store.updateOrder(order.id, { status: 'checkout_failed' }); // frees any founding slot
      return fail(res, 502, 'stripe_error', 'Could not start checkout. Please try again.');
    }
    await store.updateOrder(order.id, { checkoutSessionId: session.id });

    // The token is returned once, here. It is inactive until the webhook
    // confirms payment, and only its hash is stored. The success URL carries
    // the orderId only. After payment, a signed download link is emailed.
    sendJson(res, 200, {
      orderId: order.id,
      tier: order.tier,
      amountUsd: order.amountUsd,
      amountCents: order.amountCents,
      currency: order.currency,
      checkoutUrl: session.url,
      accessToken,
    });
  }

  async function emailPaidOrder(order) {
    const to = order?.email || order?.answers?.email;
    if (!to || order.emailSentAt) return;
    const baseUrl = cfg.publicBaseUrl;
    if (!cfg.downloadLinkSecret || !baseUrl) {
      log.warn?.('Download email skipped (DOWNLOAD_TOKEN_SECRET or APP_BASE_URL unset).');
      return;
    }
    // Land on the site with the signed query so the buyer can open the plan.
    // The HMAC is over orderId only. Answers and the access token stay off
    // this URL.
    const url = downloadUrl(baseUrl, order.id, cfg.downloadLinkSecret, {
      pathname: '/',
    });
    const result = await sendDownloadEmail({
      config: cfg,
      fetchImpl: fetchImpl ?? globalThis.fetch,
      to,
      name: order.answers?.name,
      title: 'your FitYear plan',
      url,
      productLine: 'Thank you for your purchase. Your FitYear plan is ready:',
      extraLines: [
        'This is general fitness planning for adults, not medical advice or coaching. No result is promised.',
        'You can also download the calendar file from the plan page.',
      ],
      log,
    });
    if (result.sent) await store.updateOrder(order.id, { emailSentAt: now() });
  }

  async function markPaidFromSession(session) {
    const orderId = session.client_reference_id || session.metadata?.orderId;
    const order = orderId ? await store.getOrder(orderId) : null;
    if (!order || order.status === 'refunded') return;
    if (order.status === 'paid') {
      await emailPaidOrder(order);
      return;
    }
    if (session.payment_status !== 'paid') return;
    if (order.checkoutSessionId && session.id && order.checkoutSessionId !== session.id) return;
    // Defence in depth: the session must be for the amount and currency this
    // order was priced at. A discounted or wrong-currency price grants
    // nothing, which is why promo codes stay off.
    if (session.amount_total != null && session.amount_total !== order.amountCents) return;
    if (session.currency && String(session.currency).toLowerCase() !== String(order.currency).toLowerCase()) return;
    const email = sessionEmail(session) || order.email;
    const paid = await store.updateOrder(order.id, {
      status: 'paid',
      paidAt: now(),
      paymentIntentId: typeof session.payment_intent === 'string'
        ? session.payment_intent : session.payment_intent?.id ?? order.paymentIntentId,
      checkoutSessionId: session.id ?? order.checkoutSessionId,
      ...(email ? { email } : {}),
    });
    await emailPaidOrder(paid ?? { ...order, status: 'paid', email });
  }

  async function applyWebhookEvent(event) {
    const obj = event.data?.object ?? {};
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await markPaidFromSession(obj);
        break;
      case 'checkout.session.expired': {
        const orderId = obj.client_reference_id || obj.metadata?.orderId;
        const order = orderId ? await store.getOrder(orderId) : null;
        if (order?.status === 'pending') await store.updateOrder(order.id, { status: 'expired' });
        break;
      }
      case 'charge.refunded': {
        const order = await store.getOrderByPaymentIntent(
          typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id);
        if (!order) break;
        const fullyRefunded = obj.refunded === true
          || (obj.amount != null && obj.amount_refunded >= obj.amount);
        if (fullyRefunded && order.status === 'paid') {
          await store.updateOrder(order.id, { status: 'refunded', refundedAt: now() });
        }
        break;
      }
      case 'payment_intent.payment_failed': {
        const order = (obj.metadata?.orderId && await store.getOrder(obj.metadata.orderId))
          || await store.getOrderByPaymentIntent(obj.id);
        if (order && order.status === 'pending') {
          // Record only: the buyer may still retry inside the same session.
          await store.updateOrder(order.id, {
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

  const SESSION_ID_RE = /^cs_[A-Za-z0-9_]+$/;

  async function orderFromVerifiedSession(sessionId) {
    if (!cfg.stripeSecretKey) {
      return { error: [503, 'stripe_not_configured', 'Payments are not configured yet. Nothing has been charged.'] };
    }
    if (!SESSION_ID_RE.test(sessionId || '')) {
      return { error: [400, 'invalid_session', 'That checkout session is not valid.'] };
    }
    let session;
    try {
      session = await getStripe().retrieveCheckoutSession(sessionId);
    } catch {
      return { error: [402, 'payment_required', 'Payment has not been confirmed for this order yet.'] };
    }
    if (session.payment_status !== 'paid') {
      return { error: [402, 'payment_required', 'Payment has not been confirmed for this order yet.'] };
    }
    if (!cfg.foundingEnabled && session.amount_total !== 1900) {
      return { error: [402, 'payment_required', 'Payment has not been confirmed for this order yet.'] };
    }
    if (String(session.currency || '').toLowerCase() !== 'usd') {
      return { error: [402, 'payment_required', 'Payment has not been confirmed for this order yet.'] };
    }
    const orderId = session.client_reference_id || session.metadata?.orderId;
    let order = orderId ? await store.getOrder(orderId) : null;
    if (!order) order = await store.getOrderByCheckoutSession?.(session.id);
    if (!order) return { error: [404, 'not_found', 'Not found.'] };
    if (session.amount_total !== order.amountCents) {
      return { error: [402, 'payment_required', 'Payment has not been confirmed for this order yet.'] };
    }
    if (order.checkoutSessionId && session.id && order.checkoutSessionId !== session.id) {
      return { error: [404, 'not_found', 'Not found.'] };
    }
    if (order.status === 'refunded') {
      return { error: [403, 'entitlement_revoked', 'This order was refunded, so the plan is no longer available.'] };
    }
    if (order.status !== 'paid') {
      await markPaidFromSession(session);
      order = await store.getOrder(order.id);
    }
    if (!order || order.status !== 'paid') {
      return { error: [402, 'payment_required', 'Payment has not been confirmed for this order yet.'] };
    }
    return { order, session };
  }

  async function handleSuccess(req, res, url) {
    if (rateLimited('success', clientIp(req))) {
      return fail(res, 429, 'rate_limited', 'Too many requests; try again in a few minutes.');
    }
    const { order, error } = await orderFromVerifiedSession(url.searchParams.get('session_id') || '');
    if (error) return fail(res, ...error);
    if (!cfg.publicBaseUrl) cfg.publicBaseUrl = requestBaseUrl(req, cfg);
    await emailPaidOrder(order);
    return sendPlan(res, order);
  }

  async function handleSuccessAsset(req, res, url, kind) {
    if (rateLimited('download', clientIp(req))) {
      return fail(res, 429, 'rate_limited', 'Too many downloads; try again in a few minutes.');
    }
    const { order, error } = await orderFromVerifiedSession(url.searchParams.get('session_id') || '');
    if (error) return fail(res, ...error);
    if (kind === 'pdf') return sendPdf(res, order);
    if (kind === 'ics') return sendIcs(res, order);
    return sendPlan(res, order);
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
    // Idempotent by event id. Check -> apply -> record, so a duplicate
    // delivery cannot double-apply a payment mutation.
    if (!(await store.hasProcessedEvent(event.id))) {
      await applyWebhookEvent(event);
      await store.recordProcessedEvent(event.id);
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
      if (rel !== '/success.html' && rel !== '/success') return fail(res, 404, 'not_found', 'Not found.');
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
        return sendJson(res, 200, {
          ok: true, service: 'fityear',
          stripeConfigured: missingStripeEnv(cfg).length === 0,
        });
      }
      if (route === 'POST /api/preview') return await handlePreview(req, res);
      if (route === 'POST /api/checkout') return await handleCheckout(req, res);
      if (route === 'POST /api/stripe/webhook') return await handleWebhook(req, res);
      if (route === 'GET /api/plan') {
        const order = await requirePaidOrder(req, res);
        if (!order) return;
        return sendPlan(res, order);
      }
      if (route === 'GET /api/plan.ics') {
        const order = await requirePaidOrder(req, res);
        if (!order) return;
        return sendIcs(res, order);
      }
      if (route === 'GET /api/plan.pdf') {
        const order = await requirePaidOrder(req, res);
        if (!order) return;
        return sendPdf(res, order);
      }
      if (route === 'GET /api/success') return await handleSuccess(req, res, url);
      if (route === 'GET /api/success/plan') return await handleSuccessAsset(req, res, url, 'plan');
      if (route === 'GET /api/success/plan.pdf') return await handleSuccessAsset(req, res, url, 'pdf');
      if (route === 'GET /api/success/plan.ics') return await handleSuccessAsset(req, res, url, 'ics');
      if (route === 'GET /api/download') {
        const order = await requirePaidSignedOrder(req, res, url);
        if (!order) return;
        return sendIcs(res, order);
      }
      if (route === 'GET /api/download/plan') {
        const order = await requirePaidSignedOrder(req, res, url);
        if (!order) return;
        return sendPlan(res, order);
      }
      if (route === 'GET /api/download/plan.pdf') {
        const order = await requirePaidSignedOrder(req, res, url);
        if (!order) return;
        return sendPdf(res, order);
      }
      if (route === 'GET /api/order-status') {
        const { order, error } = await orderFromToken(req);
        // A token that does not match the asked-about order learns nothing.
        if (error || order.id !== url.searchParams.get('orderId')) {
          return fail(res, 404, 'not_found', 'Not found.');
        }
        return sendJson(res, 200, { orderId: order.id, status: order.status, tier: order.tier });
      }
      if (pathname.startsWith('/api/')) return fail(res, 404, 'not_found', 'Not found.');
      if (req.method === 'GET' || req.method === 'HEAD') return await serveStatic(req, res, pathname);
      return fail(res, 405, 'method_not_allowed', 'Method not allowed.');
    } catch {
      if (!res.headersSent) fail(res, 500, 'internal_error', 'Something went wrong.');
      else res.end();
    }
  };
}
