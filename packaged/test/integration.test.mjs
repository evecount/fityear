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
import { signDownloadToken } from '../src/server/email.mjs';

const SECRET = 'whsec_fake_integration_only';
const DOWNLOAD_SECRET = 'download_fake_integration_only';
const answers = {
  pattern: 'desk', days: 3, length: 40, equipment: 'home',
  styles: ['strength', 'running', 'yoga'], milestones: ['none'], milestoneMonth: null,
  busy: [11], failures: ['motivation', 'injury'], level: 'base', startDate: '2026-12-14',
  screening: { adult: true, redFlags: [], clinicianClearance: false, painLimitations: true },
};

test('real preview -> checkout -> signed webhook -> 52-week plan + ICS + signed download', async () => {
  const clock = { t: 1_800_000_000_000 };
  const stripeCalls = [];
  const resendCalls = [];
  const fakeFetch = async (url, init) => {
    if (String(url).includes('api.resend.com')) {
      resendCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: 'email_fake_int' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    stripeCalls.push({ url, init });
    if ((init?.method || 'GET') === 'GET' && String(url).includes('/checkout/sessions/')) {
      const order = [...store.orders?.values?.() ?? []][0];
      return new Response(JSON.stringify({
        id: 'cs_fake_int', payment_status: 'paid', amount_total: 1900, currency: 'usd',
        client_reference_id: order?.id, metadata: { orderId: order?.id },
        payment_intent: 'pi_fake_int', customer_details: { email: 'buyer@example.test' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ id: 'cs_fake_int', url: 'https://checkout.stripe.test/int' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const store = createMemoryStore();
  const handler = createApp({
    store, core, now: () => clock.t, fetchImpl: fakeFetch,
    log: { warn() {}, error() {} },
    config: {
      stripeSecretKey: 'sk_test_fake_only', stripeWebhookSecret: SECRET,
      priceStandard: 'price_fake_standard', priceFounding: 'price_fake_founding',
      publicBaseUrl: 'https://example.test', downloadLinkSecret: DOWNLOAD_SECRET,
      resendApiKey: 're_fake_only', emailFrom: 'FitYear <noreply@example.test>',
      amountCents: 1900, foundingEnabled: false,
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
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /FitYear/);
    assert.doesNotMatch(home, /Founding price/);
    assert.match(home, /US\$19 one-time/);
    const js = await (await fetch(base + '/app.js')).text();
    assert.ok(!js.includes('goblet squat'), 'session library leaked to client');
    assert.ok(!js.includes('founding price of US$9'), 'founding offer advertised while switched off');
    assert.ok(js.includes('Under 18'), 'under-18 screening reason should be human-readable');

    const preview = await (await post('/api/preview', { answers })).json();
    assert.equal(preview.screening.status, 'ok');
    assert.equal(preview.preview.sampleWeeks.length, 1);
    assert.equal(preview.preview.counts.weeks, 52);
    assert.equal(preview.preview.phases.length, 12);

    const refused = await post('/api/checkout', { answers: { ...answers,
      screening: { adult: true, redFlags: ['chest_pain_or_pressure'], clinicianClearance: false, painLimitations: false } } });
    assert.equal(refused.status, 422);
    assert.equal(stripeCalls.length, 0);

    const underAge = await post('/api/checkout', { answers: { ...answers,
      screening: { adult: false, redFlags: [], clinicianClearance: false, painLimitations: false } } });
    assert.equal(underAge.status, 422);
    assert.equal(stripeCalls.length, 0);

    const co = await (await post('/api/checkout', { answers })).json();
    assert.equal(co.tier, 'standard');
    assert.equal(co.amountUsd, 19);
    assert.equal(co.amountCents, 1900);
    const form = new URLSearchParams(stripeCalls[0].init.body);
    assert.equal(form.get('line_items[0][price]'), 'price_fake_standard');
    assert.ok(!stripeCalls[0].init.body.includes('painLimitations'));
    assert.equal((await fetch(base + '/api/plan', { headers: { Authorization: `Bearer ${co.accessToken}` } })).status, 402);

    const order = await store.getOrder(co.orderId);
    const event = { id: 'evt_fake_int_1', type: 'checkout.session.completed', data: { object: {
      id: order.checkoutSessionId, client_reference_id: order.id, metadata: { orderId: order.id },
      payment_status: 'paid', payment_intent: 'pi_fake_int', amount_total: 1900, currency: 'usd',
      customer_details: { email: 'buyer@example.test' },
    } } };
    const raw = JSON.stringify(event);
    const t = Math.floor(clock.t / 1000);
    const sig = createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex');
    assert.equal((await post('/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);
    assert.equal((await post('/api/stripe/webhook', raw, { 'Stripe-Signature': `t=${t},v1=${sig}` })).status, 200);
    assert.equal(resendCalls.length, 1);

    const paid = await (await fetch(base + '/api/plan', { headers: { Authorization: `Bearer ${co.accessToken}` } })).json();
    assert.equal(paid.plan.weeks.length, 52);
    assert.ok(paid.plan.weeks.every((w) => w.sessions.length > 0));
    const icsRes = await fetch(base + '/api/plan.ics', { headers: { Authorization: `Bearer ${co.accessToken}` } });
    const ics = await icsRes.text();
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.ok((ics.match(/BEGIN:VEVENT/g) || []).length > 100);
    assert.ok(ics.includes('\r\n'));

    const downloadSig = signDownloadToken(co.orderId, DOWNLOAD_SECRET);
    const signedPlan = await fetch(`${base}/api/download/plan?orderId=${encodeURIComponent(co.orderId)}&sig=${encodeURIComponent(downloadSig)}`);
    assert.equal(signedPlan.status, 200);
    assert.equal((await signedPlan.json()).plan.weeks.length, 52);

    const refund = { id: 'evt_fake_int_refund', type: 'charge.refunded', data: { object: {
      payment_intent: 'pi_fake_int', refunded: true, amount: 1900, amount_refunded: 1900,
    } } };
    const refundRaw = JSON.stringify(refund);
    const refundSig = createHmac('sha256', SECRET).update(`${t}.${refundRaw}`).digest('hex');
    assert.equal((await post('/api/stripe/webhook', refundRaw, { 'Stripe-Signature': `t=${t},v1=${refundSig}` })).status, 200);
    assert.equal((await fetch(`${base}/api/download/plan?orderId=${encodeURIComponent(co.orderId)}&sig=${encodeURIComponent(downloadSig)}`)).status, 403);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('success page verifies the Checkout Session and serves PDF and ICS without webhook or Resend', async () => {
  const clock = { t: 1_800_000_000_000 };
  let createdId = 'cs_test_success_1';
  let orderId = null;
  const fakeFetch = async (url, init) => {
    if ((init?.method || 'GET') === 'GET' && String(url).includes('/checkout/sessions/')) {
      const id = decodeURIComponent(String(url).split('/checkout/sessions/')[1]);
      if (id !== createdId) {
        return new Response(JSON.stringify({ error: { message: 'missing' } }), { status: 404 });
      }
      return new Response(JSON.stringify({
        id: createdId, payment_status: 'paid', amount_total: 1900, currency: 'usd',
        client_reference_id: orderId, metadata: { orderId },
        payment_intent: 'pi_fake_success', customer_details: { email: 'buyer@example.test' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ id: createdId, url: 'https://checkout.stripe.test/success' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const store = createMemoryStore();
  const handler = createApp({
    store, core, now: () => clock.t, fetchImpl: fakeFetch,
    log: { warn() {}, error() {} },
    config: {
      stripeSecretKey: 'sk_test_fake_only', stripeWebhookSecret: '',
      priceStandard: 'price_1UrvUBJX7P4FcFtYqFdQTrpK',
      publicBaseUrl: '', downloadLinkSecret: DOWNLOAD_SECRET,
      resendApiKey: '', emailFrom: '',
      amountCents: 1900, foundingEnabled: false,
    },
    stripe: createStripeClient({ secretKey: 'sk_test_fake_only', fetchImpl: fakeFetch }),
  });
  const server = createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const co = await (await fetch(base + '/api/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    })).json();
    orderId = co.orderId;
    const success = await fetch(`${base}/success?session_id=${createdId}`);
    assert.equal(success.status, 200);
    const planRes = await fetch(`${base}/api/success?session_id=${createdId}`);
    assert.equal(planRes.status, 200);
    const plan = await planRes.json();
    assert.equal(plan.plan.weeks.length, 52);
    const pdf = await fetch(`${base}/api/success/plan.pdf?session_id=${createdId}`);
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type'), /pdf/);
    assert.match(Buffer.from(await pdf.arrayBuffer()).toString('latin1'), /^%PDF-1.4/);
    const ics = await fetch(`${base}/api/success/plan.ics?session_id=${createdId}`);
    assert.equal(ics.status, 200);
    assert.match(await ics.text(), /BEGIN:VCALENDAR/);
    const unpaid = await fetch(`${base}/api/success?session_id=cs_test_missing`);
    assert.equal(unpaid.status, 402);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
