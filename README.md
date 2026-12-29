# FitYear (working name), local build

First Eve Count single-use Stripe tool: a personalised 52-week workout
calendar, paid once, no subscription. Active price is US$19 one-time.
The earlier US$9 founding offer is switched off by default.

**Not launched.** No deploy, no public push, no live webhook. The paid
session library is server-side only.

## Run locally

Node 24, zero npm dependencies, nothing to install.

```sh
npm test          # core + server + integration
npm start         # http://localhost:3000, preview works, checkout 503s
                  # clearly until Stripe env vars are set (names in .env.example)
```

Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for persistent orders, or
`DATA_FILE` for a local JSON store. Without either, orders are in memory
only. Download email is skipped until `RESEND_API_KEY`, `EMAIL_FROM` and
`DOWNLOAD_LINK_SECRET` are set.

## Shape

- `src/core/` session library, screening, deterministic plan, preview, ICS.
  Server-side only.
- `src/server/` one Node service: static frontend, `/api/preview`,
  `/api/checkout`, signature-verified `/api/stripe/webhook`, token-gated
  `/api/plan` and `/api/plan.ics`, HMAC-signed `/api/download`. Reusable
  payment and delivery layer for the next tools.
- `public/` static interview, free preview (week 1 only), paid plan,
  print/PDF stylesheet, calendar download, private re-download link.
- `docs/` SESSION_LIBRARY, DRAFT_COPY, STRIPE_LAYER, FRONTEND, HOSTING.

Start with `docs/STRIPE_LAYER.md` for checkout, webhook events, env var
names, and the decisions still left open.
