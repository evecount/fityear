# FitYear (working name), local build

First Eve Count single-use Stripe tool: a personalised 52-week workout
calendar, paid once, no subscription. US$19 standard, US$9 founding for the
first 100 buyers (decided 10 Dec 2026). Built locally 13 Dec 2026.

**Not launched.** No Stripe product, no deploy, no public push. The public
prototype in `~/workspace/fityear/` is untouched and must not receive this
code: the paid session library is server-side only.

## Run locally

Node 24, zero npm dependencies, nothing to install.

```sh
npm test          # core + server + integration
npm start         # http://localhost:3000, preview works, checkout 503s
                  # clearly until Stripe env vars are set (names in .env.example)
```

Set `DATA_FILE` for a persistent JSON order store; without it orders are
in memory only.

## Shape

- `src/core/` session library, screening, deterministic plan, preview, ICS.
  Server-side only.
- `src/server/` one Node service: static frontend, `/api/preview`,
  `/api/checkout`, signature-verified `/api/stripe/webhook`, token-gated
  `/api/plan` and `/api/plan.ics`. Reusable layer for the next tools.
- `public/` static interview, free preview (week 1 only), paid plan,
  print/PDF stylesheet, calendar download, private re-download link.
- `docs/` SESSION_LIBRARY, DRAFT_COPY, STRIPE_LAYER, FRONTEND, HOSTING.

Start with `BUILD_REPORT.md` for what is tested, what blocks taking money,
and the decisions Gwen still owns.
