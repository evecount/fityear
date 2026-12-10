# FitYear (working name)

A demo by Eve Count. Local prototype only: nothing published, no repo, no payment wiring.

## What it is

A mobile-first, single-file web app (`index.html`, no build step, no external assets) that sells one thing: a personalised **yearly workout calendar** built from a short interview. The model is Gwen's single-use product shape: pay once, get the plan, no subscription.

Design direction: Timeleft-style. Warm off-white background, one strong accent (burnt orange), bold type, big rounded cards, bottom-anchored CTAs, a ~430px phone-width column that also reads fine on desktop.

## The flow

1. **Hero.** Name, one-line promise ("A year of workouts built around your actual life"), three-step how-it-works card, Start the interview.
2. **The interview.** 9 screens, one question each, progress dots, Back/Continue with large tap targets:
   - Work pattern (early bird / 9 to 5 desk / shifts / irregular)
   - Training days per week (2/3/4/5)
   - Session length (20/40/60 min)
   - Equipment (bodyweight / home dumbbells / full gym)
   - Styles enjoyed (multi-select: strength, running, walking and rucking, yoga/mobility, HIIT, cycling, swimming, dance)
   - Life milestones (multi-select chips; if any are picked, a month picker asks when the biggest one lands)
   - Busy months (12-month toggle grid)
   - Why past attempts failed (multi-select)
   - Current level (zero / some base / experienced)
3. **The plan.** Generated on the spot, deterministic, no server.

## How the generation rules work

- **Blocks.** The year is 13 blocks of 4 weeks. Block focus rotates through the modalities mapped from the styles the person said they enjoy (strength → Strength, running → Zone 2 Running, yoga → Mobility and Yoga, HIIT → Intervals, and so on). Week 4 of every block is a **deload** week: same rhythm, lighter effort. If only one style is picked, Mobility and Yoga is added as a second rotation so the year still changes; if somehow none, a three-modality fallback is used.
- **Life weeks.** Any week falling in a busy month, or in the milestone month, becomes a **life week**: minimum viable sessions (up to 2 × 10 minutes) instead of the full plan. Marked with a "Life week" flag.
- **Test weeks.** If "motivation dipped" was picked, every 8th week carries a milestone test note and a "Test week" flag. (By construction these land on deload weeks, which is deliberate: test while fresh.)
- **Failure → workaround rules.** Each picked failure becomes a named rule, shown on the result screen under "Your plan, your rules" and applied inside the week notes:
  - All-or-nothing → **The Never Zero rule**: a 10-minute floor session always counts.
  - Boredom → **The Fresh Block rule**: style changes every 4 weeks.
  - No time → **The Time Cap rule**: sessions never exceed the chosen length; micro option noted.
  - Injury/pain → **The Low Impact Swap rule**: swap flagged in every non-life week's note.
  - Motivation dipped → **The Proof Points rule**: milestone test every 8 weeks.
  - Life got busy → **The Life Week rule**: busy months become minimum viable weeks.
  - Gym intimidating → **The Home First rule**: plan built on the equipment they actually have.
- **Diagrams (inline SVG, generated from answers).**
  - *Year phase ribbon*: 12 month segments coloured by that month's block focus, with a legend.
  - *Weekly rhythm strip*: Mon–Sun strip with their training days lit up and session length shown; day patterns are fixed spreads per day-count (e.g. 3 days = Mon/Wed/Fri), and the caption adapts to work pattern (shift workers anchor to wake-up time, not clock time).
- **Result screen.** Summary sentence + answer chips, the two diagrams, the rules list, all 52 weeks grouped by month with flags, a paywall card, and Edit answers / Start over.

## What is placeholder

- The paywall card now shows the settled price (US$19 one-time; US$9 founding for the first 100 buyers, decided 10 Dec 2026), but it is copy only. No Stripe, no checkout, no unlock logic.
- No accounts, no saving, no persistence: answers live in page memory and vanish on refresh.
- Week notes are templated text, not per-session exercise prescriptions. The full product would need actual session content per modality and level.
- "Popular workout trends" currently means the trend-flavoured modality names (Zone 2, rucking, mobility resets, intervals). A live product would refresh this list yearly.

## Decisions for Gwen

1. **Name.** FitYear is a working name. Alternatives in the same register: YearFit, MyFitYear, OneYearStrong. Check name/domain availability before any launch.
2. **Price point — DECIDED 10 Dec 2026.** US$19 standard, US$9 founding price for the first 100 buyers. Single one-time payment via the Eve Count Stripe account. The paywall card in `index.html` already shows this.
3. **Accounts and saving.** Does the paid version need accounts so buyers can revisit or re-download their year, or is a one-shot generated file (PDF/calendar export) enough? A PDF or calendar-file export may fit the single-use model better than accounts.
4. **Delivery format.** On-screen plan (as here) vs a printable yearly calendar vs calendar-file import. The interview already collects everything a calendar export would need.
5. **Session content depth.** How real should the per-week sessions be at launch: templated notes (current), or full exercise lists per modality/equipment/level? This is the biggest build decision.
6. **Skin.** Built-in skin in this prototype. If a Lovable skin is preferred, this file's structure (screens, cards, one accent) is ready to be re-skinned without touching the logic.

## Verification

- JS passes `node --check`.
- Generation logic exercised headlessly: 52 weeks every time, deload on every 4th week, life weeks correctly cover busy and milestone months, test weeks at 8/16/24/…, all seven failure rules map, single-style and no-style fallbacks behave.
