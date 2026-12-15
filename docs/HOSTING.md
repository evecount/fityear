# FitYear hosting — evidence and smallest real route

Checked 13 Dec 2026, read-only, from Muse memory and workspace audit files, plus two public web searches noted below. No deploy, account change, GitHub write, Stripe call, or secret file was touched. No `.env` contents were read; this file contains no secret values.

## Bottom line

**Nothing in the evidence is verifiably ready to deploy FitYear to today without a Gwen sign-in check.**

The smallest real route, if that check passes, is the **existing Akamai/Linode Nanode 1GB as a single instance**: Node 24 zero-dependency service under systemd, a reverse proxy for HTTPS, secrets in a server-only environment file (names only here), and the JSON order/founding-counter store on local disk outside the web root, written atomically by the one process. That preserves the current design with no store rewrite.

It is conditional, not confirmed available: the Nanode was activated for Flothink, its current state/access/occupancy and the account's credit and billing state have not been checked since 1 Dec 2026, and who spun it up was never answered in memory. If it is gone, busy, inaccessible, or not approved for reuse, the fallback with the least new surface is **one small VPS in the same Linode account, with Gwen's explicit spend approval** — not a new hosting vendor and not a serverless rewrite.

## Evidence table

| Route | What is known | Date | Verified how | Blocker / status |
|---|---|---|---|---|
| Akamai Cloud / Linode account | Gwen has an Akamai Cloud (Linode) account. A check-only pass found no Akamai Inference / AI menu; Inference was a closed beta. Free starter items were created: two unassigned cloud firewalls, a Singapore VPC, and blank DNS zones inside Akamai for two other domains. No API token was created by Muse; memory says Gwen was to create any automation token herself. | 26 Nov 2026 | Memory of Cloud Manager check (`memory/2026-11-26.md`, `memory/2026-12-01.md`) | Account existence verified then; current sign-in, token, and SSH access unknown. Inference beta is irrelevant to FitYear and was not enrolled. |
| Linode Nanode 1GB | A Nanode 1GB was activated for Flothink. November invoice dated 1 Dec: $5.00 + $0.45 tax, fully covered by promotion credits, $0.00 total; VPC $0.00. Who spun it up (Gwen or Antigravity) was asked and remains unanswered. A pre-existing $4.53 in accrued charges was already on the billing page on 26 Nov, before that work, and was still to be reviewed by Gwen. | 26 Nov–1 Dec 2026 | Memory citing the Linode billing invoice and Cloud Manager (`memory/2026-12-01.md`) | **Stale for availability.** No evidence since 1 Dec that it is still running, what OS/region/workload it has, whether anyone has SSH access, how much promotion credit remains, whether the $4.53 was settled, or whether a valid payment method is on file. Needs Gwen sign-in. Reuse also needs her decision, since it was activated for Flothink. |
| GitHub Pages — current FitYear | Public repo `evecount/fityear`, Pages enabled and fetched live with HTTP 200. The 13 Dec audit says it is a single client-side page with no server/auth/DB, and all 52 weeks render before the paywall card. | 10 Dec 2026 live; 13 Dec 2026 audit | Memory (`memory/2026-12-10.md`); `~/workspace/repo-audit/audit-notes-B-consumer.md` | Cannot hold webhook or Stripe secrets, cannot run the API, and the public repo cannot receive the new paid core. Existing public templated logic is already exposed; what to do with that page is a separate Gwen decision. |
| GitHub Pages generally | Proven pattern for static sites, e.g. BPMsparring live 12 Dec via GitHub Actions publishing only its MVP folder, Spaceship DNS, HTTPS enforced. | 12 Dec 2026 | Memory (`memory/2026-12-12.md`) | Static only. Useful evidence that DNS-to-Pages works; not a FitYear paid-service host. |
| Lectures in Place pattern | Live payment flow recorded as a **static site with no backend**, using Stripe Payment Links that redirect to a static confirmation page; links verified 22 Nov. Separately, the 13 Dec repo audit found code in `lecturesinplace` for embedded checkout, a payments webhook, and Supabase/Drizzle intakes, plus tracked `.env` filenames whose contents were not read. | 22 Nov 2026 live flow; 13 Dec 2026 code audit | Memory (`memory/2026-11-22.md`, `memory/2026-11-23.md`); `~/workspace/repo-audit/audit-notes-D-disposition.md`, `stripe-readiness-ranking-2026-12-13.md` | **No evidence the webhook code runs anywhere.** Code asset ≠ deployed service, and the recorded live flow needs no backend. Do not reuse its patterns or environment without a Gwen-approved secret scan/rotation check first. It gives FitYear no host. |
| Firebase / App Hosting / Cloud Run | Many Firebase Studio (IDX) projects existed and were rescued to GitHub; Flothink's original build used Firebase/Firestore/Auth/App Hosting configuration and Genkit. That rescued build was explicitly **not deployed anywhere** on 4 Dec. Deprecated, model-linked API keys were estimated to have broken many older builds. Firebase Studio new-workspace creation was disabled 22 Jun 2026 and it sunsets 22 Mar 2027. | 4–10 Dec 2026 | Memory (`MEMORY.md`, `memory/2026-12-04.md`, `memory/2026-12-05.md`, `memory/2026-12-10.md`) | Configuration in a rescued repo is not proof of a live project, Blaze billing, or a working deploy. Billing/Blaze state for any suitable project is **unknown**. Official Firebase docs say App Hosting requires the pay-as-you-go Blaze plan (https://firebase.google.com/docs/app-hosting/costs), so this route may need Gwen sign-in and a billing account/card. Cloud Run would also force a durable-store change (below). |
| Supabase | Gwen created and owns a new Flothink Supabase project on 26 Nov; schema, RLS, three Edge Functions, and auth redirects were verified then. Supabase warned on 8 Dec that it would pause for inactivity; curated memory records it paused 9 Dec after 7 days' inactivity. | 26 Nov, 8–9 Dec 2026 | Memory (`memory/2026-12-01.md` migration note, `memory/2026-12-09.md`, `MEMORY.md`) | Project is Flothink's, recorded paused, and free-tier inactivity pausing is a poor fit for a payment webhook that must always answer. Current console state unchecked. Using it means Gwen sign-in, unpausing or a new project, Deno Edge Functions rather than the Node service as-is, and Postgres instead of the JSON file. |
| Vercel / Netlify / Cloudflare | Memory searches found no account or deploy evidence for any of the three. Cloudflare appears only as a startups-grant figure and as other sites' Turnstile checks. | Searched 13 Dec 2026 | `muse.memory_search` for account/deploy terms | **Unknown, not proven absent.** Treat each as a probable new account plus a serverless store rewrite unless Gwen says otherwise. |
| Spaceship domains | Eight domains verified in Spaceship Domain Manager, all auto-renew on and privacy private, expiring Nov–Dec 2027; none is a FitYear domain. Spaceship DNS was successfully set for other sites in late Nov / 12 Dec, in Gwen's signed-in browser. | 10 Dec 2026 inventory; 30 Nov and 12 Dec DNS work | `~/workspace/domains/domain-inventory.md`; memory | Registrar/DNS only in the evidence; no Spaceship web hosting product is recorded. DNS changes need Gwen's signed-in session. |
| `evecount.com` | In the GoDaddy section of the 10 Dec inventory, expiring 19 Jul 2027. The plan recorded then was to transfer GoDaddy domains to Spaceship near expiry. | 10 Dec 2026 | `~/workspace/domains/domain-inventory.md` | Registrar recorded; **DNS host and any web hosting for evecount.com are unknown** in the evidence checked. A subdomain is plausible only after checking where the zone actually lives and what records (especially mail) must not be disturbed. |

## Recommendation

### Preferred: one small VPS, single instance, no design change

1. **Reuse the Nanode only if** Gwen's sign-in confirms it still exists, is healthy, has capacity, is not carrying Flothink work that must not be disturbed, and she approves sharing/repurposing it. Otherwise provision one equivalent small Linode with her explicit spend approval. Either way: one instance, one Node process.
2. Run Node 24 as a dedicated unprivileged user under systemd with restart-on-failure. Put Caddy or nginx in front for HTTPS and request-size/rate limits; the application itself stays zero-dependency.
3. Secrets live only in a server-side environment file with owner-only permissions, never in Git. Names only in docs and chat; values move dashboard-to-server.
4. JSON store on local disk outside any web root: single-process writes, write-to-temp-then-atomic-rename, and the founding counter incremented only inside that process. This design is correct **only** while there is exactly one instance and one writer — say so in the runbook so nobody later adds a second copy behind a load balancer.
5. Backups are part of the route, not an extra: scheduled copy of the JSON store off the box, and a tested restore. A single VPS with no backup is how paid orders get lost.
6. Firewall to SSH/HTTP/HTTPS only, key-only SSH, automatic security updates, and a visible build stamp on the served page so "deployed" can be checked against what is actually served.

### What a serverless route would force

Firebase App Hosting/Cloud Run, Supabase Edge Functions, Vercel, Netlify, or Cloudflare Workers all have ephemeral or read-only local disk and can run multiple concurrent instances. The JSON file store and in-process counter would have to be replaced with a managed database (Firestore, Postgres, or equivalent), a transactional/atomic founding-counter increment, idempotency keyed on the Stripe event/order in that database, and platform secret storage. Supabase would additionally mean Deno rather than Node 24 as-is; Firebase App Hosting means Blaze billing. None of that is hard, but all of it is more work than the VPS, for a service whose whole point is being small.

## Exact remaining steps, and who does them

**Gwen only (sign-ins, money, decisions):**

1. Sign in to Akamai/Linode and confirm: does the Nanode still exist and run, what is on it, what region/OS, how much promotion credit remains, what happened to the pre-existing $4.53 accrued charges, and is a valid payment method on file?
2. Decide: reuse that Nanode for FitYear, keep it for Flothink and approve one new small Linode, or neither. No spend without this.
3. Provide access the safe way: create/approve an SSH key or API token herself (memory already records that any automation token is hers to create, since the value shows once). No passwords or token values through chat.
4. Decide the hostname (below) and be signed in for the DNS change, wherever the zone turns out to live.
5. In Stripe, when the build is ready and separately approved: create the product/price and webhook endpoint, and place the secret values directly on the server. Not done or requested in this research.

**Muse, only after the above and explicit deploy approval:**

6. Inspect the box read-only first (OS, disk, memory, listening services, existing workloads) and report before changing anything.
7. Set up the service user, Node 24, systemd unit, reverse proxy/HTTPS, firewall, store directory and permissions, backup job, and log rotation.
8. Deploy the private build (never via the public `evecount/fityear` repo), verify the served page and build stamp, test the webhook end to end in Stripe test mode, test a store restore, and only then call it live.

**Blocker right now:** step 1. Everything else is speculation until the Linode account is looked at.

## Domain / name check

FitYear is a working name (memory, 10 Dec 2026), and no FitYear domain appears in the 10 Dec domain inventory.

A read-only public web search on 13 Dec 2026 found:

- `fityear.com` **appears registered**: an RDAP lookup result said the domain is registered, with a 2027 expiry, but the crawl/fetch behind it was months old, so current availability is **unverified** — only a registrar check at purchase time would settle it. Do not plan on getting it.
- The name is already in use in fitness: `fityear.in` is an operating one-year fitness and nutrition program, and there is an older Devpost hackathon project called FitYear. That is a collision/confusion risk worth a deliberate naming decision, not a legal opinion.

Smallest route that avoids a purchase and a name fight at launch: a subdomain of a domain Gwen already owns, e.g. under `evecount.com`, **after** confirming where that zone's DNS actually lives and that mail and other records stay untouched. A standalone domain can be added later once the name is settled; nothing was bought or checked at a registrar here.

## Cost notes (sourced only)

- Nanode 1GB: $5.00 + $0.45 tax on the November invoice dated 1 Dec 2026, fully covered by promotion credits that month; VPC $0.00. Remaining credit balance and future net cost unknown.
- Pre-existing accrued Linode charges of $4.53 were on the billing page on 26 Nov 2026, before the starter-resource work; settlement unknown.
- Firebase App Hosting requires the pay-as-you-go Blaze plan per official docs (https://firebase.google.com/docs/app-hosting/costs); no FitYear cost estimate is made here because no suitable project's billing state is known.
- No other prices are quoted: Vercel/Netlify/Cloudflare/Supabase paid tiers and domain prices were not sourced in this check.

## Confidence

High that GitHub Pages and the Lectures in Place live flow provide no secret-holding backend, and that no Vercel/Netlify/Cloudflare account is evidenced in memory. Medium on Firebase and Supabase, where projects certainly existed but billing/current state is unchecked. Low on the one thing that matters most — whether the Nanode is usable today — because the last evidence is a 1 Dec invoice. One Gwen sign-in resolves it.
