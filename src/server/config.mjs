// Configuration. Values come from environment variables only; no secret
// values live in code. See .env.example for the names.

export const DEFAULTS = Object.freeze({
  foundingEnabled: false,
  foundingCap: 100,
  foundingAmountCents: 900,
  amountCents: 1900,
  currency: 'usd',
  // A founding reservation is held a little longer than the Stripe Checkout
  // Session itself lives, so a webhook that arrives shortly after payment
  // still finds its slot held. Used only when foundingEnabled is true.
  reservationTtlMs: 35 * 60 * 1000,
  checkoutSessionTtlMs: 31 * 60 * 1000, // Stripe requires >= 30 minutes
  webhookToleranceSec: 300,
  maxBodyBytes: 32 * 1024,
  maxWebhookBodyBytes: 512 * 1024,
  trustProxy: false,
  successPath: '/success.html',
  cancelPath: '/?checkout=cancelled',
  rateLimits: Object.freeze({
    preview: Object.freeze({ limit: 30, windowMs: 10 * 60 * 1000 }),
    checkout: Object.freeze({ limit: 10, windowMs: 10 * 60 * 1000 }),
    download: Object.freeze({ limit: 30, windowMs: 10 * 60 * 1000 }),
  }),
});

function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

export function configFromEnv(env = process.env) {
  return {
    ...DEFAULTS,
    stripeSecretKey: env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    priceStandard: env.STRIPE_PRICE_FITYEAR_STANDARD || '',
    priceFounding: env.STRIPE_PRICE_FITYEAR_FOUNDING || '',
    foundingEnabled: env.FITYEAR_FOUNDING_ENABLED === '1',
    amountCents: positiveInt(env.FITYEAR_AMOUNT_CENTS, DEFAULTS.amountCents),
    foundingAmountCents: positiveInt(env.FITYEAR_FOUNDING_AMOUNT_CENTS, DEFAULTS.foundingAmountCents),
    publicBaseUrl: (env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    port: Number(env.PORT || 3000),
    dataFile: env.DATA_FILE || '',
    trustProxy: env.TRUST_PROXY === '1',
    tursoDatabaseUrl: env.TURSO_DATABASE_URL || '',
    tursoAuthToken: env.TURSO_AUTH_TOKEN || '',
    resendApiKey: env.RESEND_API_KEY || '',
    emailFrom: env.EMAIL_FROM || '',
    downloadLinkSecret: env.DOWNLOAD_LINK_SECRET || '',
  };
}

// Names (never values) of the env vars checkout needs but does not have.
export function missingStripeEnv(config) {
  const missing = [];
  if (!config.stripeSecretKey) missing.push('STRIPE_SECRET_KEY');
  if (!config.stripeWebhookSecret) missing.push('STRIPE_WEBHOOK_SECRET');
  if (!config.priceStandard) missing.push('STRIPE_PRICE_FITYEAR_STANDARD');
  if (config.foundingEnabled && !config.priceFounding) missing.push('STRIPE_PRICE_FITYEAR_FOUNDING');
  if (!config.publicBaseUrl) missing.push('PUBLIC_BASE_URL');
  return missing;
}
