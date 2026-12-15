// Server/Stripe layer tests. Fake core, fake Stripe fetch, obviously fake
// credentials. No network beyond localhost, no real Stripe calls.
// Run: node --test test/server.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, sha256Hex } from '../src/server/app.mjs';
import { createMemoryStore, createFileStore } from '../src/server/store.mjs';
import { createStripeClient } from '../src/server/stripe.mjs';

const WEBHOOK_SECRET = 'whsec_fake_for_tests_only';
const ANSWER_SENTINEL = 'SENTINEL_ANSWER_MUST_NOT_REACH_STRIPE';

const fakeCore = {
  DISCLAIMER: 'General planning only, not medical advice.',
  SCREENING_QUESTIONS: [],
  validateAnswers(input) {
    if (!input || typeof input !== 'object' || input.bad) return { ok: false, errors: ['bad answers'] };
    return { ok: true, answers: { daysPerWeek: 3, note: ANSWER_SENTINEL, screening: input.screening ?? 'ok' } };
  },
  assessScreening(answers) {
    return answers.screening === 'ok'
      ? { status: 'ok', reasons: [], message: '' }
      : { status: answers.screening, reasons: ['fake'], message: 'Please get clearance first.' };
  },
  generatePlan: (answers) => ({ weeks: Array.from({ length: 52 }, (_, i) => ({ week: i + 1 })), answers }),
  generatePreview: () => ({ sampleWeek: { week: 1 } }),
  planToICS: (plan) => `BEGIN:VCALENDAR\r\nX-WEEKS:${plan.weeks.length}\r\nEND:VCALENDAR\r\n`,
};

async function startApp(overrides = {}) {
  const clock = { t: 1_800_000_000_000 };
  const stripeCalls = [];
  let sessionN = 0;
  const fakeFetch = async (url, init) => {
    stripeCalls.push({ url, init });
    sessionN += 1;
    return new Response(JSON.stringify({
      id: `cs_test_fake_${sessionN}`,
      url: `https://checkout.stripe.test/session_${sessionN}`,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const store = overrides.store ?? createMemoryStore();
  const config = {
    stripeSecretKey: 'sk_test_fake_for_tests_only',
    stripeWebhookSecret: WEBHOOK_SECRET,
    priceStandard: 'price_fake_standard',
    priceFounding: 'price_fake_founding',
    publicBaseUrl: 'https://fityear.example.test',
    rateLimits: {
      preview: { limit: 1000, windowMs: 600_000 },
      checkout: { limit: 1000, windowMs: 600_000 },
    },
    ...overrides.config,
  };
  const handler = createApp({
    store,
    core: fakeCore,
    config,
    now: () => clock.t,
    stripe: createStripeClient({ secretKey: config.stripeSecretKey, fetchImpl: fakeFetch }),
  });
  const server = createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, store, clock, stripeCalls, close: () => new Promise((r) => server.close(r)) };
}

const post = (base, path, body, headers = {}) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const get = (base, path, token) => fetch(base + path, {
  headers: token ? { Authorization: `Bearer ${token}` } : {},
});
async function checkout(app, answers = {}) {
  const res = await post(app.base, '/api/checkout', { answers });
  return { res, body: await res.json() };
}
function signedWebhook(app, event, { secret = WEBHOOK_SECRET, atMs = app.clock.t } = {}) {
  const raw = JSON.stringify(event);
  const t = Math.floor(atMs / 1000);
  const sig = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return post(app.base, '/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` });
}
let eventN = 0;
const completedEvent = (order, extra = {}) => ({
  id: `evt_fake_${++eventN}`,
  type: 'checkout.session.completed',
  data: { object: {
    id: order.checkoutSessionId, client_reference_id: order.id, metadata: { orderId: order.id },
    payment_status: 'paid', payment_intent: `pi_fake_${order.id}`,
    amount_total: order.amountUsd * 100, currency: 'usd', ...extra,
  } },
});

test('health and preview work without Stripe env; checkout fails clearly', async () => {
  const app = await startApp({ config: { stripeSecretKey: '', stripeWebhookSecret: '', priceStandard: '', priceFounding: '', publicBaseUrl: '' } });
  try {
    assert.equal((await get(app.base, '/api/health')).status, 200);
    const preview = await post(app.base, '/api/preview', { answers: {} });
    assert.equal(preview.status, 200);
    const p = await preview.json();
    assert.equal(p.screening.status, 'ok');
    assert.ok(p.preview.sampleWeek);
    const { res, body } = await checkout(app);
    assert.equal(res.status, 503);
    assert.equal(body.error, 'stripe_not_configured');
    assert.ok(body.missing.includes('STRIPE_SECRET_KEY'));
    assert.equal(app.stripeCalls.length, 0);
  } finally { await app.close(); }
});

test('screening refusal: 422, no Stripe call, no order; preview withheld', async () => {
  const app = await startApp();
  try {
    for (const status of ['clearance_required', 'not_eligible']) {
      const { res, body } = await checkout(app, { screening: status });
      assert.equal(res.status, 422);
      assert.equal(body.screening.status, status);
    }
    assert.equal(app.stripeCalls.length, 0);
    const p = await (await post(app.base, '/api/preview', { answers: { screening: 'not_eligible' } })).json();
    assert.equal(p.preview, null);
    assert.equal(p.screening.status, 'not_eligible');
  } finally { await app.close(); }
});

test('checkout: one-time session, orderId-only metadata, answers never sent, token hashed', async () => {
  const app = await startApp();
  try {
    const { res, body } = await checkout(app);
    assert.equal(res.status, 200);
    assert.equal(body.tier, 'founding');
    assert.equal(body.amountUsd, 9);
    assert.ok(body.checkoutUrl.startsWith('https://checkout.stripe.test/'));
    assert.ok(body.accessToken.length >= 40);

    assert.equal(app.stripeCalls.length, 1);
    const { init } = app.stripeCalls[0];
    assert.ok(!init.body.includes(ANSWER_SENTINEL), 'answers leaked to Stripe');
    assert.ok(!init.body.includes(body.accessToken), 'access token leaked to Stripe');
    const form = new URLSearchParams(init.body);
    assert.equal(form.get('mode'), 'payment');
    assert.equal(form.get('line_items[0][price]'), 'price_fake_founding');
    assert.equal(form.get('client_reference_id'), body.orderId);
    assert.equal(form.get('metadata[orderId]'), body.orderId);
    assert.deepEqual([...form.keys()].filter((k) => k.startsWith('metadata[')), ['metadata[orderId]']);
    assert.ok(form.get('success_url').includes(body.orderId));
    assert.ok(!form.get('success_url').includes(body.accessToken));
    assert.equal(init.headers['Idempotency-Key'], `fityear-checkout-${body.orderId}`);

    const order = app.store.getOrder(body.orderId);
    assert.equal(order.accessTokenHash, sha256Hex(body.accessToken));
    assert.ok(!JSON.stringify(order).includes(body.accessToken), 'raw token stored');
    assert.equal(order.answers.note, ANSWER_SENTINEL); // answers kept server-side
  } finally { await app.close(); }
});

test('founding cap: 100th founding, 101st standard at US$19', async () => {
  const app = await startApp();
  try {
    let hundredth; let over;
    for (let i = 1; i <= 101; i += 1) {
      const { body } = await checkout(app);
      if (i === 100) hundredth = body;
      if (i === 101) over = body;
    }
    assert.equal(hundredth.tier, 'founding');
    assert.equal(hundredth.amountUsd, 9);
    assert.equal(over.tier, 'standard');
    assert.equal(over.amountUsd, 19);
    const form = new URLSearchParams(app.stripeCalls[100].init.body);
    assert.equal(form.get('line_items[0][price]'), 'price_fake_standard');
  } finally { await app.close(); }
});

test('expired reservation frees a founding slot; paid slots stay taken', async () => {
  const app = await startApp({ config: { foundingCap: 2 } });
  try {
    const a = (await checkout(app)).body;
    await checkout(app);
    assert.equal((await checkout(app)).body.tier, 'standard');
    // Pay for A, then let the other reservation lapse.
    await signedWebhook(app, completedEvent(app.store.getOrder(a.orderId)));
    app.clock.t += 36 * 60 * 1000;
    assert.equal((await checkout(app)).body.tier, 'founding', 'lapsed reservation should free one slot');
    assert.equal((await checkout(app)).body.tier, 'standard', 'paid founding slot must stay taken');
  } finally { await app.close(); }
});

test('webhook signature: valid accepted, invalid and stale rejected', async () => {
  const app = await startApp();
  try {
    const { body } = await checkout(app);
    const order = app.store.getOrder(body.orderId);
    assert.equal((await signedWebhook(app, completedEvent(order), { secret: 'whsec_fake_wrong' })).status, 400);
    assert.equal((await signedWebhook(app, completedEvent(order), { atMs: app.clock.t - 10 * 60 * 1000 })).status, 400);
    assert.equal(app.store.getOrder(body.orderId).status, 'pending');
    assert.equal((await signedWebhook(app, completedEvent(order))).status, 200);
    assert.equal(app.store.getOrder(body.orderId).status, 'paid');
    // Unknown event types are acknowledged.
    assert.equal((await signedWebhook(app, { id: `evt_fake_${++eventN}`, type: 'customer.created', data: { object: {} } })).status, 200);
  } finally { await app.close(); }
});

test('duplicate webhook event is a no-op; unpaid session grants nothing', async () => {
  const app = await startApp();
  try {
    const { body } = await checkout(app);
    const order = app.store.getOrder(body.orderId);
    await signedWebhook(app, completedEvent(order, { payment_status: 'unpaid' }));
    assert.equal(app.store.getOrder(body.orderId).status, 'pending');

    const event = completedEvent(order);
    assert.equal((await signedWebhook(app, event)).status, 200);
    const paidAt = app.store.getOrder(body.orderId).paidAt;
    app.clock.t += 60_000;
    assert.equal((await signedWebhook(app, event)).status, 200);
    assert.equal(app.store.getOrder(body.orderId).paidAt, paidAt);
  } finally { await app.close(); }
});

test('token inactive before payment, active after, revoked on full refund', async () => {
  const app = await startApp();
  try {
    const { body } = await checkout(app);
    assert.equal((await get(app.base, '/api/plan', body.accessToken)).status, 402);
    assert.equal((await get(app.base, '/api/plan')).status, 401);
    assert.equal((await get(app.base, '/api/plan', 'not-a-real-token')).status, 401);
    let status = await (await get(app.base, `/api/order-status?orderId=${body.orderId}`, body.accessToken)).json();
    assert.equal(status.status, 'pending');
    // Wrong token learns nothing about the order.
    assert.equal((await get(app.base, `/api/order-status?orderId=${body.orderId}`, 'nope')).status, 404);

    const order = app.store.getOrder(body.orderId);
    await signedWebhook(app, completedEvent(order));
    status = await (await get(app.base, `/api/order-status?orderId=${body.orderId}`, body.accessToken)).json();
    assert.deepEqual([status.status, status.tier], ['paid', 'founding']);
    const planRes = await get(app.base, '/api/plan', body.accessToken);
    assert.equal(planRes.status, 200);
    assert.equal((await planRes.json()).plan.weeks.length, 52);

    await signedWebhook(app, {
      id: `evt_fake_${++eventN}`, type: 'charge.refunded',
      data: { object: { payment_intent: `pi_fake_${body.orderId}`, refunded: true, amount: 900, amount_refunded: 900 } },
    });
    assert.equal((await get(app.base, '/api/plan', body.accessToken)).status, 403);
    assert.equal((await get(app.base, '/api/plan.ics', body.accessToken)).status, 403);
  } finally { await app.close(); }
});

test('ICS requires a paid token and serves text/calendar', async () => {
  const app = await startApp();
  try {
    const { body } = await checkout(app);
    assert.equal((await get(app.base, '/api/plan.ics', body.accessToken)).status, 402);
    await signedWebhook(app, completedEvent(app.store.getOrder(body.orderId)));
    const res = await get(app.base, '/api/plan.ics', body.accessToken);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/calendar/);
    assert.match(res.headers.get('content-disposition'), /attachment; filename="fityear\.ics"/);
    assert.match(await res.text(), /BEGIN:VCALENDAR/);
  } finally { await app.close(); }
});

test('session expiry releases the order; payment failure is recorded, retry still possible', async () => {
  const app = await startApp({ config: { foundingCap: 1 } });
  try {
    const first = (await checkout(app)).body;
    await signedWebhook(app, {
      id: `evt_fake_${++eventN}`, type: 'payment_intent.payment_failed',
      data: { object: { id: 'pi_fake_x', metadata: { orderId: first.orderId }, last_payment_error: { code: 'card_declined', message: 'Declined.' } } },
    });
    let order = app.store.getOrder(first.orderId);
    assert.equal(order.status, 'pending');
    assert.equal(order.lastPaymentFailure.code, 'card_declined');

    await signedWebhook(app, {
      id: `evt_fake_${++eventN}`, type: 'checkout.session.expired',
      data: { object: { client_reference_id: first.orderId, metadata: { orderId: first.orderId } } },
    });
    order = app.store.getOrder(first.orderId);
    assert.equal(order.status, 'expired');
    assert.equal((await checkout(app)).body.tier, 'founding');
  } finally { await app.close(); }
});

test('rate limits, body cap and JSON errors', async () => {
  const app = await startApp({ config: { rateLimits: { preview: { limit: 2, windowMs: 600_000 }, checkout: { limit: 1, windowMs: 600_000 } } } });
  try {
    assert.equal((await post(app.base, '/api/preview', { answers: {} })).status, 200);
    assert.equal((await post(app.base, '/api/preview', { answers: {} })).status, 200);
    assert.equal((await post(app.base, '/api/preview', { answers: {} })).status, 429);
    assert.equal((await checkout(app)).res.status, 200);
    assert.equal((await checkout(app)).res.status, 429);
  } finally { await app.close(); }

  const app2 = await startApp();
  try {
    assert.equal((await post(app2.base, '/api/preview', '{not json')).status, 400);
    assert.equal((await post(app2.base, '/api/preview', { answers: { bad: true } })).status, 400);
    assert.equal((await post(app2.base, '/api/preview', { answers: {}, pad: 'x'.repeat(40_000) })).status, 413);
  } finally { await app2.close(); }
});

test('static serving with traversal and dotfile protection', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fityear-public-'));
  writeFileSync(join(dir, 'index.html'), '<h1>FitYear</h1>');
  writeFileSync(join(dir, '.env'), 'SHOULD_NOT_BE_SERVED');
  const app = await startApp({ config: { publicDir: dir } });
  try {
    const home = await get(app.base, '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /FitYear/);
    assert.equal(home.headers.get('access-control-allow-origin'), null);
    assert.equal((await get(app.base, '/success.html?orderId=ord_x')).status, 200); // SPA fallback
    for (const path of ['/.env', '/..%2f..%2fetc%2fpasswd', '/%2e%2e/%2e%2e/etc/passwd', '/missing.html']) {
      assert.equal((await get(app.base, path)).status, 404, path);
    }
  } finally { await app.close(); }
});

test('JSON file store persists orders and processed events across reload', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'fityear-data-')), 'orders.json');
  const app = await startApp({ store: createFileStore(file) });
  let orderId;
  try {
    const { body } = await checkout(app);
    orderId = body.orderId;
    await signedWebhook(app, completedEvent(app.store.getOrder(orderId)));
  } finally { await app.close(); }
  const reloaded = createFileStore(file);
  assert.equal(reloaded.getOrder(orderId).status, 'paid');
  assert.equal(reloaded.hasProcessedEvent(`evt_fake_${eventN}`), true);
});
