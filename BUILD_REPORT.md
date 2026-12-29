# FitYear build report, 13 Dec 2026

> Later alignment (this branch): US$19 is the active price, the US$9
> founding offer is off by default, webhooks stay at `/api/stripe/webhook`,
> paid orders can persist in Turso, and a confirmed payment emails an
> HMAC-signed download link through Resend. See `docs/STRIPE_LAYER.md`.
> Refund-policy wording is still open.

Local build only, in `~/workspace/fityear-build/`. Nothing pushed, deployed,
or charged. Stripe connector sign-in was expired and no Stripe call was made.
No secret values anywhere; test fixtures are obviously fake. The live public
prototype was not touched.

Gwen said "Let's build it" after templated-now versus session-library-first.
Interpreted conservatively: real session library, not a templated paywall.

## What is built

**Session library and core (`src/core/`)**
- Deterministic 52 weeks, 13 blocks of 4, deload every 4th week, life weeks
  for busy/milestone calendar months (max 2 x 10 min), test weeks every 8
  when motivation was picked, named failure-to-workaround rules.
- Real sessions by all 8 modalities, equipment (bodyweight / dumbbells /
  gym, strength truly differs), level (zero / base / experienced), length
  (20 / 40 / 60 with different structure and exact time budgets), block-week
  progression, deload, life week, A/B/C day roles so 5-day weeks are not
  five hard days. Counted by enumeration: 7,762 distinct session signatures,
  471 distinct main-item names, 150 hand-written strength entries each with
  cues and its own low-impact swap. See `docs/SESSION_LIBRARY.md`.
- Safety: adults only; 7 red flags require attested clinician clearance or
  checkout is refused; pain limitations force low-impact versions; RPE caps,
  no 1RM or maximal loads, no diagnosis, no weight-loss or result promises,
  zero-level running is walk-run and HIIT is gentle with full recovery,
  stop rules in every session.
- Preview contains week 1 sessions only. ICS: CRLF, escaped, folded,
  floating local time, full session and disclaimer per event.

**Reusable Stripe layer (`src/server/`)**
- Node 24, zero dependencies. Server-side Checkout Session, `mode=payment`
  only, no subscriptions. Answers stored server-side; Stripe receives the
  order id alone. Founding cap enforced server-side (paid + unexpired
  reservations under 100, 35-minute reservation, expiry/refund frees a slot).
- Signature-verified webhook (raw body, HMAC, 5-minute tolerance,
  timing-safe), idempotent by event id, amount/currency checked, full refund
  revokes, payment failure recorded with retry still possible.
- Access token returned once, SHA-256 hash only at rest, inactive until the
  verified webhook. Rate limits, body caps, security headers, no CORS.
- JSON file store, atomic writes, single instance only, interface documented
  for a later managed-DB swap. Env var names only in `.env.example`.

**Frontend (`public/`)**
- Prototype interview and design language, plus start date and safety
  screening. Free preview: summary, ribbon, rhythm, counts, rules, week 1 in
  full, remaining 51 weeks clearly paid. Screening refusal hides checkout.
- Paid plan: 52 weeks by month, expandable sessions, swaps, stop rules,
  `.ics` download, print/save-PDF stylesheet, private re-download link with
  the token in the URL fragment only. No session library or generation logic
  in client code; API strings inserted as text, never HTML.

## Tested

`npm test`: **40/40 pass** (26 core, 13 server, 1 integration).
Covers 52 weeks/deloads/life weeks, equipment/level/length, time budgets,
screening gates, determinism, preview non-leakage, ICS validity basics,
webhook valid/invalid/stale signatures, duplicate events, founding cap
100th/101st and slot freeing, token inactive/active/revoked, answers never
sent to Stripe, rate limits, and one real-core end-to-end run: preview,
refused red flag, checkout against a fake Stripe, signed webhook, 52-week
plan and ICS. Frontend JS passes `node --check` and a mock-DOM logic test.

Not tested: real Stripe (test-mode purchase is the proof), screenshot or
paper-print appearance (no headless browser installed, nothing installed),
screen reader, real buyers. Session content is **not reviewed by a qualified
coach or clinician**; that is the highest-value pre-scale spend.

## Hosting: recommendation and blocker

Nothing is verifiably ready to deploy to today. GitHub Pages cannot hold
webhook secrets and the fityear repo is public. Smallest real route is one
small Linode instance, reusing the existing Nanode 1GB only if a Gwen sign-in
confirms it still exists, is healthy, is not carrying Flothink work that must
not be disturbed, and she approves reuse; otherwise one equivalent Linode
with her explicit spend approval. Last Nanode evidence is the 1 Dec 2026
invoice; state, credits, accrued charges and access are unchecked.
Serverless routes would force a managed DB and transactional counter.
Full evidence in `docs/HOSTING.md`. Name risk: FitYear is a working name,
fityear.com appears registered (unverified crawl) and fityear.in is an
operating fitness program; a subdomain of an owned domain avoids a purchase
at launch, after checking the actual DNS zone.

## Exact remaining steps to take money

Gwen:
1. Reconnect Stripe (link from parent chat). Approve test-mode setup.
2. Sign in to Linode; confirm Nanode state/credits/charges; decide reuse,
   one new small Linode, or neither. No spend without this.
3. Decide name/hostname, and what happens to the public prototype page.
4. Approve draft copy, especially the refund decision: `docs/DRAFT_COPY.md`
   suggests 30-day no-questions, the frontend draft currently says 14 days
   for materially-different and no routine change-of-mind. One policy must
   win before launch. Also clearance self-attestation, data retention
   (screening answers are currently stored with the order), support contact.
5. Decide whether a qualified coach/clinician reviews the library first.

Muse, only after those approvals:
6. Stripe test mode: product, two one-time USD prices (US$19 / US$9), webhook
   endpoint and events per `docs/STRIPE_LAYER.md`; secret values go
   dashboard-to-server, never through chat.
7. Deploy privately to the single instance (systemd, HTTPS proxy, firewall,
   store backups and a tested restore, visible build stamp), never via the
   public repo.
8. End-to-end test-mode purchase, refund, founding counter, ICS import,
   print check, served-page verification. Only then live keys and launch.

## Honest limits

- Single instance only; a second copy would break the founding cap.
- Very late webhook honoured: worst case 101 founding buyers, never a paid
  buyer without a plan.
- No accounts, email delivery, or token recovery tooling. Lost private link
  plus lost browser means support has no built recovery path yet.
- Screening is self-attested and is not a medical assessment. Text cues are
  not technique instruction. Swimming/cycling assume pool/bike access.
- No demand evidence. This build proves the reusable till, not that buyers
  will come.
