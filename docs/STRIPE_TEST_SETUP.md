# FitYear Stripe test setup

Status on 13 Dec 2026: **blocked before any Stripe write; no FitYear
product or price was created, and nothing was charged, deployed, or pushed.**

## Account check

The Stripe connector was connected, but
`list_available_accounts_or_orgs` returned exactly one context:

- `EVE COUNT PTE LTD - Pass-Exams.com`, **live mode**

That is the Pass-Exams account previously identified as the wrong account
for this work. The correct Eve Count account, public name
`Lectures in Place by Eve Count`, was not returned, and no test-mode
context was returned either.

Because the correct account was absent, existing FitYear test products and
prices could not be checked in the right place, and no product or price
creation was attempted in the Pass-Exams account or anywhere else. Account
IDs and secret values are deliberately not recorded here.

## Needed next

Gwen needs to reconnect or re-authorize the Stripe connector to the correct
Eve Count account (`Lectures in Place by Eve Count`), so that account and a
test-mode context are returned. Only then:

1. Re-list account contexts and confirm the correct name and test mode.
2. Check that test account for existing FitYear products/prices to avoid
   duplicates.
3. If absent, create in test mode only:
   - one FitYear product, noting FitYear is a working name; honest
     description: a personalised 52-week workout calendar, general
     planning, not coaching or medical advice;
   - one active one-time price: USD 19.00 (1900 cents).
   The earlier US$9 founding price stays unused unless Gwen turns that
   offer back on. No subscription, trial, live product/price/link, or
   charge. Live IDs recorded later: product `prod_VtiwuOLRVGwDC5`, price
   `price_1UrvUBJX7P4FcFtYqFdQTrpK`.
4. Read the product and both prices back and record only their non-secret
   IDs, account name, and mode here.
5. The reviewed connector write operations include `PostProducts` and
   `PostPrices`; their live schemas must still be followed exactly at the
   time of the writes, and a failed or timed-out write must not be retried
   without checking Stripe state first.

## Remaining blockers after test product/prices

- Hosting is not decided: one small single instance is required; reuse of
  any existing Linode/Nanode or new spend needs Gwen's sign-in check and
  explicit approval. See `HOSTING.md`.
- No webhook endpoint can be created yet because there is no public origin.
  Once hosting exists, subscribe test mode to
  `checkout.session.completed`,
  `checkout.session.async_payment_succeeded`,
  `checkout.session.expired`, `charge.refunded`, and
  `payment_intent.payment_failed` at `/api/stripe/webhook`.
- Secret and webhook-signing values go dashboard-to-server only, never
  through chat, git, or the browser.
- Final name/hostname and the public prototype's fate are still Gwen's
  decisions; FitYear remains a working name.
- One refund policy must win before launch: the draft copy suggests
  30-day no-questions, while the frontend draft says 14 days for a
  materially different plan and no routine change-of-mind.
- Also still open before launch: clearance self-attestation wording, data
  retention for screening answers, support contact/recovery, and whether a
  qualified coach/clinician reviews the session library first.
