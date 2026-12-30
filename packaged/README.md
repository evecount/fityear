# FitYear packaged app

Live-ready Eve Count FitYear till. US$19 one-time. Adults only. General
fitness planning, not medical advice or coaching.

```sh
npm install
npm test
npm start
```

Checkout needs `STRIPE_SECRET_KEY`. The price defaults to
`price_1UrvUBJX7P4FcFtYqFdQTrpK`. If `APP_BASE_URL` is unset, Stripe
return URLs use the request host. If `TURSO_DATABASE_URL` is unset, the
server uses `DATABASE_URL` when present, otherwise a local SQLite file.
The `/success?session_id=` page verifies the Checkout Session with Stripe
and unlocks the 52-week plan, PDF and ICS even before webhook or Resend
keys are set.
