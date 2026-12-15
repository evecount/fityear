// Entry point: node src/server/main.mjs
// Health, preview and static files work with no Stripe env at all; checkout
// fails clearly (503, naming the missing vars) until Stripe is configured.

import { createServer } from 'node:http';
import * as core from '../core/index.mjs';
import { createApp } from './app.mjs';
import { configFromEnv, missingStripeEnv } from './config.mjs';
import { createFileStore, createMemoryStore } from './store.mjs';

const config = configFromEnv();
const store = config.dataFile ? createFileStore(config.dataFile) : createMemoryStore();
if (!config.dataFile) {
  console.warn('DATA_FILE is not set: orders live in memory and vanish on restart.');
}
const missing = missingStripeEnv(config);
if (missing.length) console.warn(`Stripe not configured yet (missing: ${missing.join(', ')}). Checkout will return 503.`);

const server = createServer(createApp({ store, core, config }));
server.listen(config.port, () => console.log(`FitYear listening on port ${config.port}`));
