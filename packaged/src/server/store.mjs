// Order / entitlement store.
//
// Interface (all methods async, so a Turso HTTP store and the in-memory /
// file stores share one call shape):
//
//   createOrderWithReservation(fields, { foundingEnabled, foundingCap, nowMs,
//                                        reservationTtlMs, foundingAmountCents,
//                                        amountCents, currency })
//       -> order   When foundingEnabled, atomically decides the tier:
//                  founding while (paid founding orders + unexpired founding
//                  reservations) < foundingCap, otherwise standard. When
//                  founding is off, every order is standard at amountCents.
//   getOrder(orderId)                 -> order | null
//   getOrderByTokenHash(hash)         -> order | null
//   getOrderByPaymentIntent(id)       -> order | null
//   updateOrder(orderId, patch)       -> order | null
//   hasProcessedEvent(eventId)        -> boolean
//   recordProcessedEvent(eventId)     -> void
//   init()                            -> void   (Turso creates tables)
//
// An order is a plain JSON object:
//   { id, answers, tier, amountCents, amountUsd, currency, status,
//     accessTokenHash, createdAt, reservationExpiresAt, checkoutSessionId,
//     paymentIntentId, paidAt, refundedAt, lastPaymentFailure, email,
//     emailSentAt }
// status: 'pending' | 'paid' | 'expired' | 'refunded' | 'checkout_failed'
// The raw access token is NEVER stored, only its SHA-256 hash.
//
// Answers are stored server-side here and are never sent to Stripe.
// Buyer email is stored after Stripe confirms payment, still server-side.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function foundingSlotsUsed(orders, nowMs) {
  let used = 0;
  for (const o of orders.values()) {
    if (o.tier !== 'founding') continue;
    if (o.status === 'paid') used += 1;
    else if (o.status === 'pending' && o.reservationExpiresAt > nowMs) used += 1;
    // expired / refunded / checkout_failed / lapsed reservations free the slot
  }
  return used;
}

function emptyOrder(fields, opts) {
  const founding = Boolean(opts.foundingEnabled)
    && foundingSlotsUsed(opts.orders ?? new Map(), opts.nowMs) < opts.foundingCap;
  const amountCents = founding ? opts.foundingAmountCents : opts.amountCents;
  return {
    id: fields.id,
    answers: structuredClone(fields.answers),
    tier: founding ? 'founding' : 'standard',
    amountCents,
    amountUsd: amountCents / 100,
    currency: opts.currency || 'usd',
    status: 'pending',
    accessTokenHash: fields.accessTokenHash,
    createdAt: opts.nowMs,
    reservationExpiresAt: opts.nowMs + opts.reservationTtlMs,
    checkoutSessionId: null,
    paymentIntentId: null,
    paidAt: null,
    refundedAt: null,
    lastPaymentFailure: null,
    email: fields.answers?.email ?? null,
    emailSentAt: null,
  };
}

class BaseStore {
  constructor() {
    this.orders = new Map();
    this.processedEvents = new Set();
    this.meta = new Map();
  }

  persist() {}

  async init() {}

  async createOrderWithReservation(fields, opts) {
    // Synchronous count + insert: atomic within this process.
    if (this.orders.has(fields.id)) throw new Error(`duplicate order id ${fields.id}`);
    const order = emptyOrder(fields, { ...opts, orders: this.orders });
    this.orders.set(order.id, order);
    this.persist();
    return structuredClone(order);
  }

  async getOrder(orderId) {
    const o = this.orders.get(orderId);
    return o ? structuredClone(o) : null;
  }

  async getOrderByTokenHash(hash) {
    for (const o of this.orders.values()) {
      if (o.accessTokenHash === hash) return structuredClone(o);
    }
    return null;
  }

  async getOrderByPaymentIntent(paymentIntentId) {
    if (!paymentIntentId) return null;
    for (const o of this.orders.values()) {
      if (o.paymentIntentId === paymentIntentId) return structuredClone(o);
    }
    return null;
  }

  async getOrderByCheckoutSession(sessionId) {
    if (!sessionId) return null;
    for (const o of this.orders.values()) {
      if (o.checkoutSessionId === sessionId) return structuredClone(o);
    }
    return null;
  }

  async getMeta(key) {
    return this.meta?.get(key) ?? null;
  }

  async setMeta(key, value) {
    this.meta ??= new Map();
    this.meta.set(key, value);
    this.persist();
  }

  async updateOrder(orderId, patch) {
    const o = this.orders.get(orderId);
    if (!o) return null;
    Object.assign(o, patch);
    if (patch.amountCents != null) o.amountUsd = o.amountCents / 100;
    this.persist();
    return structuredClone(o);
  }

  async hasProcessedEvent(eventId) {
    return this.processedEvents.has(eventId);
  }

  async recordProcessedEvent(eventId) {
    this.processedEvents.add(eventId);
    this.persist();
  }
}

export function createMemoryStore() {
  return new BaseStore();
}

// JSON file store. SINGLE INSTANCE ONLY: one process, one file, no locking
// across machines. Writes are atomic (temp file + rename, mode 0600) so a
// crash cannot leave a half-written file, but two running instances would
// clobber each other and each would rate-limit separately.
export function createFileStore(filePath) {
  const store = new BaseStore();
  if (existsSync(filePath)) {
    const data = JSON.parse(readFileSync(filePath, 'utf8'));
    for (const o of data.orders ?? []) {
      if (o.amountCents == null && o.amountUsd != null) o.amountCents = Math.round(o.amountUsd * 100);
      if (o.amountUsd == null && o.amountCents != null) o.amountUsd = o.amountCents / 100;
      if (!o.currency) o.currency = 'usd';
      store.orders.set(o.id, o);
    }
    store.processedEvents = new Set(data.processedEvents ?? []);
    store.meta = new Map(Object.entries(data.meta ?? {}));
  } else {
    mkdirSync(dirname(filePath), { recursive: true });
  }
  store.persist = () => {
    const tmp = `${filePath}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify({
      orders: [...store.orders.values()],
      processedEvents: [...store.processedEvents],
      meta: Object.fromEntries(store.meta ?? []),
    }), { mode: 0o600 });
    renameSync(tmp, filePath);
  };
  return store;
}

export function tursoHttpUrl(url) {
  return String(url || '')
    .trim()
    .replace(/^libsql:/i, 'https:')
    .replace(/^turso:/i, 'https:')
    .replace(/\/+$/, '');
}

function tursoArg(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'number' && Number.isInteger(value)) {
    return { type: 'integer', value: String(value) };
  }
  if (typeof value === 'number') return { type: 'float', value };
  return { type: 'text', value: String(value) };
}

function decodeCell(cell) {
  if (cell == null) return null;
  if (typeof cell !== 'object') return cell;
  if (cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  if (cell.type === 'text') return cell.value;
  return cell.value ?? null;
}

function rowsFromResult(result) {
  const cols = (result?.cols ?? []).map((c) => c.name);
  return (result?.rows ?? []).map((row) => {
    const obj = {};
    row.forEach((cell, i) => { obj[cols[i]] = decodeCell(cell); });
    return obj;
  });
}

function orderFromRow(row) {
  if (!row) return null;
  const amountCents = Number(row.amount_cents);
  return {
    id: row.id,
    answers: JSON.parse(row.answers),
    tier: row.tier,
    amountCents,
    amountUsd: amountCents / 100,
    currency: row.currency,
    status: row.status,
    accessTokenHash: row.access_token_hash,
    createdAt: row.created_at == null ? null : Number(row.created_at),
    reservationExpiresAt: row.reservation_expires_at == null ? null : Number(row.reservation_expires_at),
    checkoutSessionId: row.checkout_session_id,
    paymentIntentId: row.payment_intent_id,
    paidAt: row.paid_at == null ? null : Number(row.paid_at),
    refundedAt: row.refunded_at == null ? null : Number(row.refunded_at),
    lastPaymentFailure: row.last_payment_failure ? JSON.parse(row.last_payment_failure) : null,
    email: row.email,
    emailSentAt: row.email_sent_at == null ? null : Number(row.email_sent_at),
  };
}

const ORDER_COLUMNS = `id, answers, tier, amount_cents, currency, status, access_token_hash,
  created_at, reservation_expires_at, checkout_session_id, payment_intent_id, paid_at,
  refunded_at, last_payment_failure, email, email_sent_at`;

/**
 * Turso / libSQL store over the HTTP pipeline API. Zero npm dependencies.
 * Activated when TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are set.
 */
export function createTursoStore({
  url, authToken, fetchImpl = globalThis.fetch,
} = {}) {
  const base = tursoHttpUrl(url);
  if (!base || !authToken) throw new Error('Turso store needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');

  async function pipeline(statements) {
    const requests = statements.map((stmt) => ({
      type: 'execute',
      stmt: {
        sql: stmt.sql,
        args: (stmt.args ?? []).map(tursoArg),
      },
    }));
    requests.push({ type: 'close' });
    const res = await fetchImpl(`${base}/v2/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Turso request failed (${res.status})`);
    }
    const results = data.results ?? [];
    for (const item of results) {
      if (item?.type === 'error') {
        throw new Error(item.error?.message || 'Turso statement failed');
      }
    }
    return results
      .filter((item) => item?.response?.type === 'execute')
      .map((item) => item.response.result);
  }

  async function execute(sql, args = []) {
    const [result] = await pipeline([{ sql, args }]);
    return result;
  }

  const store = {
    async init() {
      await pipeline([
        { sql: `CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          answers TEXT NOT NULL,
          tier TEXT NOT NULL,
          amount_cents INTEGER NOT NULL,
          currency TEXT NOT NULL,
          status TEXT NOT NULL,
          access_token_hash TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          reservation_expires_at INTEGER,
          checkout_session_id TEXT,
          payment_intent_id TEXT,
          paid_at INTEGER,
          refunded_at INTEGER,
          last_payment_failure TEXT,
          email TEXT,
          email_sent_at INTEGER
        )` },
        { sql: 'CREATE INDEX IF NOT EXISTS orders_token ON orders(access_token_hash)' },
        { sql: 'CREATE INDEX IF NOT EXISTS orders_pi ON orders(payment_intent_id)' },
        { sql: `CREATE TABLE IF NOT EXISTS processed_events (
          id TEXT PRIMARY KEY,
          processed_at INTEGER NOT NULL
        )` },
        { sql: `CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )` },
        { sql: 'CREATE INDEX IF NOT EXISTS orders_cs ON orders(checkout_session_id)' },
      ]);
    },

    async createOrderWithReservation(fields, opts) {
      // One INSERT ... SELECT so the founding count and the row write are
      // a single SQLite statement. Two HTTP pipelines cannot share a
      // transaction, so BEGIN/COMMIT across requests would not be atomic.
      const foundingEnabled = opts.foundingEnabled ? 1 : 0;
      const foundingCountSql = `(SELECT COUNT(*) FROM orders
         WHERE tier = 'founding' AND (
           status = 'paid' OR (status = 'pending' AND reservation_expires_at > ?)
         ))`;
      await execute(
        `INSERT INTO orders (${ORDER_COLUMNS})
         SELECT ?, ?,
           CASE WHEN ? = 1 AND ${foundingCountSql} < ? THEN 'founding' ELSE 'standard' END,
           CASE WHEN ? = 1 AND ${foundingCountSql} < ? THEN ? ELSE ? END,
           ?, 'pending', ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, NULL`,
        [
          fields.id, JSON.stringify(fields.answers),
          foundingEnabled, opts.nowMs, opts.foundingCap,
          foundingEnabled, opts.nowMs, opts.foundingCap,
          opts.foundingAmountCents, opts.amountCents,
          opts.currency || 'usd', fields.accessTokenHash, opts.nowMs,
          opts.nowMs + opts.reservationTtlMs,
          fields.answers?.email ?? null,
        ],
      );
      return store.getOrder(fields.id);
    },

    async getOrder(orderId) {
      const result = await execute(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`, [orderId]);
      return orderFromRow(rowsFromResult(result)[0] ?? null);
    },

    async getOrderByTokenHash(hash) {
      const result = await execute(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE access_token_hash = ? LIMIT 1`, [hash]);
      return orderFromRow(rowsFromResult(result)[0] ?? null);
    },

    async getOrderByPaymentIntent(paymentIntentId) {
      if (!paymentIntentId) return null;
      const result = await execute(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE payment_intent_id = ? LIMIT 1`,
        [paymentIntentId],
      );
      return orderFromRow(rowsFromResult(result)[0] ?? null);
    },

    async getOrderByCheckoutSession(sessionId) {
      if (!sessionId) return null;
      const result = await execute(
        `SELECT ${ORDER_COLUMNS} FROM orders WHERE checkout_session_id = ? LIMIT 1`,
        [sessionId],
      );
      return orderFromRow(rowsFromResult(result)[0] ?? null);
    },

    async getMeta(key) {
      const result = await execute('SELECT value FROM app_meta WHERE key = ?', [key]);
      return rowsFromResult(result)[0]?.value ?? null;
    },

    async setMeta(key, value) {
      await execute(
        'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, value],
      );
    },

    async updateOrder(orderId, patch) {
      const current = await store.getOrder(orderId);
      if (!current) return null;
      const next = { ...current, ...patch };
      if (next.amountCents != null) next.amountUsd = next.amountCents / 100;
      await execute(
        `UPDATE orders SET answers = ?, tier = ?, amount_cents = ?, currency = ?, status = ?,
          access_token_hash = ?, created_at = ?, reservation_expires_at = ?,
          checkout_session_id = ?, payment_intent_id = ?, paid_at = ?, refunded_at = ?,
          last_payment_failure = ?, email = ?, email_sent_at = ?
         WHERE id = ?`,
        [
          JSON.stringify(next.answers), next.tier, next.amountCents, next.currency, next.status,
          next.accessTokenHash, next.createdAt, next.reservationExpiresAt,
          next.checkoutSessionId, next.paymentIntentId, next.paidAt, next.refundedAt,
          next.lastPaymentFailure ? JSON.stringify(next.lastPaymentFailure) : null,
          next.email ?? next.answers?.email ?? null, next.emailSentAt ?? null,
          orderId,
        ],
      );
      return next;
    },

    async hasProcessedEvent(eventId) {
      const result = await execute('SELECT id FROM processed_events WHERE id = ?', [eventId]);
      return rowsFromResult(result).length > 0;
    },

    async recordProcessedEvent(eventId) {
      await execute(
        'INSERT OR IGNORE INTO processed_events (id, processed_at) VALUES (?, ?)',
        [eventId, Date.now()],
      );
    },
  };

  return store;
}

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  answers TEXT NOT NULL,
  tier TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  access_token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  reservation_expires_at INTEGER,
  checkout_session_id TEXT,
  payment_intent_id TEXT,
  paid_at INTEGER,
  refunded_at INTEGER,
  last_payment_failure TEXT,
  email TEXT,
  email_sent_at INTEGER
);
CREATE INDEX IF NOT EXISTS orders_token ON orders(access_token_hash);
CREATE INDEX IF NOT EXISTS orders_pi ON orders(payment_intent_id);
CREATE INDEX IF NOT EXISTS orders_cs ON orders(checkout_session_id);
CREATE TABLE IF NOT EXISTS processed_events (
  id TEXT PRIMARY KEY,
  processed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function sqliteOrderFromRow(row) {
  if (!row) return null;
  const amountCents = Number(row.amount_cents);
  return {
    id: row.id,
    answers: JSON.parse(row.answers),
    tier: row.tier,
    amountCents,
    amountUsd: amountCents / 100,
    currency: row.currency,
    status: row.status,
    accessTokenHash: row.access_token_hash,
    createdAt: row.created_at == null ? null : Number(row.created_at),
    reservationExpiresAt: row.reservation_expires_at == null ? null : Number(row.reservation_expires_at),
    checkoutSessionId: row.checkout_session_id,
    paymentIntentId: row.payment_intent_id,
    paidAt: row.paid_at == null ? null : Number(row.paid_at),
    refundedAt: row.refunded_at == null ? null : Number(row.refunded_at),
    lastPaymentFailure: row.last_payment_failure ? JSON.parse(row.last_payment_failure) : null,
    email: row.email,
    emailSentAt: row.email_sent_at == null ? null : Number(row.email_sent_at),
  };
}

/**
 * Local SQLite store used when Turso is not configured. Zero extra packages:
 * Node's built-in node:sqlite. Fine for a single process; published hosts
 * that wipe disk on restart should set TURSO_* or DATABASE_URL instead.
 */
export async function createSqliteStore(filePath) {
  const { DatabaseSync } = await import('node:sqlite');
  mkdirSync(dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  db.exec(SQLITE_SCHEMA);

  const getStmt = db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`);
  const store = {
    async init() {},
    async createOrderWithReservation(fields, opts) {
      const foundingEnabled = opts.foundingEnabled ? 1 : 0;
      const foundingCountSql = `(SELECT COUNT(*) FROM orders
         WHERE tier = 'founding' AND (
           status = 'paid' OR (status = 'pending' AND reservation_expires_at > ?)
         ))`;
      db.prepare(
        `INSERT INTO orders (${ORDER_COLUMNS})
         SELECT ?, ?,
           CASE WHEN ? = 1 AND ${foundingCountSql} < ? THEN 'founding' ELSE 'standard' END,
           CASE WHEN ? = 1 AND ${foundingCountSql} < ? THEN ? ELSE ? END,
           ?, 'pending', ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, NULL`,
      ).run(
        fields.id, JSON.stringify(fields.answers),
        foundingEnabled, opts.nowMs, opts.foundingCap,
        foundingEnabled, opts.nowMs, opts.foundingCap,
        opts.foundingAmountCents, opts.amountCents,
        opts.currency || 'usd', fields.accessTokenHash, opts.nowMs,
        opts.nowMs + opts.reservationTtlMs,
        fields.answers?.email ?? null,
      );
      return store.getOrder(fields.id);
    },
    async getOrder(orderId) {
      return sqliteOrderFromRow(getStmt.get(orderId) ?? null);
    },
    async getOrderByTokenHash(hash) {
      return sqliteOrderFromRow(
        db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE access_token_hash = ? LIMIT 1`).get(hash) ?? null,
      );
    },
    async getOrderByPaymentIntent(paymentIntentId) {
      if (!paymentIntentId) return null;
      return sqliteOrderFromRow(
        db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE payment_intent_id = ? LIMIT 1`).get(paymentIntentId) ?? null,
      );
    },
    async getOrderByCheckoutSession(sessionId) {
      if (!sessionId) return null;
      return sqliteOrderFromRow(
        db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE checkout_session_id = ? LIMIT 1`).get(sessionId) ?? null,
      );
    },
    async updateOrder(orderId, patch) {
      const current = await store.getOrder(orderId);
      if (!current) return null;
      const next = { ...current, ...patch };
      if (next.amountCents != null) next.amountUsd = next.amountCents / 100;
      db.prepare(
        `UPDATE orders SET answers = ?, tier = ?, amount_cents = ?, currency = ?, status = ?,
          access_token_hash = ?, created_at = ?, reservation_expires_at = ?,
          checkout_session_id = ?, payment_intent_id = ?, paid_at = ?, refunded_at = ?,
          last_payment_failure = ?, email = ?, email_sent_at = ?
         WHERE id = ?`,
      ).run(
        JSON.stringify(next.answers), next.tier, next.amountCents, next.currency, next.status,
        next.accessTokenHash, next.createdAt, next.reservationExpiresAt,
        next.checkoutSessionId, next.paymentIntentId, next.paidAt, next.refundedAt,
        next.lastPaymentFailure ? JSON.stringify(next.lastPaymentFailure) : null,
        next.email ?? next.answers?.email ?? null, next.emailSentAt ?? null,
        orderId,
      );
      return next;
    },
    async hasProcessedEvent(eventId) {
      return Boolean(db.prepare('SELECT id FROM processed_events WHERE id = ?').get(eventId));
    },
    async recordProcessedEvent(eventId) {
      db.prepare('INSERT OR IGNORE INTO processed_events (id, processed_at) VALUES (?, ?)').run(eventId, Date.now());
    },
    async getMeta(key) {
      return db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key)?.value ?? null;
    },
    async setMeta(key, value) {
      db.prepare(
        'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      ).run(key, value);
    },
  };
  return store;
}

export async function createPostgresStore(connectionString) {
  const pg = await import('pg');
  const pool = new pg.default.Pool({ connectionString, max: 5 });
  const q = (text, params = []) => pool.query(text, params);

  const store = {
    async init() {
      await q(`CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        answers TEXT NOT NULL,
        tier TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        status TEXT NOT NULL,
        access_token_hash TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        reservation_expires_at BIGINT,
        checkout_session_id TEXT,
        payment_intent_id TEXT,
        paid_at BIGINT,
        refunded_at BIGINT,
        last_payment_failure TEXT,
        email TEXT,
        email_sent_at BIGINT
      )`);
      await q('CREATE INDEX IF NOT EXISTS orders_token ON orders(access_token_hash)');
      await q('CREATE INDEX IF NOT EXISTS orders_pi ON orders(payment_intent_id)');
      await q('CREATE INDEX IF NOT EXISTS orders_cs ON orders(checkout_session_id)');
      await q(`CREATE TABLE IF NOT EXISTS processed_events (
        id TEXT PRIMARY KEY,
        processed_at BIGINT NOT NULL
      )`);
      await q(`CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`);
    },
    async createOrderWithReservation(fields, opts) {
      const foundingEnabled = Boolean(opts.foundingEnabled);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const counted = await client.query(
          `SELECT COUNT(*)::int AS used FROM orders
           WHERE tier = 'founding' AND (
             status = 'paid' OR (status = 'pending' AND reservation_expires_at > $1)
           )`,
          [opts.nowMs],
        );
        const founding = foundingEnabled && Number(counted.rows[0]?.used ?? 0) < opts.foundingCap;
        const amountCents = founding ? opts.foundingAmountCents : opts.amountCents;
        await client.query(
          `INSERT INTO orders (${ORDER_COLUMNS})
           VALUES ($1,$2,$3,$4,$5,'pending',$6,$7,$8,NULL,NULL,NULL,NULL,NULL,$9,NULL)`,
          [
            fields.id, JSON.stringify(fields.answers), founding ? 'founding' : 'standard',
            amountCents, opts.currency || 'usd', fields.accessTokenHash, opts.nowMs,
            opts.nowMs + opts.reservationTtlMs, fields.answers?.email ?? null,
          ],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
      return store.getOrder(fields.id);
    },
    async getOrder(orderId) {
      const { rows } = await q(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`, [orderId]);
      return sqliteOrderFromRow(rows[0] ?? null);
    },
    async getOrderByTokenHash(hash) {
      const { rows } = await q(`SELECT ${ORDER_COLUMNS} FROM orders WHERE access_token_hash = $1 LIMIT 1`, [hash]);
      return sqliteOrderFromRow(rows[0] ?? null);
    },
    async getOrderByPaymentIntent(paymentIntentId) {
      if (!paymentIntentId) return null;
      const { rows } = await q(`SELECT ${ORDER_COLUMNS} FROM orders WHERE payment_intent_id = $1 LIMIT 1`, [paymentIntentId]);
      return sqliteOrderFromRow(rows[0] ?? null);
    },
    async getOrderByCheckoutSession(sessionId) {
      if (!sessionId) return null;
      const { rows } = await q(`SELECT ${ORDER_COLUMNS} FROM orders WHERE checkout_session_id = $1 LIMIT 1`, [sessionId]);
      return sqliteOrderFromRow(rows[0] ?? null);
    },
    async updateOrder(orderId, patch) {
      const current = await store.getOrder(orderId);
      if (!current) return null;
      const next = { ...current, ...patch };
      if (next.amountCents != null) next.amountUsd = next.amountCents / 100;
      await q(
        `UPDATE orders SET answers = $1, tier = $2, amount_cents = $3, currency = $4, status = $5,
          access_token_hash = $6, created_at = $7, reservation_expires_at = $8,
          checkout_session_id = $9, payment_intent_id = $10, paid_at = $11, refunded_at = $12,
          last_payment_failure = $13, email = $14, email_sent_at = $15
         WHERE id = $16`,
        [
          JSON.stringify(next.answers), next.tier, next.amountCents, next.currency, next.status,
          next.accessTokenHash, next.createdAt, next.reservationExpiresAt,
          next.checkoutSessionId, next.paymentIntentId, next.paidAt, next.refundedAt,
          next.lastPaymentFailure ? JSON.stringify(next.lastPaymentFailure) : null,
          next.email ?? next.answers?.email ?? null, next.emailSentAt ?? null,
          orderId,
        ],
      );
      return next;
    },
    async hasProcessedEvent(eventId) {
      const { rows } = await q('SELECT id FROM processed_events WHERE id = $1', [eventId]);
      return rows.length > 0;
    },
    async recordProcessedEvent(eventId) {
      await q(
        'INSERT INTO processed_events (id, processed_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [eventId, Date.now()],
      );
    },
    async getMeta(key) {
      const { rows } = await q('SELECT value FROM app_meta WHERE key = $1', [key]);
      return rows[0]?.value ?? null;
    },
    async setMeta(key, value) {
      await q(
        'INSERT INTO app_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        [key, value],
      );
    },
  };
  await store.init();
  return store;
}

export async function createStoreFromEnv(env = process.env, { fetchImpl } = {}) {
  if (env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN) {
    const store = createTursoStore({
      url: env.TURSO_DATABASE_URL,
      authToken: env.TURSO_AUTH_TOKEN,
      ...(fetchImpl ? { fetchImpl } : {}),
    });
    await store.init();
    return store;
  }
  if (env.DATABASE_URL) return createPostgresStore(env.DATABASE_URL);
  const sqlitePath = env.SQLITE_FILE || env.DATA_FILE || 'data/fityear.sqlite';
  if (sqlitePath.endsWith('.json')) return createFileStore(sqlitePath);
  return createSqliteStore(sqlitePath);
}
