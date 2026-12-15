// Configuration. Values come from environment variables only; no secret
// values live in code. See .env.example for the names.

export const DEFAULTS = Object.freeze({
  foundingCap: 100,
  foundingAmountUsd: 9,
  standardAmountUsd: 19,
  // A founding reservation is held a little longer than the Stripe Checkout
  // Session itself lives, so a webhook that arrives shortly after payment
  // still finds its slot held.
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
  }),
});

export function configFromEnv(env = process.env) {
  return {
    ...DEFAULTS,
    stripeSecretKey: env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    priceStandard: env.STRIPE_PRICE_FITYEAR_STANDARD || '',
    priceFounding: env.STRIPE_PRICE_FITYEAR_FOUNDING || '',
    publicBaseUrl: (env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    port: Number(env.PORT || 3000),
    dataFile: env.DATA_FILE || '',
    trustProxy: env.TRUST_PROXY === '1',
  };
}

// Names (never values) of the env vars checkout needs but does not have.
export function missingStripeEnv(config) {
  const missing = [];
  if (!config.stripeSecretKey) missing.push('STRIPE_SECRET_KEY');
  if (!config.stripeWebhookSecret) missing.push('STRIPE_WEBHOOK_SECRET');
  if (!config.priceStandard) missing.push('STRIPE_PRICE_FITYEAR_STANDARD');
  if (!config.priceFounding) missing.push('STRIPE_PRICE_FITYEAR_FOUNDING');
  if (!config.publicBaseUrl) missing.push('PUBLIC_BASE_URL');
  return missing;
}
