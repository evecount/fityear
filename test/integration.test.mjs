// End-to-end local integration: real core + real server + fake Stripe fetch.
// No network beyond localhost, no real secrets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import * as core from '../src/core/index.mjs';
import { createApp } from '../src/server/app.mjs';
import { createMemoryStore } from '../src/server/store.mjs';
import { createStripeClient } from '../src/server/stripe.mjs';

const SECRET = 'whsec_fake_integration_only';
const answers = {
  pattern: 'desk', days: 3, length: 40, equipment: 'home',
  styles: ['strength', 'running', 'yoga'], milestones: ['none'], milestoneMonth: null,
  busy: [11], failures: ['motivation', 'injury'], level: 'base', startDate: '2026-12-14',
  screening: { adult: true, redFlags: [], clinicianClearance: false, painLimitations: true },
};

test('real preview -> checkout -> signed webhook -> 52-week plan + ICS', async () => {
  const clock = { t: 1_800_000_000_000 };
  const stripeCalls = [];
  const fakeFetch = async (url, init) => {
    stripeCalls.push({ url, init });
    return new Response(JSON.stringify({ id: 'cs_fake_int', url: 'https://checkout.stripe.test/int' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const store = createMemoryStore();
  const handler = createApp({
    store, core, now: () => clock.t,
    config: {
      stripeSecretKey: 'sk_test_fake_only', stripeWebhookSecret: SECRET,
      priceStandard: 'price_fake_standard', priceFounding: 'price_fake_founding',
      publicBaseUrl: 'https://example.test',
    },
    stripe: createStripeClient({ secretKey: 'sk_test_fake_only', fetchImpl: fakeFetch }),
  });
  const server = createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = {}) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  try {
    // static frontend serves, and contains no session library
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /FitYear/);
    const js = await (await fetch(base + '/app.js')).text();
    assert.ok(!js.includes('goblet squat'), 'session library leaked to client');

    const preview = await (await post('/api/preview', { answers })).json();
    assert.equal(preview.screening.status, 'ok');
    assert.equal(preview.preview.sampleWeeks.length, 1);
    assert.equal(preview.preview.counts.weeks, 52);
    assert.equal(preview.preview.phases.length, 12);

    // red flag without clearance refused by real core, no Stripe call
    const refused = await post('/api/checkout', { answers: { ...answers,
      screening: { adult: true, redFlags: ['chest_pain_or_pressure'], clinicianClearance: false, painLimitations: false } } });
    assert.equal(refused.status, 422);
    assert.equal(stripeCalls.length, 0);

    const co = await (await post('/api/checkout', { answers })).json();
    assert.equal(co.tier, 'founding');
    assert.equal(co.amountUsd, 9);
    assert.equal((await fetch(base + '/api/plan', { headers: { Authorization: `Bearer ${co.accessToken}` } })).status, 402);

    const order = store.getOrder(co.orderId);
    const event = { id: 'evt_fake_int_1', type: 'checkout.session.completed', data: { object: {
      id: order.checkoutSessionId, client_reference_id: order.id, metadata: { orderId: order.id },
      payment_status: 'paid', payment_intent: 'pi_fake_int', amount_total: 900, currency: 'usd',
    } } };
    const raw = JSON.stringify(event);
    const t = Math.floor(clock.t / 1000);
    const sig = createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex');
    assert.equal((await post('/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);
    // duplicate delivery is a no-op
    assert.equal((await post('/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);

    const paid = await (await fetch(base + '/api/plan', { headers: { Authorization: `Bearer ${co.accessToken}` } })).json();
    assert.equal(paid.plan.weeks.length, 52);
    assert.ok(paid.plan.weeks.every((w) => w.sessions.length > 0));
    const icsRes = await fetch(base + '/api/plan.ics', { headers: { Authorization: `Bearer ${co.accessToken}` } });
    const ics = await icsRes.text();
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.ok((ics.match(/BEGIN:VEVENT/g) || []).length > 100);
    assert.ok(ics.includes('\r\n'));
  } finally {
    await new Promise((r) => server.close(r));
  }
});
