// Configuration. Values come from environment variables only; no secret
// values live in code. See .env.example for the names.

export const DEFAULT_PRICE_ID = 'price_1UrvUBJX7P4FcFtYqFdQTrpK';

export const DEFAULTS = Object.freeze({
  foundingEnabled: false,
  foundingCap: 100,
  foundingAmountCents: 900,
  amountCents: 1900,
  currency: 'usd',
  reservationTtlMs: 35 * 60 * 1000,
  checkoutSessionTtlMs: 31 * 60 * 1000,
  webhookToleranceSec: 300,
  maxBodyBytes: 32 * 1024,
  maxWebhookBodyBytes: 512 * 1024,
  trustProxy: true,
  successPath: '/success',
  cancelPath: '/?checkout=cancelled',
  rateLimits: Object.freeze({
    preview: Object.freeze({ limit: 30, windowMs: 10 * 60 * 1000 }),
    checkout: Object.freeze({ limit: 10, windowMs: 10 * 60 * 1000 }),
    download: Object.freeze({ limit: 30, windowMs: 10 * 60 * 1000 }),
    success: Object.freeze({ limit: 30, windowMs: 10 * 60 * 1000 }),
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
    priceStandard: env.STRIPE_PRICE_ID || env.STRIPE_PRICE_FITYEAR_STANDARD || DEFAULT_PRICE_ID,
    priceFounding: env.STRIPE_PRICE_FITYEAR_FOUNDING || '',
    foundingEnabled: env.FITYEAR_FOUNDING_ENABLED === '1',
    amountCents: positiveInt(env.FITYEAR_AMOUNT_CENTS, DEFAULTS.amountCents),
    foundingAmountCents: positiveInt(env.FITYEAR_FOUNDING_AMOUNT_CENTS, DEFAULTS.foundingAmountCents),
    publicBaseUrl: (env.APP_BASE_URL || env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),
    port: Number(env.PORT || 3000),
    dataFile: env.DATA_FILE || '',
    sqliteFile: env.SQLITE_FILE || '',
    trustProxy: env.TRUST_PROXY !== '0',
    tursoDatabaseUrl: env.TURSO_DATABASE_URL || '',
    tursoAuthToken: env.TURSO_AUTH_TOKEN || '',
    resendApiKey: env.RESEND_API_KEY || '',
    emailFrom: env.EMAIL_FROM || '',
    downloadLinkSecret: env.DOWNLOAD_TOKEN_SECRET || env.DOWNLOAD_LINK_SECRET || '',
  };
}

// Checkout needs a Stripe secret key. Price ID has a live default. Webhook
// secret and mail keys are optional: the success page can confirm payment
// by retrieving the Checkout Session from Stripe.
export function missingStripeEnv(config) {
  const missing = [];
  if (!config.stripeSecretKey) missing.push('STRIPE_SECRET_KEY');
  if (!config.priceStandard) missing.push('STRIPE_PRICE_ID');
  if (config.foundingEnabled && !config.priceFounding) missing.push('STRIPE_PRICE_FITYEAR_FOUNDING');
  return missing;
}

const HOST_RE = /^[a-z0-9.-]+(?::\d+)?$/i;

export function requestBaseUrl(req, config) {
  if (config.publicBaseUrl) return config.publicBaseUrl;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http'
    ? forwardedProto
    : (req.socket?.encrypted ? 'https' : 'http');
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || String(req.headers.host || '').trim();
  if (!HOST_RE.test(host)) return '';
  return `${proto}://${host}`;
}
