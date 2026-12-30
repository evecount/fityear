// Entry point: node src/server/main.mjs
// Preview works with no Stripe env. Checkout needs STRIPE_SECRET_KEY.
// Turso is used when set; otherwise DATABASE_URL (Postgres) or a local
// SQLite file. DOWNLOAD_TOKEN_SECRET is generated and stored if unset.

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import * as core from '../core/index.mjs';
import { createApp } from './app.mjs';
import { configFromEnv, missingStripeEnv } from './config.mjs';
import { missingEmailEnv } from './email.mjs';
import { createStoreFromEnv } from './store.mjs';

const config = configFromEnv();
const store = await createStoreFromEnv(process.env);
if (config.tursoDatabaseUrl && config.tursoAuthToken) {
  console.log('Using Turso HTTP store for orders and webhook events.');
} else if (process.env.DATABASE_URL) {
  console.log('Using Postgres for orders and webhook events.');
} else {
  console.log('TURSO_DATABASE_URL is not set: using a local SQLite file for orders.');
}

if (!config.downloadLinkSecret) {
  const existing = await store.getMeta?.('download_token_secret');
  if (existing) config.downloadLinkSecret = existing;
  else {
    config.downloadLinkSecret = randomBytes(32).toString('base64url');
    await store.setMeta?.('download_token_secret', config.downloadLinkSecret);
    console.log('DOWNLOAD_TOKEN_SECRET was unset: generated and stored a server secret.');
  }
}

const missing = missingStripeEnv(config);
if (missing.length) console.warn(`Stripe not configured yet (missing: ${missing.join(', ')}). Checkout will return 503.`);
const missingMail = missingEmailEnv({ ...config, downloadLinkSecret: config.downloadLinkSecret });
if (missingMail.length) {
  console.warn(`Download email not configured yet (missing: ${missingMail.join(', ')}). The success page can still unlock the plan.`);
}

const server = createServer(createApp({ store, core, config }));
server.listen(config.port, () => console.log(`FitYear listening on port ${config.port}`));
