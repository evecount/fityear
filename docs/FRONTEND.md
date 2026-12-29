# FitYear frontend

Static, no build step, no external assets or CDN. The server just has to
serve `public/` and answer the API on the same origin.

| File | What it is |
| --- | --- |
| `public/index.html` | Five screens: hero, interview, free preview, order status, paid plan. Plus a legal dialog. |
| `public/styles.css` | Prototype design language: warm off-white `#faf5ef`, burnt orange `#e4572e`, bold type, big rounded cards, 430px column. Focus states, reduced motion, print stylesheet. |
| `public/app.js` | Interview, API calls, rendering, routing. Plain ES6-ish JavaScript, no modules, no dependencies. |

**Hard rule, held:** there is no session library and no plan generation in
client code. The prototype's `buildPlan`, its modality mapping, its rule
text and its week notes were deliberately not carried over. The client
collects answers and renders whatever the server sends. The only
training-shaped constants left are the interview options themselves and a
colour per known focus name for the phase ribbon (unknown names fall
through to a palette). The preview renderer draws **only the first**
sample week even if a server sent more.

Copy notes: no em dashes anywhere, honest positioning on the hero
(general fitness planning, not medical advice, not coaching, no
weight-loss or other result promises), price US$19 one-time, no
subscription. The US$9 founding offer is switched off and is not
advertised.

## Flow

1. **Hero.** Promise, three steps, an honest card, price, start button.
2. **Interview, 11 questions.** The prototype's 9, same wording and same
   values, then start date, then safety. One question per screen, progress
   bar, Back and Continue, 52px+ tap targets, `aria-pressed` on choices,
   real labels, fieldsets and legends on the safety step, heading focus on
   step change.
   - Start date: native date input, default next Monday (on a Monday that
     means a week away), `min` today, past dates block Continue.
   - Safety: 18 or older yes/no, red-flag checkboxes plus an explicit
     "None of these apply to me", clinician clearance yes/no shown only
     when a red flag is ticked, pain limitations yes/no.
   - Fixed a prototype bug: `milestoneMonth` 0 (January) was falsy and
     could never validate.
3. **Free preview** from `POST /api/preview`: summary, chips, phase ribbon
   with legend, weekly rhythm strip, counts, named rules, week 1 in full
   with expandable sessions, and the line "The remaining 51 weeks are in
   the paid plan. This free preview shows week 1 only." Then the paywall
   card and checkout button.
   - If screening says `clearance_required` or `not_eligible` (also
     `ineligible`, `refused`, `blocked`, `declined`), the message and
     reasons are shown and the whole preview body, checkout included, is
     hidden. Edit answers and Start over remain.
4. **Checkout.** `POST /api/checkout`, stores `{orderId, accessToken}` in
   `localStorage` under `fityear_order` (answers under `fityear_answers`,
   so a cancelled checkout can rebuild the preview), then redirects to
   `checkoutUrl`. 422 re-screens: the server's refusal replaces the
   preview. 503 with no message reads "Payments are not configured yet,
   so checkout is not open. Nothing has been charged." Server `message`
   or `error` text is preferred whenever it exists.
5. **Return.** Recognised on load: `?orderId=`, `#/success`,
   `?checkout=success` (and `status`/`result` variants) poll
   `GET /api/order-status?orderId=` with the Bearer token every 2 seconds,
   15 attempts, then a "still confirming, do not pay a second time" screen
   with a Check again button. `#/cancel` or `?checkout=cancel` rebuilds
   the preview from the stored answers with a "nothing was charged" note.
   `#token=...` alone loads the plan directly.
6. **Paid plan.** All weeks grouped by month in plan order (a new group
   whenever the month changes, so a year ending in its starting month is
   not merged), expandable sessions with warmup, main work, prescriptions,
   cues, low impact swaps, cooldown and stop rules, rhythm, rules, and a
   full disclaimer card. Buttons: Download calendar (.ics) as a blob with
   the Bearer header, Print / save PDF, Copy re-download link. An emailed
   `?orderId=&sig=` link loads the same plan through `/api/download/plan`.
   - Print: `@media print` shows only the plan, opens every session first
     (and closes them again after), page break before each month and
     before the disclaimer, no nav, buttons or footer.
   - Re-download link: `origin + pathname + #token=...`. The token is in
     the fragment, which browsers do not send to servers. The page warns
     twice that anyone with the link can open the plan. A fragment token
     is kept in memory only and is **not** copied into `localStorage`.
7. **Legal.** Disclaimer, Terms and Refunds in a footer dialog. See the
   approval note below.

Escaping: every API string is inserted with `textContent` or as an SVG
text node. `innerHTML` is not used at all. A mock week carrying
`<script>alert(1)</script>` renders as that literal text (tested).

## Screening IDs (coordinator: please reconcile with core)

Sent in `screening.redFlags`, snake_case, in this order on screen:

| ID | Label shown |
| --- | --- |
| `chest_pain_or_pressure` | Chest pain or pressure when I exert myself |
| `fainting_or_dizziness` | Fainting, or dizziness that makes me lose my balance |
| `diagnosed_heart_condition` | A diagnosed heart condition |
| `doctor_told_not_to_exercise` | A doctor has told me not to exercise, or to only exercise under supervision |
| `pregnancy_or_postpartum_complications` | Pregnancy, or postpartum complications |
| `recent_surgery` | Recent surgery that I am still recovering from |
| `uncontrolled_blood_pressure` | Blood pressure that is not under control |

"None of these apply to me" is client-side only and is never sent; it just
forces an explicit answer instead of an untouched form.

## Answers shape, exactly as sent

```json
{
  "pattern": "desk",
  "days": 3,
  "length": 40,
  "equipment": "home",
  "styles": ["strength", "yoga"],
  "milestones": ["wedding"],
  "milestoneMonth": 0,
  "busy": [6, 11],
  "failures": ["boredom"],
  "level": "base",
  "startDate": "2026-12-14",
  "screening": {
    "adult": true,
    "redFlags": [],
    "clinicianClearance": null,
    "painLimitations": true
  }
}
```

Prototype values, unchanged:

- `pattern`: `early` | `desk` | `shifts` | `irregular`
- `days`: `2` | `3` | `4` | `5` (number)
- `length`: `20` | `40` | `60` (number, minutes)
- `equipment`: `none` | `home` | `gym`
- `styles`: any of `strength`, `running`, `walking`, `yoga`, `hiit`,
  `cycling`, `swimming`, `dance` (at least 1)
- `milestones`: any of `job`, `wedding`, `baby`, `move`, `exams`, `trip`,
  or exactly `["none"]`
- `milestoneMonth`: `0` to `11` (0 is January), or `null` when milestones
  is `["none"]`
- `busy`: month indices `0` to `11`, sorted, possibly empty
- `failures`: any of `allornothing`, `boredom`, `notime`, `injury`,
  `motivation`, `lifebusy`, `gymshy` (at least 1)
- `level`: `zero` | `base` | `experienced`
- `startDate`: `YYYY-MM-DD`, local calendar date, today or later
- `screening.adult`: boolean. Under 18 is sent as `false` rather than
  blocked client-side, so the server owns the refusal and its wording.
- `screening.clinicianClearance`: boolean when red flags were picked,
  **`null` when the question was never asked**. If core wants a strict
  boolean, this is the one line to change (`payload()` in `app.js`).
- `screening.painLimitations`: boolean

## API contract coded to, and assumptions

Primary contract, as briefed:

- `POST /api/preview` `{answers}` returns `{screening:{status,reasons,message},
  summary, modalities, rhythmDays, rules:[{name,text}],
  phases:[{month,focus} x12], sampleWeeks:[week1],
  counts:{weeks,lifeWeeks,deloadWeeks,testWeeks}}`
- `POST /api/checkout` `{answers}` returns
  `{orderId,tier,amountUsd,checkoutUrl,accessToken}`, or 422 screening refusal
- `GET /api/order-status?orderId=` with `Authorization: Bearer <token>`
  returns `{status,tier}`
- `GET /api/plan` Bearer returns `{weeks:[{n,month,startDate,focus,deload,
  life,test,note,sessions:[{day,date,title,modality,minutes,intensity,
  warmup,main:[{name,prescription,cues,lowImpactSwap}],cooldown,
  stopRules}]}], rules, rhythmDays, modalities, startDate}`
- `GET /api/plan.ics` Bearer, fetched as a blob

Assumptions and defensive handling, so a slightly different server still
renders instead of blanking:

1. **Envelopes.** A bare object is expected; `{preview:...}`, `{plan:...}`
   and `{data:...}` are unwrapped if present.
2. **Months.** `0` to `11` expected (prototype). `"2027-01"`, a name
   string, and a stray `12` (read as December) also render. Note the
   ambiguity: a 1 to 12 sender would be off by one for 1 to 11, so core
   should send 0 to 11 or `"YYYY-MM"`. `"YYYY-MM"` is the nicest for the
   paid plan, since group headings then carry the year. If `month` is
   missing, the group is derived from the week's `startDate`.
3. **Days.** `rhythmDays` and session `day` are `0` = Monday to `6` =
   Sunday (prototype). Day names (`"Mon"`, `"Monday"`) also work.
4. **Dates.** `YYYY-MM-DD`, parsed as a local date so no timezone shifts
   the day. A full ISO timestamp also parses, by its date part.
5. **Text or list.** `warmup`, `cooldown`, `stopRules` and `cues` may be a
   string or an array of strings. `summary` may be a string or an object
   with `text`. `modalities` may be strings or `{name}` objects.
   `reasons` may be sentences, red-flag IDs (mapped back to their labels),
   or objects with `message`/`label`.
6. **Aliases accepted** where a rename would otherwise lose a whole card:
   `phases|ribbon|months`, `sampleWeeks|sample|week1`,
   `rhythmDays|trainingDays|rhythm.days`, `rules[].name|title`,
   `rules[].text|description`, `weeks[].n|week|weekNumber`,
   `main|exercises`, `lowImpactSwap|swap`, `checkoutUrl|url`,
   `accessToken|token`, `orderId|order_id`, and count aliases. The briefed
   names are always tried first.
7. **Order status.** Paid: `paid`, `complete`, `completed`, `fulfilled`,
   `ready`, `succeeded`, `success`, `active`. Dead: `failed`, `cancelled`,
   `canceled`, `expired`, `refunded`, `void`. Anything else is "still
   confirming" and polling continues. A 4xx stops polling and shows the
   server's message; network errors and 5xx keep polling.
8. **Errors.** `{message}` or `{error}` (string, or an object with
   `message`) is shown as written, so server copy wins. Fallbacks exist
   for 402, 403, 404, 422, 429, 503 and network failure. Requests time
   out at 20 seconds.
9. **422 on preview** is treated as a screening answer, not a crash: if
   the body carries `screening`, the refusal screen renders.
10. **`.ics` filename** comes from `Content-Disposition` when present
    (sanitised), else `fityear-plan.ics`.
11. **`tier` and `amountUsd`** are received but not displayed. The price a
    buyer trusts should be the one on the payment page, and showing a
    second number here only creates a way for the two to disagree. Easy to
    surface if Gwen wants it.
12. **Same origin, root paths.** Calls are absolute (`/api/...`) and assets
    are relative (`styles.css`, `app.js`), so `public/` can sit at the root
    of whatever serves it. Success and cancel URLs should point back at
    the page itself, for example `/?orderId=...` and `/?checkout=cancel`,
    or `#/success` and `#/cancel`.
13. **Token storage.** The checkout token is in `localStorage`, so the
    return trip works even if the payment page drops query parameters.
    That also means it persists on that browser. If core prefers short
    lived tokens, the fragment link is the durable path either way.

## Legal copy: draft, needs Gwen's approval

The Disclaimer, Terms and Refunds text in `app.js` (`LEGAL`) is a draft
written for this build. It is shown clean, with no "draft" marker on the
page, so **it needs Gwen's approval before anything goes live**, and ideally
a lawyer's eye. No entity details beyond "Eve Count" are claimed: no
registration number, no address, no invented contact email (it says "using
the details on your payment receipt").

Policy choices buried in that draft, for Gwen to confirm or change:

- Full refund if the plan is not delivered, is empty or broken, or the
  buyer is charged twice.
- Refund within **14 days** if the plan is materially different from the
  free preview. The 14 days is invented for the draft.
- No routine refund for a plan delivered as previewed because the buyer
  changed their mind, with a "write to us anyway" door left open, and a
  line preserving consumer law rights.
- Personal use only, no resale or link sharing, and a warning that a lost
  link plus a lost browser may mean the plan cannot be recovered.
- Screening refusal framed as "not a medical judgement about you".

## Verification done

- `node --check public/app.js` passes.
- A throwaway mock in `/tmp/fityear-mock-test.js` (DOM shim plus mock
  `fetch`, not shipped, nothing in `public/`) exercised the real `app.js`:
  all 11 steps render; January milestone validates; screening blocks until
  complete and reveals clinician clearance only with a red flag; payload
  keys, sorted `busy`, and `clinicianClearance: null` are exact; next
  Monday from Sunday 13 Dec 2026 is 2026-12-14; preview renders ribbon,
  legend, counts, rules and exactly 1 sample week when the server sent 3;
  `<script>` in a week note stays literal text; low impact swap and stop
  rules render; `clearance_required` hides the preview body and checkout
  and maps the reason ID to its label; checkout 503 shows the plain
  not-configured message, and a 200 stores the order and redirects; the
  paid plan renders 52 weeks in month groups; order-status sends the Bearer
  header and a `paid` status loads `/api/plan`; `#token=`, `#/success` and
  `?checkout=cancel` parse correctly. All assertions passed.
- Every element ID the script looks up exists in `index.html` (checked by
  script, 52 IDs, none missing).
- No em dashes, no external URLs (the SVG namespace string aside, which is
  never fetched), no exercise names or generation logic in client code.

## Limits, stated plainly

- **Not screenshot-checked.** No headless browser is installed on this
  machine (no Chromium, Chrome, Firefox, Playwright or jsdom) and nothing
  was installed, per the brief. The DOM shim proves logic and rendering
  structure, not layout. Someone should look at it on a phone width, and
  print a plan to PDF once, before launch. Print CSS in particular is
  written carefully but unproven on paper.
- Not tested against the real API, which other agents are building in
  parallel. Field names follow the brief with the aliases above; the
  screening IDs and `clinicianClearance: null` are the two things most
  likely to need reconciling.
- No accounts, no email delivery, no analytics, no cookie banner (the page
  sets no cookies; `localStorage` holds the order token and the answers).
- Answers in `localStorage` include the safety answers, on the buyer's own
  device, so a cancelled checkout can restore the preview. Worth a privacy
  line in the final legal copy, and easy to drop if Gwen would rather not.
- The interview is not resumable mid-way; a refresh before the preview
  starts again.
- Accessibility is built in but not audited with a screen reader. The
  ribbon and rhythm are SVGs with labels and per-month titles; a text table
  alternative would be the next step if Gwen wants it.
- `dialog` and `details` are native elements, so very old browsers get a
  degraded legal dialog (an `open` attribute fallback is included).
