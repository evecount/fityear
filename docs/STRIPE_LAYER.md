# FitYear server and Stripe layer

One reusable shape for Eve Count single-use tools: **Checkout Session +
signature-verified webhook + confirmed-payment fulfilment + HMAC-signed
download email + Turso persistence**. One-time payment only. There is no
subscription code anywhere in this layer.

Node 24 ESM, zero npm dependencies (`node:http`, `node:crypto`, global
`fetch`). Stripe, Turso and Resend are called over HTTP; fetch is
injectable, which is how the tests run with no network and no live keys.

Nothing here has been deployed. No Stripe webhook has been registered and
no real email has been sent. Dashboard steps below are for later, test
mode first, and only with Gwen's go.

## Architecture

```
browser ── POST /api/preview ──────────────► sample week only, rate limited
        ── POST /api/checkout {answers} ───► validate → screening gate
                                              → order (US$19 unless founding is on)
                                              → Stripe Checkout Session
                                              ◄─ {orderId, tier, amountUsd,
                                                  checkoutUrl, accessToken}
        ── (pays on Stripe's hosted page)
Stripe  ── POST /api/stripe/webhook ───────► verify signature → mark paid
                                              → email HMAC download link
browser ── GET /api/order-status (Bearer) ─► poll until paid
        ── GET /api/plan      (Bearer) ────► 52 weeks, generated server-side
        ── GET /api/plan.ics  (Bearer) ────► calendar file
        ── GET /?orderId=&sig=             ► emailed signed link opens the plan
        ── GET /api/download  (?orderId&sig)► ICS while the order is paid
```

Rules the code enforces:

- **Paid generation is server-side only.** Answers are stored on the server
  at checkout time. Stripe receives the `orderId` and nothing else about
  the buyer — no answers in metadata, no answers in URLs. The plan is
  generated from the stored answers on each authorised request.
- **Screening gate before money.** Adults only. `clearance_required` and
  `not_eligible` get a 422 with the screening message, no order is created
  and Stripe is never called. The free preview is also withheld
  (`preview: null`, screening status included).
- **One active price.** Checkout uses `STRIPE_PRICE_FITYEAR_STANDARD` at
  `FITYEAR_AMOUNT_CENTS` (default 1900, USD). The browser never names a
  price. Quantity 1. Promo codes are forced off. Payment methods are left
  to the Stripe Dashboard.
- **Founding offer is off by default.** The earlier US$9 / first-100 path
  remains in the store behind `FITYEAR_FOUNDING_ENABLED=1`. Leave that
  unset unless a founding price ID is actually configured. The public page
  advertises US$19 only.
- **Entitlement token.** 32 random bytes, returned once at checkout, stored
  only as a SHA-256 hash, and inactive until a verified webhook marks the
  order paid. It never appears in the Stripe success URL (that carries the
  `orderId` only) or in Stripe metadata. A full refund revokes it.
- **Webhook trust.** Path `POST /api/stripe/webhook`. Raw body,
  `Stripe-Signature` HMAC SHA-256 over `<timestamp>.<body>`, 5-minute
  timestamp tolerance, timing-safe compare. Idempotent by event id:
  duplicate deliveries are a 200 no-op, unknown event types are
  acknowledged. `checkout.session.completed` and
  `checkout.session.async_payment_succeeded` grant only when
  `payment_status` is `paid`, the session matches the order, and the
  amount/currency Stripe reports match what the order was priced at.
  Also handled: `checkout.session.expired`, `charge.refunded` (full refund
  revokes; a partial refund does not), `payment_intent.payment_failed`
  (recorded; the buyer may still retry in the same session).
- **Delivery.** After confirmed payment the server reads the buyer email
  from the completed Checkout Session (`customer_details.email`) and, when
  Resend is configured, emails an HMAC-signed link. The signature is over
  the order ID only. The link stops working after a full refund. A mail
  failure does not undo a verified payment. The in-browser token flow is
  kept.
- **Persistence.** Turso HTTP store when `TURSO_DATABASE_URL` and
  `TURSO_AUTH_TOKEN` are set, so free-tier restarts lose nothing. JSON
  file store and in-memory store remain for local use and tests.
- **Abuse surface.** Per-IP fixed-window rate limits on preview (30/10 min),
  checkout (10/10 min) and signed download (30/10 min), 32 KB JSON body cap
  (512 KB for the webhook), JSON errors, security headers, no CORS headers
  at all, `no-store` on every API response.

### Files

| File | What |
|---|---|
| `src/server/app.mjs` | `createApp({store, stripe, core, config, now, fetchImpl})` → request handler. |
| `src/server/main.mjs` | Entry point: Turso/file/memory store, listens on `PORT`. |
| `src/server/store.mjs` | In-memory, JSON file, and Turso HTTP stores. |
| `src/server/stripe.mjs` | REST client (injectable fetch) + webhook signature verification. |
| `src/server/email.mjs` | HMAC download links + optional Resend send. |
| `src/server/config.mjs` | Env names, defaults, missing-env check. |
| `test/server.test.mjs` | Fake core, fake Stripe, fake Resend, fake Turso. |

### API

| Route | Auth | Returns |
|---|---|---|
| `GET /api/health` | – | `{ok, service, stripeConfigured}` |
| `POST /api/preview` `{answers}` | – | `{screening, preview, disclaimer}` |
| `POST /api/checkout` `{answers}` | – | `{orderId, tier, amountUsd, amountCents, checkoutUrl, accessToken}` |
| `POST /api/stripe/webhook` | Stripe signature | `{received: true}` |
| `GET /api/order-status?orderId=` | Bearer token | `{orderId, status, tier}` |
| `GET /api/plan` | Bearer token | `{orderId, tier, plan, disclaimer}` |
| `GET /api/plan.ics` | Bearer token | `text/calendar` attachment |
| `GET /api/download?orderId=&sig=` | HMAC sig | ICS while paid |
| `GET /api/download/plan?orderId=&sig=` | HMAC sig | same JSON as `/api/plan` |

Success URL is `PUBLIC_BASE_URL + /success.html?orderId=<id>` and cancel is
`PUBLIC_BASE_URL + /?checkout=cancelled`. The emailed link is
`PUBLIC_BASE_URL + /?orderId=<id>&sig=<hmac>`.

## Environment (names only)

See `.env.example`. Real values belong in the hosting provider's secret
store, never in git, chat, or the browser.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_FITYEAR_STANDARD` — active US$19 one-time price ID
- `FITYEAR_AMOUNT_CENTS` — must match that price; default 1900
- `PUBLIC_BASE_URL`
- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `DOWNLOAD_LINK_SECRET`
- `PORT`, `DATA_FILE`, `TRUST_PROXY`
- Optional, founding only: `FITYEAR_FOUNDING_ENABLED`,
  `STRIPE_PRICE_FITYEAR_FOUNDING`, `FITYEAR_FOUNDING_AMOUNT_CENTS`

Health, preview and static files work with none of these set. Checkout
returns 503 naming the missing Stripe variables (names, never values).

## Stripe dashboard setup, later (test mode first)

Do all of this in **test mode** first. Do not register a live webhook,
switch a deployment to live keys, or take a real payment without Gwen's go.

1. **Product.** Use the existing FitYear product
   `prod_VtiwuOLRVGwDC5` and active price `price_1UrvUBJX7P4FcFtYqFdQTrpK`
   (US$19.00, USD, one-time). Confirm the live/test mode before copying IDs
   into the host.
2. **Checkout settings.** Confirm promotion codes stay off. The server
   already sends `allow_promotion_codes=false`. Do not hard-code
   `payment_method_types`; leave cards and PayNow to the Dashboard.
3. **Webhook endpoint.** URL `https://<public origin>/api/stripe/webhook`.
   Subscribe to exactly: `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `checkout.session.expired`,
   `charge.refunded`, `payment_intent.payment_failed`. This coding pass
   does **not** register that endpoint.
4. **Keys.** Secret key into `STRIPE_SECRET_KEY` on the server only. The
   publishable key is not needed.
5. **Email.** Verify one Resend domain (Gwen's step), set `EMAIL_FROM`,
   `RESEND_API_KEY` and `DOWNLOAD_LINK_SECRET`.
6. **Prove it in test mode before live.** A test-card purchase end to end:
   preview, checkout, webhook delivered, plan unlock, email received in a
   sink or test inbox, signed link opens the plan, then a full refund
   stops both the token and the signed link.

## Honest limits

- **Webhook is not registered** in this pass. Tests use locally signed
  events and fake Stripe/Resend/Turso.
- **Email needs a verified domain** and the three mail env vars. Until
  then payment still unlocks the in-browser token flow.
- **JSON file store is single instance.** Prefer Turso on Render free tier.
- **Token or email loss** still needs a support path. The signed email link
  is the recovery route once mail is configured.
- **Refund-policy wording is unresolved.** Draft copy still disagrees
  (30-day no-questions versus 14-day materially-different). This pass does
  not settle it.
- **Answers are health-adjacent data at rest.** Retention and deletion
  still need a decision before launch.
- **Not proven against real Stripe or real Resend.** First test-mode
  purchase is the real proof.
