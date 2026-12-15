// Order / entitlement store.
//
// Interface (all methods synchronous in these implementations; a
// Firestore/KV replacement must preserve the same atomicity guarantees,
// in particular createOrderWithReservation and the webhook
// check-event -> mutate -> record-event sequence, e.g. with a transaction):
//
//   createOrderWithReservation(fields, { foundingCap, nowMs, reservationTtlMs,
//                                        foundingAmountUsd, standardAmountUsd })
//       -> order   Atomically decides the tier: founding while
//                  (paid founding orders + unexpired founding reservations)
//                  < foundingCap, otherwise standard. No await may occur
//                  between the count and the insert.
//   getOrder(orderId)                 -> order | null
//   getOrderByTokenHash(hash)         -> order | null
//   getOrderByPaymentIntent(id)       -> order | null
//   updateOrder(orderId, patch)       -> order | null
//   hasProcessedEvent(eventId)        -> boolean
//   recordProcessedEvent(eventId)     -> void
//
// An order is a plain JSON object:
//   { id, answers, tier, amountUsd, status, accessTokenHash, createdAt,
//     reservationExpiresAt, checkoutSessionId, paymentIntentId, paidAt,
//     refundedAt, lastPaymentFailure }
// status: 'pending' | 'paid' | 'expired' | 'refunded' | 'checkout_failed'
// The raw access token is NEVER stored, only its SHA-256 hash.
//
// Answers are stored server-side here and are never sent to Stripe.

import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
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

class BaseStore {
  constructor() {
    this.orders = new Map();
    this.processedEvents = new Set();
  }

  persist() {}

  createOrderWithReservation(fields, opts) {
    // Synchronous count + insert: atomic within this process.
    const founding = foundingSlotsUsed(this.orders, opts.nowMs) < opts.foundingCap;
    const order = {
      id: fields.id,
      answers: structuredClone(fields.answers),
      tier: founding ? 'founding' : 'standard',
      amountUsd: founding ? opts.foundingAmountUsd : opts.standardAmountUsd,
      status: 'pending',
      accessTokenHash: fields.accessTokenHash,
      createdAt: opts.nowMs,
      reservationExpiresAt: opts.nowMs + opts.reservationTtlMs,
      checkoutSessionId: null,
      paymentIntentId: null,
      paidAt: null,
      refundedAt: null,
      lastPaymentFailure: null,
    };
    if (this.orders.has(order.id)) throw new Error(`duplicate order id ${order.id}`);
    this.orders.set(order.id, order);
    this.persist();
    return structuredClone(order);
  }

  getOrder(orderId) {
    const o = this.orders.get(orderId);
    return o ? structuredClone(o) : null;
  }

  getOrderByTokenHash(hash) {
    for (const o of this.orders.values()) {
      if (o.accessTokenHash === hash) return structuredClone(o);
    }
    return null;
  }

  getOrderByPaymentIntent(paymentIntentId) {
    if (!paymentIntentId) return null;
    for (const o of this.orders.values()) {
      if (o.paymentIntentId === paymentIntentId) return structuredClone(o);
    }
    return null;
  }

  updateOrder(orderId, patch) {
    const o = this.orders.get(orderId);
    if (!o) return null;
    Object.assign(o, patch);
    this.persist();
    return structuredClone(o);
  }

  hasProcessedEvent(eventId) {
    return this.processedEvents.has(eventId);
  }

  recordProcessedEvent(eventId) {
    this.processedEvents.add(eventId);
    this.persist();
  }
}

export function createMemoryStore() {
  return new BaseStore();
}

// JSON file store. SINGLE INSTANCE ONLY: one process, one file, no locking
// across machines. Writes are atomic (temp file + rename) so a crash cannot
// leave a half-written file, but two running instances would clobber each
// other and could oversell the founding cap. Move to Firestore/KV (with a
// transaction around the reservation) before scaling past one instance.
export function createFileStore(filePath) {
  const store = new BaseStore();
  if (existsSync(filePath)) {
    const data = JSON.parse(readFileSync(filePath, 'utf8'));
    for (const o of data.orders ?? []) store.orders.set(o.id, o);
    store.processedEvents = new Set(data.processedEvents ?? []);
  } else {
    mkdirSync(dirname(filePath), { recursive: true });
  }
  store.persist = () => {
    const tmp = `${filePath}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify({
      orders: [...store.orders.values()],
      processedEvents: [...store.processedEvents],
    }), { mode: 0o600 });
    renameSync(tmp, filePath);
  };
  return store;
}
