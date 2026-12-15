# FitYear session library

How the core in `src/core/` turns interview answers into real sessions,
what it covers, and where it honestly stops.

## The honest limit, first

**This library has not been reviewed by a qualified coach, physiotherapist,
or clinician.** It was written as conservative, general fitness planning:
submaximal effort caps, plain exercises, slow progression, low-impact
swaps, and stop rules in every session. That is a design posture, not a
credential. Before selling at scale, the single highest-value spend is a
few hours of a qualified coach or physio reviewing the exercise pools in
`src/core/exercises.mjs` and the progression rules in
`src/core/sessions.mjs`. Nothing in the product copy should imply that
review has happened until it has.

Other limits, stated plainly:

- No individualisation beyond the interview. The plan does not know
  injuries, medications, sleep, actual loads lifted, pool length, terrain,
  climate, or how any given week really went. There is no feedback loop:
  week 40 does not adapt to week 39.
- Effort is prescribed by RPE and breathing, never by kilos, pace, watts,
  or heart rate. That is deliberate (the interview cannot know those), but
  it means experienced athletes get structure, not precision coaching.
- Swimming assumes the buyer can swim and has pool access; cycling assumes
  a bike exists. Sessions say so out loud in their equipment note, but the
  interview does not check.
- Technique cues are one or two sentences. They are reminders, not
  instruction. Barbell work appears only for the experienced level and is
  always submaximal with safeties, but a sentence cannot teach a deadlift.
- Cardio "steady" sessions are split into timed parts with check-in cues.
  They are genuinely one steady effort; the parts exist so the time budget
  is explicit and the buyer gets posture and breathing reminders.
- The screening is a conservative gate, not a medical assessment. It will
  refuse some people who could exercise safely, and it cannot catch
  anything the buyer does not tell it.

## Coverage, counted not claimed

Counted 13 Dec 2026 by enumerating every combination of single style (8) x
equipment (3) x level (3) x length (3) x days (4) x pain limitations (2),
with a busy month and test weeks on, then hashing each generated session's
title, minutes, intensity, and main items (name, prescription, minutes):

- **301,536 sessions enumerated, 7,762 distinct session signatures,
  471 distinct main-item names.**
- By modality (distinct signatures): Strength 1,782; Full Body Basics
  1,782 (same engine as strength, different titles and framing — counted
  separately, not double-claimed as separate content); Intervals 2,306;
  Dance Cardio 722; Mobility and Yoga 382; Zone 2 Running 230; Rucking and
  Walks 188; Cycling Base 185; Swimming 185.
- Hand-written data underneath: **150 strength exercise entries**
  (3 equipment sets x 10 movement patterns x 5 difficulty steps, each with
  cues and its own low-impact swap), **35 yoga/mobility blocks** in 5
  sequences, **7 dance blocks**, 12 HIIT exercise pairs (4 per equipment),
  and per-modality cardio templates, life-week minimums, benchmarks, warmups,
  cooldowns, stop rules, and equipment notes.

So the honest description is: a few hundred hand-written, cued building
blocks, programmed deterministically into thousands of distinct sessions.
It is not thousands of hand-written sessions, and copy should not say so.

| Dimension | Values | What actually changes |
|---|---|---|
| Modality | 8 styles + Full Body Basics fallback | Whole session engine: strength pools, cardio templates, HIIT circuits, yoga sequences, dance blocks |
| Equipment | none / home / gym | Strength and HIIT exercises truly differ (chair and doorframe vs dumbbells vs cables, machines, trap bar). Cardio notes equipment honestly instead of pretending dumbbells help a swim |
| Level | zero / base / experienced | Different exercises (difficulty window in each pool), sets, reps, RPE caps, interval work:rest. Zero running is walk-run; zero HIIT is gentle with full recovery |
| Length | 20 / 40 / 60 (+10 life) | Structure: 4/5/6 strength exercises, 1/2/3 HIIT blocks plus finisher, longer yoga sequences, interval sets of 8/20/32 min |
| Block week | 1-3 build, 4 deload | +1 rep or +30 sec work per interval cycle per week; deload cuts sets/work and RPE, same minutes |
| Training day | A / B / C / Easy / Support | Different patterns, exercises, and intensities; 5-day weeks put Easy/Support on consecutive days |
| Later blocks | modality occurrence | Exercises flip within the level window; intervals gain 30 sec work per cycle once; strength prompts the smallest step up |
| Pain limitations | on / off | On forces the low-impact version of every main item, including walking instead of running intervals |

## Design rules

1. **Time budgets add up exactly.** 20 = 3 + 14 + 3, 40 = 5 + 30 + 5,
   60 = 8 + 44 + 8, life 10 = 2 + 6 + 2. Main item minutes sum to the main
   budget and include setup and rests; prescriptions say so. A test checks
   this over 20,000+ generated sessions.
2. **Effort caps, no maxes.** RPE 5-6 (zero), 6-7 (base), 7-8 at most
   (experienced), 3-5 on easy and deload days. No 1RM, no testing to
   failure, no loads in kilos, reps always with some left in the tank.
3. **No promises, no punishment.** No weight-loss or outcome claims, no
   "earn your food" language. A test greps generated plans for these.
4. **Every main item has a low-impact swap**, written next to it, and pain
   limitations force the swap to become the exercise.
5. **Stop rules in every session**: chest pain, severe breathlessness,
   fainting or dizziness means stop and get help; sharp or rising pain ends
   the exercise; doing less always counts. Plus one modality-specific rule
   (lifeguards for swimming, safeties for barbells, stride changes for
   running, and so on).
6. **Progression is small and boring on purpose.** A rep a week, 30 seconds
   of interval work a week, longer yoga holds, then a deload. Test weeks
   (every 8, if motivation was picked) use submaximal proof points at the
   same effort each time, never races.
7. **Life weeks are real minimums**, modality-flavoured: two favourite songs
   for dance, a walk instead of the pool if getting there is the hard part,
   chair sit-to-stands for strength. At most 2 x 10 minutes.
8. **Deterministic.** Same validated answers, identical plan, regardless of
   the order styles were picked in. No random numbers, no clock, no I/O in
   the core. `planToICS` takes an injectable `now` for the same reason.

## Contract notes for server and frontend

- `blockIndex` 0-12, `weekInBlock` 1-4, `day` 0=Mon, `week.month` is the
  calendar month (0-11) of the week's Monday, so busy and milestone months
  mean real calendar months.
- A non-Monday `startDate` moves **forward** to the next Monday.
- The server must refuse checkout unless `assessScreening` returns
  `status: "ok"`. `generatePlan` itself does not enforce screening, so the
  gate lives in exactly one place and the preview can still show structure.
- Sessions carry three extra fields renderers may ignore: `timeBudget`,
  `equipmentNote`, `lowImpact`. Main items carry `minutes` in addition to
  name, prescription, cues, and lowImpactSwap. Warmup, cooldown, and stop
  rules are arrays of strings.
- Preview phases are 12 consecutive segments of the 52 weeks, labelled by
  the calendar month each segment starts in, with week numbers included.
  The preview contains week 1's sessions and no others; a test counts
  session objects in the serialised preview.
- ICS is floating local time (default 07:00), CRLF, escaped, folded at 75
  octets, with the full session and disclaimer in each event description.

## Suggested next quality steps (not done)

1. Qualified coach/physio review of pools and progressions (above).
2. A real buyer test: does a zero-level person understand RPE and the
   walk-run clock without help?
3. Illustrations or short demo links per exercise pattern. Text cues alone
   are the weakest part of the product.
4. Yearly refresh of modality flavour, as the prototype README noted.
