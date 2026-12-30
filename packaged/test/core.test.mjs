import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateAnswers, assessScreening, generatePlan, generatePreview,
  planToICS, DISCLAIMER, SCREENING_QUESTIONS,
} from "../src/core/index.mjs";

const base = {
  pattern: "desk", days: 3, length: 40, equipment: "home",
  styles: ["strength", "running", "yoga"], milestones: ["job"],
  milestoneMonth: 5, busy: [11], failures: ["motivation", "injury"],
  level: "zero", startDate: "2027-01-04", // a Monday
  screening: { adult: true, redFlags: [], clinicianClearance: false, painLimitations: false },
};
const make = (over = {}) => ({
  ...base, ...over,
  screening: { ...base.screening, ...(over.screening || {}) },
});
const clean = (over = {}) => make({ busy: [], milestones: [], milestoneMonth: null, failures: [], ...over });

/* ---------- validation ---------- */

test("validateAnswers accepts the contract shape and drops unknown fields", () => {
  const v = validateAnswers({ ...base, hacker: "x" });
  assert.equal(v.ok, true);
  assert.equal(v.answers.hacker, undefined);
  assert.equal(v.answers.startDate, "2027-01-04");
});

test("validateAnswers rejects bad enums, empty styles, fake dates, unknown flags", () => {
  for (const bad of [
    make({ pattern: "nocturnal" }), make({ days: 6 }), make({ length: 30 }),
    make({ equipment: "spaceship" }), make({ styles: [] }),
    make({ styles: ["strength", "parkour"] }), make({ level: "elite" }),
    make({ startDate: "2027-02-31" }), make({ startDate: "next Monday" }),
    make({ busy: [12] }), make({ milestoneMonth: 12 }),
    make({ failures: ["laziness"] }),
    make({ screening: { redFlags: ["bad_vibes"] } }),
    { ...base, screening: undefined }, null, "nope",
  ]) {
    const v = validateAnswers(bad);
    assert.equal(v.ok, false, JSON.stringify(bad));
    assert.ok(v.errors.length >= 1);
  }
});

test("startDate normalises forward to the next Monday, never backward", () => {
  assert.equal(validateAnswers(make({ startDate: "2027-01-06" })).answers.startDate, "2027-01-11"); // Wed -> Mon
  assert.equal(validateAnswers(make({ startDate: "2027-01-10" })).answers.startDate, "2027-01-11"); // Sun -> Mon
  assert.equal(validateAnswers(make({ startDate: "2027-01-04" })).answers.startDate, "2027-01-04"); // Mon stays
});

test("arrays are de-duplicated into canonical order; numeric strings accepted", () => {
  const v = validateAnswers(make({ styles: ["yoga", "strength", "yoga"], days: "3", busy: [11, 2, 11] }));
  assert.deepEqual(v.answers.styles, ["strength", "yoga"]);
  assert.equal(v.answers.days, 3);
  assert.deepEqual(v.answers.busy, [2, 11]);
});

/* ---------- screening ---------- */

test("SCREENING_QUESTIONS has seven stable ids with plain wording", () => {
  assert.equal(SCREENING_QUESTIONS.length, 7);
  assert.equal(new Set(SCREENING_QUESTIONS.map((q) => q.id)).size, 7);
  for (const q of SCREENING_QUESTIONS) assert.ok(q.id && q.wording.length > 20);
  assert.deepEqual(SCREENING_QUESTIONS.map((q) => q.id), [
    "chest_pain_or_pressure", "fainting_or_dizziness", "diagnosed_heart_condition",
    "doctor_told_not_to_exercise", "pregnancy_or_postpartum_complications",
    "recent_surgery", "uncontrolled_blood_pressure",
  ]);
});

test("under 18 is not_eligible even with clinician clearance", () => {
  const s = assessScreening(make({ screening: { adult: false, clinicianClearance: true } }));
  assert.equal(s.status, "not_eligible");
});

test("any red flag without clearance is clearance_required", () => {
  for (const q of SCREENING_QUESTIONS) {
    const s = assessScreening(make({ screening: { redFlags: [q.id] } }));
    assert.equal(s.status, "clearance_required", q.id);
    assert.deepEqual(s.reasons, [q.id]);
  }
});

test("red flags with clearance, pain alone, and clean screening are ok", () => {
  assert.equal(assessScreening(make({
    screening: { redFlags: ["recent_surgery"], clinicianClearance: true },
  })).status, "ok");
  assert.equal(assessScreening(make({ screening: { painLimitations: true } })).status, "ok");
  assert.deepEqual(assessScreening(base).reasons, []);
  assert.ok(DISCLAIMER.includes("not medical advice"));
  assert.ok(DISCLAIMER.includes("No result is promised"));
});

/* ---------- plan structure ---------- */

test("52 weeks, 13 blocks, deload every 4th week, Mondays 7 days apart", () => {
  const p = generatePlan(base);
  assert.equal(p.weeks.length, 52);
  assert.equal(p.startDate, "2027-01-04");
  p.weeks.forEach((w, i) => {
    assert.equal(w.n, i + 1);
    assert.equal(w.blockIndex, Math.floor(i / 4));
    assert.equal(w.weekInBlock, (i % 4) + 1);
    assert.equal(w.deload, (i + 1) % 4 === 0);
    assert.equal(new Date(w.startDate + "T00:00Z").getUTCDay(), 1, w.startDate);
    if (i) assert.equal(
      (Date.parse(w.startDate) - Date.parse(p.weeks[i - 1].startDate)) / 86400000, 7);
  });
  assert.equal(p.weeks.filter((w) => w.deload).length, 13);
});

test("normal and deload weeks honour days and length exactly", () => {
  for (const days of [2, 3, 4, 5]) for (const length of [20, 40, 60]) {
    const p = generatePlan(clean({ days, length }));
    assert.equal(p.rhythmDays.length, days);
    for (const w of p.weeks) {
      assert.equal(w.sessions.length, days);
      assert.deepEqual(w.sessions.map((s) => s.day), p.rhythmDays);
      for (const s of w.sessions) assert.equal(s.minutes, length);
    }
  }
});

test("busy and milestone months become life weeks of at most 2 x 10 min", () => {
  const p = generatePlan(base); // busy Dec (11), milestone Jun (5)
  const life = p.weeks.filter((w) => w.life);
  assert.ok(life.length >= 7, `life weeks: ${life.length}`);
  for (const w of p.weeks) {
    assert.equal(w.life, w.month === 11 || w.month === 5, `week ${w.n} month ${w.month}`);
    if (w.life) {
      assert.ok(w.sessions.length <= 2);
      for (const s of w.sessions) assert.equal(s.minutes, 10);
    }
  }
});

test("test weeks every 8 weeks when motivation picked, with a proof point", () => {
  const p = generatePlan(clean({ failures: ["motivation"] }));
  assert.deepEqual(p.weeks.filter((w) => w.test).map((w) => w.n), [8, 16, 24, 32, 40, 48]);
  for (const w of p.weeks.filter((x) => x.test)) {
    assert.equal(w.deload, true);
    assert.ok(w.sessions[0].main.some((m) => m.name.startsWith("Proof point")));
  }
  assert.equal(generatePlan(clean()).weeks.some((w) => w.test), false);
});

test("failure picks become named rules; single style gets a partner modality", () => {
  const p = generatePlan(clean({
    failures: ["allornothing", "boredom", "notime", "injury", "motivation", "lifebusy", "gymshy"],
  }));
  assert.equal(p.rules.length, 7);
  assert.ok(p.rules.some((r) => r.name === "The Never Zero rule"));
  assert.deepEqual(generatePlan(clean({ styles: ["running"] })).modalities,
    ["Zone 2 Running", "Mobility and Yoga"]);
  assert.deepEqual(generatePlan(clean({ styles: ["yoga"] })).modalities,
    ["Mobility and Yoga", "Full Body Basics"]);
});

test("all 8 styles produce real sessions in their modality", () => {
  const expect = {
    strength: "Strength", running: "Zone 2 Running", walking: "Rucking and Walks",
    yoga: "Mobility and Yoga", hiit: "Intervals", cycling: "Cycling Base",
    swimming: "Swimming", dance: "Dance Cardio",
  };
  for (const [style, modality] of Object.entries(expect)) {
    const p = generatePlan(clean({ styles: [style], level: "base" }));
    const sessions = p.weeks.flatMap((w) => w.sessions).filter((s) => s.modality === modality);
    assert.ok(sessions.length > 50, style);
    assert.ok(new Set(sessions.map((s) => s.title)).size >= 3, `${style} variety`);
  }
});

/* ---------- session quality ---------- */

test("time budgets add up across styles, levels, lengths, equipment", () => {
  let checked = 0;
  for (const style of ["strength", "running", "walking", "yoga", "hiit", "cycling", "swimming", "dance"])
    for (const level of ["zero", "base", "experienced"])
      for (const length of [20, 40, 60])
        for (const equipment of ["none", "gym"]) {
          const p = generatePlan(make({ styles: [style], level, length, equipment, days: 5 }));
          for (const w of p.weeks) for (const s of w.sessions) {
            const main = s.main.reduce((x, m) => x + m.minutes, 0);
            assert.equal(main, s.timeBudget.main, `${style}/${level}/${length} wk${w.n} ${s.title}`);
            assert.equal(s.timeBudget.warmup + main + s.timeBudget.cooldown, s.minutes);
            assert.ok(s.warmup.length && s.cooldown.length && s.stopRules.length >= 4);
            for (const m of s.main) {
              assert.ok(m.name && m.prescription && m.cues && m.lowImpactSwap, JSON.stringify(m));
            }
            checked++;
          }
        }
  assert.ok(checked > 20000, `checked ${checked}`);
});

test("strength truly differs by equipment and by level", () => {
  const names = (over) => generatePlan(clean({ styles: ["strength"], ...over }))
    .weeks[0].sessions.flatMap((s) => s.main.map((m) => m.name));
  const none = names({ equipment: "none", level: "base" });
  const home = names({ equipment: "home", level: "base" });
  const gym = names({ equipment: "gym", level: "base" });
  assert.ok(none.some((n) => /push-up|table|doorframe/i.test(n)));
  assert.ok(home.some((n) => /dumbbell|goblet/i.test(n)));
  assert.ok(gym.some((n) => /cable|machine|trap-bar|pulldown|safety-bar|bench/i.test(n)));
  assert.notDeepEqual(none, home); assert.notDeepEqual(home, gym);
  const zero = names({ equipment: "gym", level: "zero" });
  const exp = names({ equipment: "gym", level: "experienced" });
  assert.notDeepEqual(zero, exp);
  assert.ok(!zero.some((n) => /barbell/i.test(n)), "no barbell for zero level");
});

test("cardio equipment notes are honest about bikes and pools", () => {
  const bike = generatePlan(clean({ styles: ["cycling"], equipment: "none" })).weeks[0].sessions[0];
  assert.match(bike.equipmentNote, /needs a bicycle/i);
  const swim = generatePlan(clean({ styles: ["swimming"], equipment: "home" })).weeks[0].sessions[0];
  assert.match(swim.equipmentNote, /pool access/i);
});

test("length changes structure, not just duration", () => {
  const counts = [20, 40, 60].map((length) =>
    generatePlan(clean({ styles: ["strength"], length })).weeks[0].sessions[0].main.length);
  assert.deepEqual(counts, [4, 5, 6]);
  const hiit = [20, 40, 60].map((length) =>
    generatePlan(clean({ styles: ["hiit"], length })).weeks[0].sessions[0].main.length);
  assert.ok(hiit[0] < hiit[1] && hiit[1] < hiit[2]);
});

test("weeks 1-3 progress a little; deload is lighter; A/B/C differ", () => {
  const p = generatePlan(clean({ styles: ["strength"], level: "base", equipment: "home" }));
  const first = (w) => p.weeks[w].sessions[0].main[0].prescription;
  assert.match(first(0), /8-10 reps/);
  assert.match(first(1), /9-11 reps/);
  assert.match(first(2), /10-12 reps/);
  const sets = (s) => Number(/^(\d+) sets/.exec(s)[1]);
  assert.ok(sets(first(3)) < sets(first(2)), "deload has fewer sets");
  assert.match(first(3), /Deload/);
  const titles = p.weeks[0].sessions.map((s) => s.title);
  assert.equal(new Set(titles).size, 3);
  const ex = p.weeks[0].sessions.map((s) => s.main.map((m) => m.name).join("|"));
  assert.equal(new Set(ex).size, 3);
  // Intervals: work per cycle grows, then deloads.
  const run = generatePlan(clean({ styles: ["running"], level: "base" }));
  const set = (w) => run.weeks[w].sessions[0].main[1].prescription;
  assert.match(set(0), /1 min 30 sec/); assert.match(set(1), /2 min/);
  assert.match(set(2), /2 min 30 sec/); assert.match(set(3), /1 min running/);
});

test("5-day weeks are not five hard days", () => {
  const p = generatePlan(clean({ styles: ["strength"], days: 5, level: "experienced" }));
  const intensities = p.weeks[0].sessions.map((s) => s.intensity);
  assert.ok(intensities.filter((i) => i.startsWith("Easy")).length >= 2, intensities.join("; "));
});

test("pain limitations force the low-impact version of every main item", () => {
  const p = generatePlan(clean({
    styles: ["running", "hiit", "strength"], level: "experienced",
    screening: { painLimitations: true },
  }));
  for (const w of p.weeks) for (const s of w.sessions) {
    assert.equal(s.lowImpact, true);
    for (const m of s.main) {
      assert.match(m.lowImpactSwap, /^Already the low-impact version/);
      assert.doesNotMatch(m.name, /jump|sprint|running intervals|tempo/i, m.name);
    }
  }
  assert.ok(p.rules.some((r) => r.name === "The Low Impact rule"));
});

test("zero-level safety: walk-run, gentle HIIT, no maxes or promises anywhere", () => {
  const run = generatePlan(clean({ styles: ["running"], level: "zero", days: 5 }));
  for (const w of run.weeks.filter((x) => x.focus === "Zone 2 Running"))
    for (const s of w.sessions) {
      assert.match(s.title, /Walk-Run/);
      assert.doesNotMatch(JSON.stringify(s.main), /tempo|comfortably hard/i);
    }
  const hiit = generatePlan(clean({ styles: ["hiit"], level: "zero" }));
  const hiitText = JSON.stringify(hiit.weeks[0]);
  assert.match(hiitText, /Gentle intervals/);
  assert.match(hiitText, /Full recovery/);

  for (const level of ["zero", "base", "experienced"]) {
    const text = JSON.stringify(generatePlan(make({
      styles: ["strength", "running", "hiit", "cycling", "swimming", "dance", "walking", "yoga"],
      level, equipment: "gym", days: 5, length: 60,
    })));
    assert.doesNotMatch(text, /1RM|one-rep max|to failure|RPE (9|10)\b/i, level);
    assert.doesNotMatch(text, /lose \d|weight loss|burn(s|ing)? fat|guaranteed|you will (lose|gain)/i, level);
    assert.doesNotMatch(text, /no excuses|earn your food|punish/i, level);
  }
});

test("deterministic: same answers, identical plan; pick order does not matter", () => {
  assert.deepEqual(generatePlan(base), generatePlan(base));
  assert.deepEqual(
    generatePlan(make({ styles: ["yoga", "strength", "running"] })),
    generatePlan(make({ styles: ["strength", "running", "yoga"] })));
  assert.throws(() => generatePlan(make({ days: 9 })), /Invalid answers/);
});

/* ---------- preview ---------- */

test("preview shows week 1 only and never leaks the 52 weeks", () => {
  const prev = generatePreview(base);
  assert.equal(prev.sampleWeeks.length, 1);
  assert.equal(prev.sampleWeeks[0].n, 1);
  assert.ok(prev.sampleWeeks[0].sessions[0].main.length >= 4);
  assert.equal(prev.phases.length, 12);
  assert.equal(prev.weeks, undefined);
  for (const ph of prev.phases) assert.equal(ph.sessions, undefined);
  const sessionCount = JSON.stringify(prev).match(/"stopRules"/g).length;
  assert.equal(sessionCount, prev.sampleWeeks[0].sessions.length);
  assert.equal(prev.counts.weeks, 52);
  assert.equal(prev.counts.deloadWeeks, 13);
  assert.ok(prev.counts.lifeWeeks > 0 && prev.counts.testWeeks > 0);
  assert.equal(prev.screening.status, "ok");
  assert.equal(generatePreview(make({ screening: { adult: false } })).screening.status, "not_eligible");
});

/* ---------- ICS ---------- */

test("ICS basics: CRLF, counts, floating time, injected stamp, folding", () => {
  const p = generatePlan(base);
  const ics = planToICS(p, { now: new Date("2026-12-13T02:00:00Z") });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.doesNotMatch(ics, /(^|[^\r])\n/, "no bare LF");
  const expected = p.weeks.reduce((x, w) => x + w.sessions.length, 0);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, expected);
  assert.equal((ics.match(/^UID:/gm) || []).length, expected);
  assert.ok(ics.includes("DTSTAMP:20261213T020000Z"));
  assert.ok(ics.includes("DTSTART:20270104T070000"), "floating local 07:00, no Z");
  assert.ok(ics.includes("DTEND:20270104T074000"), "40 minute session");
  for (const line of ics.split("\r\n")) {
    assert.ok(new TextEncoder().encode(line).length <= 75, line);
  }
  const late = planToICS(p, { now: "2026-12-13T02:00:00Z", startTime: "18:30" });
  assert.ok(late.includes("DTSTART:20270104T183000"));
  assert.throws(() => planToICS(p, { startTime: "7am" }), /HH:MM/);
});

test("ICS escapes commas, semicolons, backslashes and newlines", () => {
  const p = generatePlan(clean());
  p.weeks = [p.weeks[0]];
  p.weeks[0].sessions = [{ ...p.weeks[0].sessions[0], title: "A, B; C\\D\nE" }];
  const ics = planToICS(p, { now: new Date("2026-12-13T02:00:00Z") });
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("SUMMARY:FitYear: A\\, B\\; C\\\\D\\nE (40 min)"), unfolded.slice(0, 600));
  assert.ok(unfolded.includes("DESCRIPTION:"));
  assert.match(unfolded, /Low-impact swap:/);
});
