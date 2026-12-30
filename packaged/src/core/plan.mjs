// Year plan and free preview generation.
//
// Shape of the year (kept from the prototype, now with real sessions):
// 13 blocks of 4 weeks, block focus rotating through the styles the
// buyer enjoys, week 4 of every block a deload. Weeks whose Monday
// falls in a busy month or the milestone month become life weeks
// (at most 2 x 10 minutes). If "motivation dipped" was picked, every
// 8th week is a test week with a submaximal proof point; those land on
// deloads by construction, and a life week wins over a test week.
//
// Conventions other code may rely on:
//  - blockIndex is 0-12, weekInBlock is 1-4, week n is 1-52.
//  - week.month is the calendar month (0-11) of the week's Monday.
//  - rhythmDays and session.day are 0=Mon .. 6=Sun.
//  - Deterministic: same validated answers, identical plan, always.
//  - generatePlan does NOT enforce screening. The server must call
//    assessScreening and refuse checkout unless status is "ok";
//    keeping generation pure lets the preview show structure while
//    the gate lives in one place.

import { validateAnswers, addDays } from "./validate.mjs";
import { assessScreening } from "./screening.mjs";
import { buildSession } from "./sessions.mjs";

export const PLAN_VERSION = "fityear-core-1.0.0";

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STYLE_TO_MODALITY = {
  strength: "Strength",
  running: "Zone 2 Running",
  walking: "Rucking and Walks",
  yoga: "Mobility and Yoga",
  hiit: "Intervals",
  cycling: "Cycling Base",
  swimming: "Swimming",
  dance: "Dance Cardio",
};
// Rotation order from the prototype: strength first, yoga last so it
// lands as a breather between harder blocks.
const ROTATION = ["strength", "running", "walking", "cycling", "swimming", "hiit", "dance", "yoga"];
const DAY_PATTERNS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 5], 5: [0, 1, 2, 4, 5] };

export function modalitiesFor(styles) {
  const mods = ROTATION.filter((k) => styles.includes(k)).map((k) => STYLE_TO_MODALITY[k]);
  if (mods.length === 0) return ["Full Body Basics", "Rucking and Walks", "Mobility and Yoga"];
  if (mods.length === 1) mods.push(mods[0] === "Mobility and Yoga" ? "Full Body Basics" : "Mobility and Yoga");
  return mods;
}

export function rulesFor(a) {
  const rules = [];
  const add = (name, text) => rules.push({ name, text });
  for (const f of a.failures) {
    if (f === "allornothing") add("The Never Zero rule", "A 10 minute floor session always counts. A short day is a kept day, and kept days are what a year is made of.");
    if (f === "boredom") add("The Fresh Block rule", "Your training style changes every 4 weeks. Nothing runs long enough to go stale.");
    if (f === "notime") add("The Time Cap rule", `Sessions never run past your chosen ${a.length} minutes, warmup and cooldown included, and every week has a 10 minute micro option in its back pocket.`);
    if (f === "injury") add("The Low Impact Swap rule", "Every exercise in your plan ships with a low-impact swap, written right next to it, so you never have to improvise around pain.");
    if (f === "motivation") add("The Proof Points rule", "A simple, submaximal check-in every 8 weeks, written into the plan, so progress is a number you can see rather than a feeling you have to trust.");
    if (f === "lifebusy") add("The Life Week rule", "Busy months drop to a minimum viable week instead of a missed week. The plan bends so it does not break.");
    if (f === "gymshy") add("The Home First rule", `Your plan is built on ${a.equipment === "gym" ? "the gear you are comfortable with, with machine options throughout" : "what you already have at home"}. No audience, no commute, no walking into a room full of strangers.`);
  }
  if (a.screening.painLimitations && !a.failures.includes("injury")) {
    add("The Low Impact rule", "You mentioned pain or movement limitations, so every session already uses the low-impact version of each exercise. Stay in a pain-free range and let a clinician, not this plan, advise on the pain itself.");
  }
  if (rules.length === 0) {
    add("The Keep It Simple rule", "Same days, same time, small steps up. Boring on paper, powerful over a year.");
  }
  return rules;
}

function mustValidate(input) {
  const v = validateAnswers(input);
  if (!v.ok) throw new Error(`Invalid answers: ${v.errors.join("; ")}`);
  return v.answers;
}

export function generatePlan(input) {
  const a = mustValidate(input);
  const modalities = modalitiesFor(a.styles);
  const rhythmDays = DAY_PATTERNS[a.days];
  const occurrences = {};
  const weeks = [];

  for (let n = 1; n <= 52; n++) {
    const blockIndex = Math.floor((n - 1) / 4);
    const weekInBlock = ((n - 1) % 4) + 1;
    const focus = modalities[blockIndex % modalities.length];
    if (weekInBlock === 1) occurrences[focus] = (occurrences[focus] ?? -1) + 1;
    const occurrence = occurrences[focus] ?? 0;
    const startDate = addDays(a.startDate, (n - 1) * 7);
    const month = Number(startDate.slice(5, 7)) - 1;
    const deload = weekInBlock === 4;
    const life = a.busy.includes(month) || (a.milestoneMonth !== null && month === a.milestoneMonth);
    const test = !life && a.failures.includes("motivation") && n % 8 === 0;

    let note;
    if (life) {
      note = "Life week. Minimum viable sessions, at home, no guilt. Keeping the thread matters more than the volume.";
    } else if (deload) {
      note = `Deload week of the ${focus} block. Same rhythm, lighter effort. This is where the last three weeks sink in.`;
    } else {
      note = `${focus} block, week ${weekInBlock} of 4. ${weekInBlock === 1 ? "Learn the sessions; leave plenty in reserve." : weekInBlock === 2 ? "A small step up on last week: a rep, or 30 seconds more work per interval." : "The fullest week of the block, still with reps and breath in reserve."}`;
    }
    if (test) note += " Proof point this week: a simple submaximal check-in in the first session. Write the number down.";
    if (a.failures.includes("injury") && !life) note += " Low-impact swap written next to every exercise.";
    if (a.pattern === "shifts" && n === 1) note += " Shift work: anchor sessions to wake-up time, not clock time, so rotation cannot break them.";
    if (a.pattern === "irregular" && n === 1) note += " Fixed days, flexible times: the day is the promise, the hour can move.";

    const sessionDays = life ? rhythmDays.slice(0, Math.min(2, a.days)) : rhythmDays;
    const sessions = sessionDays.map((day, dayIndex) => buildSession({
      modality: focus,
      answers: a,
      weekInBlock,
      deload,
      life,
      dayIndex,
      occurrence,
      testWeek: test,
      day,
      date: addDays(startDate, day),
    }));

    weeks.push({ n, month, startDate, focus, blockIndex, weekInBlock, deload, life, test, note, sessions });
  }

  return {
    version: PLAN_VERSION,
    // Safe summary only: no screening answers, no health details.
    generatedFor: {
      pattern: a.pattern,
      days: a.days,
      length: a.length,
      equipment: a.equipment,
      styles: [...a.styles],
      milestones: [...a.milestones],
      milestoneMonth: a.milestoneMonth,
      busy: [...a.busy],
      failures: [...a.failures],
      level: a.level,
    },
    startDate: a.startDate,
    modalities,
    rhythmDays: [...rhythmDays],
    rules: rulesFor(a),
    weeks,
  };
}

export function generatePreview(input) {
  const a = mustValidate(input);
  const plan = generatePlan(a);

  // 12 phases: the 52 weeks split into 12 consecutive segments, labelled
  // by the calendar month each segment starts in. Focus is the block
  // running at the start of the segment; week numbers are included so a
  // renderer never has to guess. No sessions leak through here.
  const phases = [];
  for (let p = 0; p < 12; p++) {
    const seg = plan.weeks.filter((w) => Math.min(11, Math.floor((w.n - 1) * 12 / 52)) === p);
    phases.push({
      month: seg[0].month,
      label: MONTHS[seg[0].month],
      focus: seg[0].focus,
      focuses: [...new Set(seg.map((w) => w.focus))],
      startDate: seg[0].startDate,
      weekNumbers: seg.map((w) => w.n),
      lifeWeeks: seg.filter((w) => w.life).length,
    });
  }

  const patternText = { early: "early starts", desk: "a 9 to 5 desk life", shifts: "shift work", irregular: "an irregular schedule" }[a.pattern];
  const levelText = { zero: "starting from zero", base: "building on some base", experienced: "adding structure to experience" }[a.level];

  return {
    screening: assessScreening(a),
    summary: `52 weeks built for ${patternText}: ${a.days} days a week, ${a.length} minutes a session, ${levelText}, rotating through ${plan.modalities.join(", ")}. Busy stretches become life weeks instead of missed weeks.`,
    modalities: plan.modalities,
    rhythmDays: plan.rhythmDays,
    rules: plan.rules,
    phases,
    sampleWeeks: [plan.weeks[0]],
    counts: {
      weeks: 52,
      lifeWeeks: plan.weeks.filter((w) => w.life).length,
      deloadWeeks: plan.weeks.filter((w) => w.deload).length,
      testWeeks: plan.weeks.filter((w) => w.test).length,
    },
  };
}
