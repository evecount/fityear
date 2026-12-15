# FitYear server and Stripe layer

One reusable shape for Eve Count single-use tools, built here for FitYear
first: **Checkout Session + signature-verified webhook + one-time
entitlement token + caps/rate limits + export + failure/refund path**.
One-time payment only. There is no subscription code anywhere in this layer.

Node 24 ESM, zero npm dependencies (`node:http`, `node:crypto`, global
`fetch`). Stripe is called over its REST API with form-encoded bodies; the
fetch implementation is injectable, which is how the tests run with no
network and no Stripe account.

Nothing here has been deployed and no Stripe API call has been made. The
dashboard steps below are for later, test mode first.

## Architecture

```
browser ── POST /api/preview ──────────────► sample week only, rate limited
        ── POST /api/checkout {answers} ───► validate → screening gate
                                              → order + founding reservation
                                              → Stripe Checkout Session
                                              ◄─ {orderId, tier, amountUsd,
                                                  checkoutUrl, accessToken}
        ── (pays on Stripe's hosted page)
Stripe  ── POST /api/stripe/webhook ───────► verify signature → mark paid
browser ── GET /api/order-status (Bearer) ─► poll until paid
        ── GET /api/plan      (Bearer) ────► 52 weeks, generated server-side
        ── GET /api/plan.ics  (Bearer) ────► calendar file
```

Rules the code enforces:

- **Paid generation is server-side only.** Answers are stored on the server
  at checkout time. Stripe receives the `orderId` and nothing else about
  the buyer — no answers in metadata, no answers in URLs. The plan is
  generated from the stored answers on each authorised request.
- **Screening gate before money.** `clearance_required` and
  `not_eligible` get a 422 with the screening message, no order is created
  and Stripe is never called. The free preview is also withheld
  (`preview: null`, screening status included) rather than handing a sample
  workout to someone the screening just stopped.
- **Founding cap, server-side.** US$9 for the first 100, US$19 standard
  (decided 10 Dec 2026). A checkout reserves a founding slot only while
  paid founding orders + unexpired founding reservations < 100. The count
  and the insert happen synchronously inside the store, so two simultaneous
  checkouts in one process cannot both take slot 100. Reservations lapse
  after 35 minutes (the Checkout Session itself expires after 31, so a
  slightly late webhook still finds its slot held); an expired session, a
  failed checkout creation, or a refund frees the slot. The price ID is
  chosen by the server from the tier — the browser never names a price.
- **Entitlement token.** 32 random bytes, returned once at checkout, stored
  only as a SHA-256 hash, and inactive until a verified webhook marks the
  order paid. It never appears in the Stripe success URL (that carries the
  `orderId` only) or in Stripe metadata. A full refund revokes it.
- **Webhook trust.** Raw body, `Stripe-Signature` HMAC SHA-256 over
  `<timestamp>.<body>`, 5-minute timestamp tolerance, timing-safe compare.
  Idempotent by event id: duplicate deliveries are a 200 no-op, unknown
  event types are acknowledged. `checkout.session.completed` grants only
  when `payment_status` is `paid`, the session matches the order, and the
  amount/currency Stripe reports match what the order was priced at.
  Also handled: `checkout.session.async_payment_succeeded`,
  `checkout.session.expired` (releases the reservation),
  `charge.refunded` (full refund revokes; a partial refund does not),
  `payment_intent.payment_failed` (recorded; the buyer may still retry in
  the same session).
- **Abuse surface.** Per-IP fixed-window rate limits on preview (30/10 min)
  and checkout (10/10 min), 32 KB JSON body cap (512 KB for the webhook),
  JSON errors, security headers, no CORS headers at all (same-origin by
  default), `no-store` on every API response. An unknown token and a token
  that does not match the asked-about order learn nothing about whether an
  order exists.
- **Static files.** `public/` is served by the same process if present, with
  traversal and dotfile protection, so one small Node service can host the
  whole product. If there is no `success.html`, that path falls back to
  `index.html` so a single-page frontend can handle the Stripe return.

### Files

| File | What |
|---|---|
| `src/server/app.mjs` | `createApp({store, stripe, core, config, now})` → request handler. Core is injected, so tests use a fake. |
| `src/server/main.mjs` | Entry point: imports `../core/index.mjs`, listens on `PORT`. |
| `src/server/store.mjs` | In-memory store + JSON file store; interface documented at the top. |
| `src/server/stripe.mjs` | REST client (injectable fetch) + webhook signature verification. |
| `src/server/config.mjs` | Env names, defaults, missing-env check. |
| `test/server.test.mjs` | `node:test`, fake core + fake Stripe, localhost only. |

### API

| Route | Auth | Returns |
|---|---|---|
| `GET /api/health` | – | `{ok, service, stripeConfigured}` |
| `POST /api/preview` `{answers}` | – | `{screening, preview, disclaimer}` (`preview: null` if screening stops them) |
| `POST /api/checkout` `{answers}` | – | `{orderId, tier, amountUsd, checkoutUrl, accessToken}`; 422 screening, 503 Stripe not configured |
| `POST /api/stripe/webhook` | Stripe signature | `{received: true}` |
| `GET /api/order-status?orderId=` | Bearer token | `{orderId, status, tier}` |
| `GET /api/plan` | Bearer token | `{orderId, tier, plan, disclaimer}`; 402 unpaid, 403 refunded |
| `GET /api/plan.ics` | Bearer token | `text/calendar` attachment, `fityear.ics` |

Errors are `{error: "<code>", message: "<human text>", ...}`. Success URL
is `PUBLIC_BASE_URL + /success.html?orderId=<id>` and cancel is
`PUBLIC_BASE_URL + /?checkout=cancelled`; both paths are config options
(`successPath`, `cancelPath`) if the frontend wants different ones. The
browser must keep the `accessToken` from the checkout response (e.g. in
`localStorage`) before redirecting to Stripe, because the token is
deliberately not in the return URL.

### Store

`DATA_FILE` selects the JSON file store: atomic write via temp file +
rename, mode `0600`, loaded on boot. Without it, orders are in memory and
vanish on restart (the server warns). The interface in `store.mjs` is small
on purpose so Firestore/KV can replace it, but a replacement must preserve
two atomicity guarantees with a real transaction: the founding
count-and-insert, and the webhook check-event → mutate → record-event
sequence.

## Environment (names only)

See `.env.example`. Real values belong in the hosting provider's secret
store, never in git, chat, or the browser.

- `STRIPE_SECRET_KEY` — server-side only
- `STRIPE_WEBHOOK_SECRET` — signing secret of the webhook endpoint
- `STRIPE_PRICE_FITYEAR_STANDARD` — US$19 one-time price ID
- `STRIPE_PRICE_FITYEAR_FOUNDING` — US$9 one-time price ID
- `PUBLIC_BASE_URL` — public origin, no trailing slash
- `PORT`
- `DATA_FILE` — path to the JSON order store

Health, preview and static files work with none of these set. Checkout
returns 503 naming the missing variables (names, never values).

## Stripe dashboard setup, later (test mode first)

Do all of this in **test mode** first, prove a full purchase with a Stripe
test card, and only then repeat it in live mode. Test and live mode have
separate products, prices, keys and webhook secrets — nothing carries over.

1. **Product.** Dashboard → Product catalogue → Add product. Name it
   FitYear (or the final name), with an honest description: a personalised
   52-week workout calendar, general planning, not coaching or medical
   advice. No subscription, no trial.
2. **Two one-time prices on that product.** Pricing model: one-time.
   US$19.00 standard and US$9.00 founding. Currency USD for both — the
   webhook rejects a session whose amount or currency does not match the
   order, so a price created in another currency will take money and grant
   nothing. Copy each price ID into `STRIPE_PRICE_FITYEAR_STANDARD` and
   `STRIPE_PRICE_FITYEAR_FOUNDING`.
3. **Checkout settings.** Dashboard → Settings → Checkout: business name
   and support email as Eve Count wants them shown, and confirm promotion
   codes are not needed (the server does not enable them; a discount would
   trip the webhook amount check). Decide whether Stripe sends receipts
   (Settings → Emails) — see the email limit below.
4. **Webhook endpoint.** Dashboard → Developers → Webhooks → Add endpoint,
   URL `https://<public origin>/api/stripe/webhook`. Subscribe to exactly:
   `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`,
   `checkout.session.expired`, `charge.refunded`,
   `payment_intent.payment_failed`. Copy the endpoint's signing secret into
   `STRIPE_WEBHOOK_SECRET`.
5. **Keys.** Developers → API keys: the secret key goes into
   `STRIPE_SECRET_KEY` on the server only. The publishable key is not needed
   at all — hosted Checkout means no Stripe.js and no card fields of ours.
6. **Prove it in test mode before live.** A test-card purchase end to end:
   preview, checkout, webhook delivered (check the endpoint's event log in
   the dashboard), plan and ICS unlock, then refund the test payment in the
   dashboard and confirm the token stops working. Also check a founding
   purchase shows US$9 and that the order file contains a token hash, not a
   token.
7. **Live mode** is the same steps again with live values, plus whatever
   the Eve Count Stripe account still needs for payouts and tax settings.
   That account state has not been checked here.

## Honest limits

- **Single instance only.** The JSON file store and the in-memory rate
  limits are correct for exactly one process. Two instances would clobber
  the file, could oversell the founding cap, and would each rate-limit
  separately. Scaling past one small service means the Firestore/KV store
  first, with transactions.
- **A narrow founding race remains.** If a payment completes in the last
  minutes of a session and Stripe's webhook is delayed past the 35-minute
  reservation, the slot may be re-offered and the late webhook will still be
  honoured — someone who paid always gets their plan. Worst case is a
  founding cohort of 101, not a buyer without a product.
- **Token loss has no self-service recovery.** No accounts, no email on the
  order, only a hash on the server. If a buyer clears their browser before
  downloading, recovery is manual support: find the payment in Stripe by
  `orderId` metadata, verify the buyer, and issue a fresh token by hand —
  and even that tooling is not built. The frontend should push the ICS
  download and a "save your private link" step hard.
- **No email delivery yet.** Design note for when it is wanted: enable
  Stripe receipts for proof of payment, and for the plan itself either read
  `customer_details.email` from the completed session in the webhook and
  send the ICS as an attachment from an Eve Count address, or collect the
  email in the interview. Either way the access token should not travel by
  email in a URL query string; attach the file, or send a short-lived
  single-purpose link. This needs a mail provider decision and consent copy,
  so it is deliberately not in v1.
- **Rate limits behind a proxy.** The client IP is the socket address unless
  `trustProxy` is enabled in config, so behind a reverse proxy without that
  setting every visitor shares one bucket. Only enable it when the proxy is
  trusted to set `X-Forwarded-For` itself.
- **Answers are health-adjacent data at rest.** Screening answers sit in the
  JSON store in plain text (file mode `0600`). Retention, deletion requests
  and backups need a decision before launch; the store keeps orders forever
  as built.
- **Not proven against real Stripe.** Every test uses a fake Stripe fetch
  and locally signed webhooks. The REST shapes follow Stripe's documented
  Checkout Session and signature scheme, but the first test-mode purchase is
  the real proof, and `expires_at` and price behaviour should be watched
  there.
- **No PDF, no accounts, no re-download portal** beyond the token routes.
  Refunds are initiated in the Stripe dashboard; there is no refund button
  in the product.
