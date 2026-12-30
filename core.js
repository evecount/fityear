/* FitYear core, bundled for the browser from packaged/src/core (same generator as the live product). */
(function(){
"use strict";
/* ---- screening.mjs ---- */
// Health screening gate for FitYear.
//
// This is a conservative pre-participation screen for a general fitness
// planning product. It does not diagnose anything and it is not a medical
// assessment. Its only job is to decide whether the server may sell a plan
// as-is, must ask for clinician clearance first, or must not sell at all.

const DISCLAIMER =
  "FitYear is general fitness planning, not medical advice, diagnosis, " +
  "treatment, rehabilitation, or personal coaching. It does not know your " +
  "medical history and it cannot tell whether any exercise is right for " +
  "you. Check with a qualified clinician before starting or changing an " +
  "exercise programme, especially if you have a medical condition, are " +
  "pregnant or recently gave birth, have had recent surgery, or have pain " +
  "or other symptoms. Stop and get medical help promptly if you have " +
  "chest pain or pressure, severe breathlessness, fainting, dizziness, " +
  "or sharp or worsening pain. Exercise involves risk, including injury. " +
  "You choose whether to follow, change, or skip any session, and you are " +
  "responsible for exercising in a safe place, with safe equipment, at an " +
  "effort that feels manageable for you. No result is promised.";

// Stable IDs. Do not rename these once orders exist: stored answers refer
// to them. Wording is deliberately plain and non-diagnostic.
const SCREENING_QUESTIONS = [
  {
    id: "chest_pain_or_pressure",
    wording:
      "In the past month, have you had chest pain, pressure, tightness, or discomfort at rest or when you were active?",
  },
  {
    id: "fainting_or_dizziness",
    wording:
      "In the past month, have you fainted, nearly fainted, or had dizziness or loss of balance that you cannot explain?",
  },
  {
    id: "diagnosed_heart_condition",
    wording:
      "Has a clinician ever told you that you have a heart condition?",
  },
  {
    id: "doctor_told_not_to_exercise",
    wording:
      "Has a clinician told you not to exercise, or to exercise only with medical supervision?",
  },
  {
    id: "pregnancy_or_postpartum_complications",
    wording:
      "Are you pregnant, or have you given birth in the past 12 weeks, with any complications or restrictions a clinician has mentioned?",
  },
  {
    id: "recent_surgery",
    wording:
      "Have you had surgery in the past 3 months, or are you still following activity restrictions after surgery or a procedure?",
  },
  {
    id: "uncontrolled_blood_pressure",
    wording:
      "Has a clinician told you that your blood pressure is uncontrolled or not yet well managed?",
  },
];

const RED_FLAG_IDS = SCREENING_QUESTIONS.map((q) => q.id);

/**
 * assessScreening(answers)
 *   -> { status: 'ok' | 'clearance_required' | 'not_eligible',
 *        reasons: [string], message: string }
 *
 * Rules (in order):
 *  1. Under 18 (screening.adult !== true) is always not_eligible, even
 *     with clinician clearance. FitYear is an adults-only product.
 *  2. Any red flag without clinicianClearance is clearance_required.
 *     The server MUST refuse checkout in this state.
 *  3. Red flags WITH clinician clearance the buyer attests to: ok, but
 *     the message tells them to follow their clinician's restrictions
 *     over anything in the plan.
 *  4. Pain limitations alone: ok. The plan generator forces the
 *     low-impact version of every main item in that case.
 */
function assessScreening(answers) {
  const s = (answers && answers.screening) || {};
  const redFlags = Array.isArray(s.redFlags)
    ? s.redFlags.filter((id) => RED_FLAG_IDS.includes(id))
    : [];

  if (s.adult !== true) {
    return {
      status: "not_eligible",
      reasons: ["under_18"],
      message:
        "FitYear is only for adults aged 18 or over, so we cannot sell you a plan. A qualified coach, clinician, or a supervised school or community programme is a better fit.",
    };
  }

  if (redFlags.length > 0 && s.clinicianClearance !== true) {
    return {
      status: "clearance_required",
      reasons: [...redFlags],
      message:
        "One or more of your screening answers means a clinician should clear you for general exercise before you buy or follow a plan like this. We have not taken payment. If your clinician clears you, come back, tick the clearance box, and follow any restrictions they give you over anything in the plan.",
    };
  }

  if (redFlags.length > 0) {
    return {
      status: "ok",
      reasons: [...redFlags],
      message:
        "You told us a clinician has cleared you for general exercise. Their restrictions always win over this plan: skip or change anything that conflicts with what they told you, and stop and get help if symptoms appear.",
    };
  }

  if (s.painLimitations === true) {
    return {
      status: "ok",
      reasons: ["pain_limitations"],
      message:
        "You mentioned pain or movement limitations, so every session uses the low-impact version of each exercise. That is a general precaution, not treatment. Stay in a pain-free range, and see a qualified clinician if pain persists or worsens.",
    };
  }

  return {
    status: "ok",
    reasons: [],
    message:
      "No screening flags. This is still general fitness planning, not medical advice: start at an effort that feels manageable and stop if something feels wrong.",
  };
}

/* ---- validate.mjs ---- */
// Answer validation and normalisation. Zero dependencies, deterministic.
//
// Normalisation rules (documented because the server stores the result):
//  - Unknown fields are dropped. Only the contract shape is returned.
//  - Arrays are de-duplicated and returned in canonical order, so the
//    same set of picks always produces the identical plan.
//  - milestones / busy / failures default to [] and milestoneMonth to
//    null when omitted. Everything else is required.
//  - startDate must be a real calendar date in YYYY-MM-DD form. If it is
//    not a Monday it is moved FORWARD to the next Monday (never backward,
//    so a plan never starts in the past relative to the date picked).
//    A Monday is kept exactly as given.
//  - "none" in milestones is dropped if real milestones are also picked.
//  - Numeric fields must be numbers (the interview sends numbers); a
//    numeric string like "3" is accepted and converted, because form
//    data is stringly typed and refusing it helps nobody.


const PATTERNS = ["early", "desk", "shifts", "irregular"];
const EQUIPMENT = ["none", "home", "gym"];
const LEVELS = ["zero", "base", "experienced"];
const STYLES = [
  "strength", "running", "walking", "yoga",
  "hiit", "cycling", "swimming", "dance",
];
const MILESTONES = ["job", "wedding", "baby", "move", "exams", "trip", "none"];
const FAILURES = [
  "allornothing", "boredom", "notime", "injury",
  "motivation", "lifebusy", "gymshy",
];

const DAY_MS = 86400000;

function parseISODate(s) {
  if (typeof s !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [, y, mo, d] = m.map(Number);
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  // Reject rollovers such as 2026-02-31.
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return t;
}

function toISODate(t) {
  return new Date(t).toISOString().slice(0, 10);
}

function addDays(iso, days) {
  return toISODate(parseISODate(iso) + days * DAY_MS);
}

/** Monday on or after the given ISO date. */
function mondayOnOrAfter(iso) {
  const t = parseISODate(iso);
  const dow = new Date(t).getUTCDay(); // 0 Sun .. 6 Sat
  const delta = (8 - dow) % 7; // Mon(1)->0, Tue->6, ... Sun(0)->1
  return toISODate(t + delta * DAY_MS);
}

function asNumber(v) {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return NaN;
}

function cleanSubset(value, allowed, field, errors) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array`);
    return [];
  }
  const bad = value.filter((v) => !allowed.includes(v));
  if (bad.length) errors.push(`${field} contains unknown values: ${bad.join(", ")}`);
  return allowed.filter((v) => value.includes(v));
}

function validateAnswers(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["answers must be an object"] };
  }
  const a = {};

  if (PATTERNS.includes(input.pattern)) a.pattern = input.pattern;
  else errors.push(`pattern must be one of: ${PATTERNS.join(", ")}`);

  const days = asNumber(input.days);
  if ([2, 3, 4, 5].includes(days)) a.days = days;
  else errors.push("days must be 2, 3, 4, or 5");

  const length = asNumber(input.length);
  if ([20, 40, 60].includes(length)) a.length = length;
  else errors.push("length must be 20, 40, or 60");

  if (EQUIPMENT.includes(input.equipment)) a.equipment = input.equipment;
  else errors.push(`equipment must be one of: ${EQUIPMENT.join(", ")}`);

  a.styles = cleanSubset(input.styles, STYLES, "styles", errors);
  if (a.styles.length < 1) errors.push("styles must include at least one style");

  a.milestones = cleanSubset(input.milestones, MILESTONES, "milestones", errors);
  if (a.milestones.length > 1) a.milestones = a.milestones.filter((m) => m !== "none");

  if (input.milestoneMonth === undefined || input.milestoneMonth === null || input.milestoneMonth === "") {
    a.milestoneMonth = null;
  } else {
    const mm = asNumber(input.milestoneMonth);
    if (Number.isInteger(mm) && mm >= 0 && mm <= 11) a.milestoneMonth = mm;
    else errors.push("milestoneMonth must be an integer 0-11 or null");
  }

  if (input.busy === undefined || input.busy === null) a.busy = [];
  else if (!Array.isArray(input.busy)) { errors.push("busy must be an array of months 0-11"); a.busy = []; }
  else {
    const months = input.busy.map(asNumber);
    if (months.some((m) => !Number.isInteger(m) || m < 0 || m > 11)) {
      errors.push("busy must contain only integer months 0-11");
    }
    a.busy = [...new Set(months.filter((m) => Number.isInteger(m) && m >= 0 && m <= 11))].sort((x, y) => x - y);
  }

  a.failures = cleanSubset(input.failures, FAILURES, "failures", errors);

  if (LEVELS.includes(input.level)) a.level = input.level;
  else errors.push(`level must be one of: ${LEVELS.join(", ")}`);

  if (parseISODate(input.startDate) === null) {
    errors.push("startDate must be a real date in YYYY-MM-DD form");
  } else {
    a.startDate = mondayOnOrAfter(input.startDate.trim());
  }

  const s = input.screening;
  if (!s || typeof s !== "object" || Array.isArray(s)) {
    errors.push("screening is required");
    a.screening = { adult: false, redFlags: [], clinicianClearance: false, painLimitations: false };
  } else {
    for (const k of ["adult", "clinicianClearance", "painLimitations"]) {
      if (typeof s[k] !== "boolean") errors.push(`screening.${k} must be a boolean`);
    }
    a.screening = {
      adult: s.adult === true,
      redFlags: cleanSubset(s.redFlags, RED_FLAG_IDS, "screening.redFlags", errors),
      clinicianClearance: s.clinicianClearance === true,
      painLimitations: s.painLimitations === true,
    };
  }

  return errors.length ? { ok: false, errors } : { ok: true, answers: a };
}

/* ---- exercises.mjs ---- */
// Exercise library data. Plain data only; sessions.mjs does the programming.
//
// Strength pools are ordered easiest -> hardest within each movement
// pattern. sessions.mjs picks from the window that matches the buyer's
// level (zero: first two, base: middle, experienced: last two), so level
// changes the actual exercise, not just the numbers. Every entry carries
// its own low-impact swap. No maximal loads anywhere: effort is capped by
// RPE in sessions.mjs and there is no 1RM testing in this product.
//
// Entry shape: [name, cues, lowImpactName, lowImpactCues]

const STRENGTH_POOLS = {
  none: {
    squat: [
      ["Chair sit-to-stand", "Feet under knees, stand tall, sit back down with control. Use your hands if you need them.", "Supported chair sit-to-stand", "Hold a counter or chair back, go only as low as feels comfortable."],
      ["Box squat to a chair", "Hips back to lightly touch the chair, knees track over toes, stand and squeeze your glutes.", "Chair sit-to-stand", "Full sit each rep, slow and controlled, hands allowed."],
      ["Bodyweight squat", "Chest proud, whole foot on the floor, stand up by pushing the floor away.", "Box squat to a chair", "The chair sets a friendly depth and is there if you need it."],
      ["Tempo squat (3 seconds down)", "Count three on the way down, pause, stand at normal speed. Slow is the load here.", "Bodyweight squat to a chair", "Normal speed, chair behind you, comfortable depth only."],
      ["Paused squat with calf raise", "Squat, pause two seconds at the bottom, stand and rise onto your toes.", "Tempo box squat", "Slow to the chair and back, no pause at the bottom."],
    ],
    hinge: [
      ["Standing hip hinge drill", "Soft knees, push your hips back to a wall, flat back, stand tall. This is a skill, not a strain.", "Supported hip hinge", "Hands on a counter, small hinge, only as far as feels easy."],
      ["Glute bridge", "Feet flat, ribs down, lift hips until knees, hips and shoulders line up.", "Small-range glute bridge", "Lift halfway, pause, lower slowly."],
      ["Single-leg glute bridge", "One foot down, other knee hugged in. Keep hips level as you lift.", "Two-leg glute bridge", "Both feet down, slow reps, pause at the top."],
      ["Sliding leg curl (socks or towel)", "Bridge up, slide heels away slowly, drag them back. Stop the set if your back arches.", "Glute bridge march", "Hold the bridge and lift one foot at a time, hips still."],
      ["Nordic hinge negative (assisted)", "Kneeling, feet anchored under a sofa, lower a few degrees with a straight line from knees to head, hands ready. Small range only.", "Sliding leg curl, short range", "Slide out halfway only, hands on the floor for help."],
    ],
    push: [
      ["Wall push-up", "Body in one line, elbows about 45 degrees, press the wall away.", "Wall push-up, feet closer", "Step in until it feels easy, slow reps."],
      ["Countertop push-up", "Hands on a sturdy counter, one straight line from head to heels.", "Wall push-up", "Higher hands, lighter load, same straight line."],
      ["Kneeling push-up", "Knees down, hips forward so you are straight from knees to head, chest to a fist's height from the floor.", "Countertop push-up", "Raise your hands until the last reps are clean."],
      ["Full push-up", "Squeeze glutes and quads, lower as one piece, press the floor away.", "Kneeling push-up", "Knees down, perfect line, no sagging hips."],
      ["Feet-elevated or deficit push-up", "Feet on a low step, or hands on books for extra range. Only while every rep stays clean.", "Full push-up", "Flat floor, stop the set two reps before form goes."],
    ],
    pull: [
      ["Doorframe row", "Hold both sides of a doorframe, lean back with a straight body, pull your chest to your hands.", "Doorframe row, feet closer", "Stand more upright so it is lighter."],
      ["Towel row around a post or handle", "Towel around something that will not move, lean back, squeeze shoulder blades together.", "Doorframe row", "Shorter lean, slow squeeze at the top."],
      ["Table row, knees bent", "Under a sturdy table that cannot tip, knees bent, pull chest to the edge. Test the table first.", "Towel row", "Standing row, you choose the lean."],
      ["Table row, legs straight", "Straight line from heels to head, pull and pause a second at the top.", "Table row, knees bent", "Bent knees make it noticeably lighter."],
      ["Feet-elevated table row", "Feet on a low step, strict reps, pause at the top. Only with a table you fully trust.", "Table row, legs straight", "Feet on the floor, slow and strict."],
    ],
    single: [
      ["Supported split stance hold", "One foot forward, hand on a wall, sink a little and hold. Tall posture.", "Supported march in place", "Hold a counter, lift knees gently one at a time."],
      ["Supported split squat", "Hand on a chair, straight down and up, front leg does the work.", "Supported split stance hold", "Hold the comfortable position instead of moving."],
      ["Split squat", "Long stance, torso tall, push through the whole front foot.", "Supported split squat", "Hand on a chair for balance and a little help."],
      ["Reverse lunge", "Step back, knee floats above the floor, drive up through the front leg.", "Split squat", "Feet stay put, no stepping, same legs."],
      ["Bulgarian split squat (chair)", "Rear foot on a chair, controlled depth, torso slightly forward. Humbling at bodyweight.", "Reverse lunge", "Both feet on the floor, comfortable depth."],
    ],
    core: [
      ["Dead bug, arms only", "Low back gently heavy on the floor, reach one arm overhead at a time, exhale as you reach.", "Heel taps lying down", "Knees up, tap one heel down at a time, back stays quiet."],
      ["Dead bug", "Opposite arm and leg reach away, ribs down, move like you are in honey.", "Dead bug, arms only", "Legs stay up, arms do the moving."],
      ["Side plank from knees", "Elbow under shoulder, straight line from knees to head, breathe normally.", "Standing side bend hold", "Hand on a wall, lean gently, hold and breathe."],
      ["Side plank", "Stack or stagger feet, hips high, top hand on hip.", "Side plank from knees", "Knees down, same straight line."],
      ["Hollow hold or long-lever plank", "Ribs down, glutes squeezed, stop the hold when your back starts to arch.", "Dead bug", "Slow opposite arm and leg, back heavy on the floor."],
    ],
    glute: [
      ["Standing hip abduction with support", "Hand on a wall, leg out to the side without leaning, toes forward.", "Clamshell lying down", "On your side, feet together, open the top knee slowly."],
      ["Clamshell with pause", "Hips stacked, open, pause two seconds, close slowly.", "Clamshell, small range", "Open halfway, no rolling backwards."],
      ["Frog pump", "Soles of feet together, lift hips, squeeze hard at the top.", "Glute bridge", "Feet flat, comfortable lift."],
      ["Single-leg hip thrust (sofa)", "Shoulders on a sofa, one foot down, chin tucked, lock out with glutes not back.", "Two-leg hip thrust", "Both feet down, pause at the top."],
      ["Deficit reverse lunge to knee drive", "Front foot on a low step, lunge back, drive up to a knee lift with control.", "Single-leg glute bridge", "On the floor, hips level, slow."],
    ],
    carry: [
      ["Tall march in place", "Stand tall, march gently, arms swing. Posture practice disguised as exercise.", "Supported march", "Fingertips on a counter, smaller steps."],
      ["Backpack carry (light household load)", "A backpack with a book or two, walk tall around your space, shoulders down.", "Tall march in place", "No load, tall posture, easy breathing."],
      ["Suitcase carry (water bottles or a bag)", "Load in one hand, do not lean away from it, switch sides halfway.", "Backpack carry, very light", "Load on both shoulders instead of one hand."],
      ["Overhead carry (light household item)", "Light item overhead, ribs down, slow steps. Light means light.", "Suitcase carry", "Load by your side, tall and even."],
      ["Mixed carry (one side loaded, march)", "Bag in one hand, slow high march, pelvis level. Grip and posture together.", "Suitcase carry", "Normal walking, no march."],
    ],
    calf: [
      ["Supported calf raise", "Hands on a wall, rise onto toes, lower slowly.", "Seated calf raise", "Sitting, press through the balls of your feet."],
      ["Calf raise with pause", "Pause two seconds at the top, full stretch at the bottom.", "Supported calf raise", "Wall for balance, comfortable range."],
      ["Single-leg supported calf raise", "One foot, fingertips on a wall, slow up and slower down.", "Two-leg calf raise with pause", "Both feet, pause at the top."],
      ["Deficit calf raise (step)", "Heels drop below a step, full range, hold something sturdy.", "Floor calf raise", "Flat floor, slow reps."],
      ["Single-leg deficit calf raise", "One foot on a step, full range, no bouncing.", "Two-leg deficit calf raise", "Both feet, same range."],
    ],
    mobility: [
      ["Cat-cow and breathing", "On hands and knees, move with your breath, no forcing end range.", "Seated spinal waves", "In a chair, gentle rounding and lengthening."],
      ["90/90 hip switches with support", "Hands behind you, knees fall side to side like windscreen wipers.", "Lying knee drops", "On your back, knees bent, drop gently side to side."],
      ["World's greatest stretch, supported", "Lunge with hand on a chair, rotate and reach, breathe.", "Half-kneeling hip flexor stretch", "Knee on a cushion, gentle tuck, breathe."],
      ["Deep squat hold with support", "Hold a doorframe, sit into the deepest comfortable squat, breathe.", "Chair squat hold", "Hover just above a chair, hands supported."],
      ["Cossack squat, supported", "Wide stance, sit toward one leg holding a counter, other leg straight.", "Lateral lunge, small range", "Step wide, sit back a little, return."],
    ],
  },

  home: {
    squat: [
      ["Goblet box squat (light dumbbell)", "One light dumbbell at your chest, sit to a chair, stand tall.", "Chair sit-to-stand", "No load, hands allowed, controlled."],
      ["Goblet squat to a chair", "Elbows inside knees, chest proud, touch and stand.", "Goblet box squat, lighter", "Lightest dumbbell or none, full sit each rep."],
      ["Goblet squat", "Whole foot down, knees out over toes, push the floor away.", "Goblet squat to a chair", "The chair sets depth and catches you."],
      ["Dumbbell front squat", "Dumbbells at shoulders, elbows up, brace before each rep.", "Goblet squat", "One dumbbell at your chest, friendlier shoulders."],
      ["Tempo dumbbell front squat", "Three seconds down, pause, stand. The tempo is the progression, not more load.", "Goblet squat, normal speed", "Comfortable depth, clean reps."],
    ],
    hinge: [
      ["Dumbbell Romanian deadlift drill (light)", "Light dumbbells slide down your thighs, hips back, stop where your back stays flat.", "Glute bridge", "On the floor, no spinal load, same hips."],
      ["Dumbbell Romanian deadlift", "Soft knees, long spine, stand by snapping hips through gently.", "Hip hinge drill to a wall", "No load, practise the pattern."],
      ["Dumbbell deadlift (from blocks or books)", "Dumbbells beside your feet on a low raise, flat back, push the floor away.", "Romanian deadlift, lighter", "Start from standing, shorter range."],
      ["Single-leg Romanian deadlift, supported", "One hand on a chair, dumbbell in the other, hips square to the floor.", "Two-leg Romanian deadlift", "Both feet down, slow and flat-backed."],
      ["Deficit dumbbell Romanian deadlift", "Standing on a low stable raise for extra range, only while your back stays flat.", "Romanian deadlift from the floor", "Normal range, pause at the stretch."],
    ],
    push: [
      ["Floor press (light dumbbells)", "Lying on the floor, upper arms rest lightly each rep, press up and together.", "Wall push-up", "Standing, easy angle, slow."],
      ["Dumbbell floor press", "Wrists straight, elbows about 45 degrees, controlled touch each rep.", "Floor press, lighter", "Lightest dumbbells, pause on the floor."],
      ["Push-up plus floor press superset", "Clean push-ups, then floor press. Stop each part two reps before form goes.", "Dumbbell floor press", "Just the press, no superset."],
      ["Half-kneeling dumbbell press", "One knee down, glute squeezed, press without leaning back.", "Seated dumbbell press", "Back supported, light load."],
      ["Standing dumbbell overhead press", "Brace like someone might poke you, press to lockout, ribs down.", "Half-kneeling press, lighter", "One knee down for honesty and stability."],
    ],
    pull: [
      ["Supported one-arm row (light)", "Free hand on a chair, pull the dumbbell to your hip, no twisting.", "Doorframe row", "Bodyweight, you choose the lean."],
      ["One-arm dumbbell row", "Flat back, shoulder blade moves first, slow lower.", "Supported row, lighter", "Light load, pause at the top."],
      ["Chest-supported row (incline of cushions or bench)", "Chest down, row both dumbbells, squeeze shoulder blades.", "One-arm row with support", "One side at a time, hand on a chair."],
      ["Bent-over dumbbell row", "Hinge and hold it, row to hips, back stays like a table.", "Chest-supported row", "Chest supported so your back can relax."],
      ["Renegade row (light, knees down if needed)", "Plank on dumbbells, row one at a time without hips swaying. Light is correct.", "Chest-supported row", "Supported rowing, no plank."],
    ],
    single: [
      ["Supported split squat (bodyweight)", "Hand on a chair, straight down and up, tall torso.", "Supported split stance hold", "Hold the comfortable position."],
      ["Goblet split squat", "One dumbbell at your chest, front leg does the work.", "Supported split squat", "Hand on a chair, no load."],
      ["Dumbbell reverse lunge", "Dumbbells by your sides, step back, drive up through the front foot.", "Goblet split squat", "Feet stay put, one light dumbbell."],
      ["Dumbbell Bulgarian split squat", "Rear foot on a chair, controlled depth, torso slightly forward.", "Reverse lunge, lighter", "Both feet on the floor."],
      ["Dumbbell step-up (sturdy chair or step)", "Whole foot on the step, stand up without pushing off the back leg, slow down.", "Goblet split squat", "On the floor, no step."],
    ],
    core: [
      ["Dead bug", "Opposite arm and leg, ribs down, exhale as you reach.", "Heel taps lying down", "Tap one heel at a time, back quiet."],
      ["Suitcase hold", "One dumbbell by your side, stand tall and even, breathe. Switch sides.", "Tall march in place", "No load, posture practice."],
      ["Pallof-style press (band or light dumbbell hold)", "Hold a light load at your chest, press it away without rotating. If you have a band, anchor it at chest height.", "Dead bug", "On the floor, slow and controlled."],
      ["Side plank with light dumbbell on hip", "Straight line, hips high, light load only if the plain version is easy.", "Side plank from knees", "Knees down, no load."],
      ["Turkish get-up, partial (light)", "Light dumbbell, first half of the get-up only, eyes on the load. Skill practice, never rushed.", "Dead bug with light dumbbell", "Hold one light dumbbell over your chest, legs move slowly."],
    ],
    glute: [
      ["Glute bridge (bodyweight)", "Ribs down, squeeze at the top, slow lower.", "Small-range glute bridge", "Halfway up, pause, down."],
      ["Dumbbell glute bridge", "Dumbbell across hips with a towel for padding, chin tucked.", "Bodyweight glute bridge", "No load, pause at the top."],
      ["Dumbbell hip thrust (sofa)", "Shoulders on a sofa, lock out with glutes, ribs down.", "Dumbbell glute bridge", "Shoulders on the floor, shorter range."],
      ["Single-leg dumbbell hip thrust", "One foot down, hips level, light load or none.", "Two-leg hip thrust", "Both feet down."],
      ["Dumbbell frog pump plus abduction", "Soles together, thrust, then side-lying abductions. Glutes from two angles.", "Glute bridge", "Plain bridge, slow reps."],
    ],
    carry: [
      ["Farmer carry (light dumbbells)", "Dumbbell in each hand, walk tall, shoulders away from ears.", "Tall march in place", "No load, tall posture."],
      ["Suitcase carry", "One dumbbell, do not lean, switch halfway.", "Farmer carry, lighter", "Both hands, even load."],
      ["Front-rack carry", "Dumbbells at shoulders, ribs down, slow steps and breathing.", "Farmer carry", "Loads by your sides."],
      ["Overhead carry (one light dumbbell)", "Light load overhead, biceps by ear, slow steps.", "Front-rack carry, lighter", "Loads at shoulders instead of overhead."],
      ["Mixed carry (one rack, one suitcase)", "Different job each side, stay tall and even, switch halfway.", "Farmer carry", "Simple and even."],
    ],
    calf: [
      ["Supported calf raise", "Hands on a wall, slow up and down.", "Seated calf raise", "Sitting, press through the balls of your feet."],
      ["Dumbbell calf raise", "Dumbbell in one hand, other hand on a wall, pause at the top.", "Supported calf raise", "No load, full range."],
      ["Single-leg dumbbell calf raise", "One foot, light dumbbell, fingertips on a wall.", "Two-leg dumbbell calf raise", "Both feet, pause at the top."],
      ["Deficit dumbbell calf raise (step)", "Heels below a step, full range, no bouncing.", "Floor calf raise with dumbbell", "Flat floor."],
      ["Single-leg deficit calf raise with dumbbell", "One foot on a step, light load, strict tempo.", "Two-leg deficit calf raise", "Both feet, same range."],
    ],
    mobility: [
      ["Cat-cow and breathing", "Move with your breath, comfortable range only.", "Seated spinal waves", "In a chair, gentle."],
      ["90/90 hip switches", "Knees fall side to side, chest tall as you can.", "Lying knee drops", "On your back, gentle drops."],
      ["Goblet squat pry (light)", "Hold a light dumbbell, sit into a comfortable squat, elbows nudge knees out, breathe.", "Supported squat hold", "Hold a doorframe instead of a load."],
      ["World's greatest stretch", "Lunge, elbow toward instep, rotate and reach. Breathe in each position.", "Half-kneeling hip flexor stretch", "Cushion under knee, gentle."],
      ["Cossack squat with light goblet load", "Wide stance, sit to one side, light counterbalance at your chest.", "Lateral lunge, small range", "Step wide, sit back a little."],
    ],
  },

  gym: {
    squat: [
      ["Leg press (comfortable range)", "Feet high enough that heels stay down, knees track over toes, do not lock out hard.", "Sit-to-stand from a bench", "Bodyweight, hands allowed."],
      ["Goblet squat to a box", "Box sets a friendly depth, chest proud, stand tall.", "Leg press, light", "Supported and adjustable."],
      ["Goblet or safety-bar squat", "Brace each rep, whole foot down, controlled depth you own.", "Goblet squat to a box", "Box behind you, lighter."],
      ["Barbell back squat (submaximal, safety arms set)", "Rack safeties set before you start, brace, reps you could do two more of. Never a max.", "Safety-bar or goblet squat", "Friendlier bar or dumbbell, same pattern."],
      ["Paused barbell squat (submaximal)", "Two-second pause at the bottom, lighter than you think, safeties set.", "Tempo goblet squat", "Slow dumbbell squat, no bar."],
    ],
    hinge: [
      ["Cable pull-through (light)", "Hips back and through, flat back, the cable teaches the hinge.", "Glute bridge", "On the floor, no spinal load."],
      ["Dumbbell Romanian deadlift", "Dumbbells close to legs, hips back, flat back.", "Cable pull-through, light", "Lighter and guided."],
      ["Trap-bar deadlift (submaximal)", "Handles at your sides, brace, push the floor away, reps in reserve always.", "Romanian deadlift, lighter", "Shorter range from standing."],
      ["Barbell Romanian deadlift", "Bar close, long spine, stop where your back stays flat.", "Trap-bar deadlift, light", "Neutral grip, friendlier back angle."],
      ["Conventional deadlift (submaximal technique work)", "Singles or small sets well below your limit, perfect setup every rep. This plan never tests a max.", "Trap-bar deadlift", "Same hinge, friendlier position."],
    ],
    push: [
      ["Machine chest press", "Seat set so handles are at mid-chest, shoulder blades into the pad.", "Wall push-up", "Standing, easy angle."],
      ["Dumbbell bench press", "Feet planted, wrists straight, controlled touch at chest height.", "Machine chest press", "Guided path, adjustable load."],
      ["Incline dumbbell press", "Low incline, elbows about 45 degrees, slow lower.", "Flat dumbbell press, lighter", "Flat bench, familiar angle."],
      ["Barbell bench press (submaximal, safeties or spotter)", "Safeties set or a spotter, always. Reps in reserve, no grinding.", "Dumbbell bench press", "Dumbbells you can set down safely."],
      ["Close-grip bench or weighted push-up (submaximal)", "Strict reps, stop two before form goes.", "Dumbbell floor press", "Floor limits range kindly."],
    ],
    pull: [
      ["Seated cable row", "Chest tall, pull to belly button, shoulder blades together.", "Chest-supported row, light", "Chest pad does the stabilising."],
      ["Lat pulldown", "Pull the bar to your upper chest, ribs down, no swinging.", "Seated cable row", "Horizontal pull, supported seat."],
      ["Chest-supported row", "Chest on pad, row and squeeze, slow return.", "Seated cable row, lighter", "Cable, easy to adjust."],
      ["Assisted pull-up or strict pull-up", "Full hang to chin over, assistance set so reps stay clean.", "Lat pulldown", "Same muscles, load you choose exactly."],
      ["Strict pull-up plus slow negative", "Clean reps, last rep lowers over five seconds. No kipping.", "Assisted pull-up", "Assistance keeps it strict."],
    ],
    single: [
      ["Supported split squat", "Hand on a rack, straight down and up.", "Supported split stance hold", "Hold the comfortable position."],
      ["Dumbbell split squat", "Dumbbells by sides, front leg works, torso tall.", "Supported split squat", "Hand support, no load."],
      ["Walking lunge (dumbbells, controlled)", "Long steps, knee floats, no rushing the turnaround.", "Split squat in place", "Feet stay put."],
      ["Bulgarian split squat", "Rear foot on a bench, controlled depth, slight forward torso.", "Reverse lunge", "Both feet on the floor."],
      ["Barbell or heavy dumbbell Bulgarian split squat (submaximal)", "Load you fully control, safeties or dumbbells you can drop.", "Dumbbell Bulgarian, lighter", "Lighter dumbbells, same shape."],
    ],
    core: [
      ["Dead bug", "Ribs down, opposite arm and leg, exhale as you reach.", "Heel taps", "One heel at a time."],
      ["Cable Pallof press", "Cable at chest height, press away without rotating.", "Dead bug", "Floor-based and gentle."],
      ["Hanging knee raise or captain's chair", "Curl pelvis up, no swinging, slow lower.", "Lying leg raise, bent knees", "On the floor, back heavy."],
      ["Cable woodchop (controlled)", "Rotate through hips and trunk together, light load, slow.", "Pallof press", "Resist rotation instead of making it."],
      ["Ab wheel rollout (knees, short range)", "Ribs down, roll only as far as your back stays flat.", "Dead bug with light dumbbell", "Floor, controlled, no wheel."],
    ],
    glute: [
      ["Glute bridge", "Ribs down, squeeze at the top.", "Small-range bridge", "Halfway, pause, down."],
      ["Dumbbell hip thrust", "Shoulders on a bench, chin tucked, lock out with glutes.", "Glute bridge", "Floor version, shorter range."],
      ["Barbell hip thrust (submaximal)", "Pad on the bar, ribs down, pause at the top.", "Dumbbell hip thrust", "Easier setup, lighter."],
      ["Cable kickback plus abduction", "Light cable, pelvis still, glute does the moving.", "Clamshell", "On the floor, no cable."],
      ["Single-leg hip thrust plus cable abduction", "One leg thrusts, then abductions. Both strict.", "Two-leg hip thrust", "Both feet down."],
    ],
    carry: [
      ["Farmer carry (dumbbells)", "Walk tall, shoulders down, grip firm.", "Tall march", "No load."],
      ["Suitcase carry", "One dumbbell, do not lean, switch sides.", "Farmer carry, lighter", "Even load."],
      ["Trap-bar farmer carry", "Heavier but still tall and breathing, short trips.", "Dumbbell farmer carry", "Lighter and simpler."],
      ["Front-rack kettlebell carry", "Bells at shoulders, ribs down, slow breathing.", "Farmer carry", "Loads by sides."],
      ["Mixed carry medley", "One rack, one suitcase, switch halfway. Posture under load.", "Farmer carry", "Simple and even."],
    ],
    calf: [
      ["Standing calf raise (machine or supported)", "Full range, pause at the top.", "Seated calf raise", "Seated and supported."],
      ["Seated calf raise", "Slow stretch and squeeze, no bouncing.", "Supported floor calf raise", "Bodyweight, wall for balance."],
      ["Leg-press calf raise", "Balls of feet on the plate, controlled range, safeties understood first.", "Standing calf raise", "Machine or supported."],
      ["Single-leg calf raise with dumbbell", "One foot, light load, strict tempo.", "Two-leg calf raise", "Both feet."],
      ["Deficit single-leg calf raise", "Step, full range, pause top and bottom.", "Two-leg deficit calf raise", "Both feet."],
    ],
    mobility: [
      ["Cat-cow and breathing", "Comfortable range, move with breath.", "Seated spinal waves", "In a chair."],
      ["90/90 hip switches", "Chest tall, knees side to side.", "Lying knee drops", "Gentle, on your back."],
      ["Goblet squat pry", "Light load, sit in, breathe, elbows nudge knees.", "Supported squat hold", "Hold a rack."],
      ["World's greatest stretch", "Lunge, rotate, reach, breathe in each shape.", "Half-kneeling hip flexor stretch", "Cushion under knee."],
      ["Cossack squat, light load", "Wide stance, sit to each side with control.", "Lateral lunge, small range", "Smaller and supported."],
    ],
  },
};

// Yoga / mobility sequences. Each variant is an ordered list of blocks;
// longer sessions take more blocks and hold them longer, they do not just
// stretch the same list. [name, cues, lowImpactName, lowImpactCues]
const YOGA_SEQUENCES = {
  spine: [
    ["Cat-cow waves", "Hands and knees, breath leads, spine follows.", "Seated spinal waves", "In a chair, hands on knees."],
    ["Thread the needle", "One arm under, shoulder rests down, breathe into the upper back.", "Seated twist", "Chair twist, tall spine, gentle."],
    ["Sphinx or low cobra", "Elbows under shoulders or slightly ahead, legs long, easy breath.", "Prone breathing on forearms", "Forehead on hands if that is kinder."],
    ["Downward dog to plank waves", "Shift forward and back slowly, knees bent as much as you like.", "Wall downward dog", "Hands on a wall, hips back, long spine."],
    ["Low lunge with rotation", "Cushion under knee, rotate toward the front leg, reach up.", "Half-kneeling hip flexor stretch", "No rotation, just the hip stretch."],
    ["Supine twist", "Knees fall to one side, shoulders heavy, long exhales.", "Lying knee drops", "Small drops side to side."],
    ["Legs up the wall or on a chair", "Completely supported, slow nasal breathing.", "Lying with calves on a chair", "Same rest, easier setup."],
  ],
  hips: [
    ["90/90 hip switches", "Knees side to side, hands behind you if needed.", "Lying knee drops", "On your back, gentle."],
    ["Half-kneeling hip flexor stretch", "Tuck tailbone slightly, squeeze the back glute, breathe.", "Standing hip flexor stretch with support", "Hand on a wall, small step back."],
    ["Figure-four stretch", "Ankle over knee, draw legs in only to a mild stretch.", "Seated figure-four", "In a chair, lean forward a little."],
    ["Frog or wide-knee child's pose", "Cushions everywhere, mild sensation only, long breaths.", "Wide-knee child's pose on cushions", "Fully supported, no forcing."],
    ["Pigeon or reclined pigeon", "Reclined version is equally valid. Hips level, breathe.", "Reclined pigeon", "On your back, you control the range."],
    ["Glute bridge with breath", "Lift on an exhale, lower slowly, hips wake up after stretching.", "Small-range bridge", "Halfway up, slow."],
    ["Supine twist and rest", "Knees to one side, then flat rest with slow breathing.", "Lying rest with knees bent", "Feet flat, hands on belly."],
  ],
  balance: [
    ["Supported tandem stand", "Heel to toe near a wall, fingertips light, eyes steady.", "Supported standing weight shifts", "Hold a counter, shift weight side to side."],
    ["Tree pose with wall nearby", "Foot to calf or thigh, never the knee. Wall within reach is smart, not cheating.", "Supported tree, toes on floor", "Kickstand foot, hand on wall."],
    ["Warrior III at a chair", "Hands on chair back, one leg reaches back, hips level.", "Supported hip hinge hold", "Both feet down, hinge and hold."],
    ["Half moon at a wall", "Back to wall, hand on a block or chair, open the chest.", "Triangle pose with chair", "Hand on chair, both feet down."],
    ["Eagle arms and legs (or arms only)", "Wrap what wraps comfortably, sit a little, breathe.", "Eagle arms seated", "Chair version, shoulders only."],
    ["Single-leg stand, eyes moving", "Near a wall, turn your head slowly. Balance is a skill you practise, not a test you pass.", "Supported single-leg stand", "Fingertips on wall throughout."],
    ["Standing breathing reset", "Both feet down, slow breaths, notice the steadiness.", "Seated breathing", "Chair, feet flat."],
  ],
  strength: [
    ["Chair pose (utkatasana) holds", "Hips back and down a little, arms up or at chest, breathe.", "Sit-to-stand slow reps", "Real chair, slow and controlled."],
    ["Warrior II to reverse warrior flow", "Strong legs, long spine, move with breath.", "Warrior II with chair support", "Hand on chair, shorter stance."],
    ["Plank to side plank (knees welcome)", "Straight line, knees down any time, quality over duration.", "Wall plank", "Hands on wall, straight line."],
    ["Boat pose practice", "Shins parallel or feet down, chest lifted, smile optional.", "Seated knee lifts", "Hands behind you, lift one foot at a time."],
    ["Bridge with leg lifts", "Hips level as one foot lifts, slow.", "Plain glute bridge", "Both feet down."],
    ["Locust or prone lifts", "Lift chest and legs a little, long neck, breathe.", "Prone arm lifts", "Forehead down, lift arms only."],
    ["Child's pose and breathing", "Cushions as needed, long exhales.", "Lying rest", "Knees bent, hands on belly."],
  ],
  restore: [
    ["Supported child's pose", "Cushion under chest, arms wherever they land.", "Lying rest with knees bent", "Feet flat, fully supported."],
    ["Reclined butterfly on cushions", "Soles together, knees supported, no stretch-chasing.", "Lying with calves on a chair", "Legs supported, hips neutral."],
    ["Legs up the wall", "Hips near wall or calves on chair, slow nasal breathing.", "Calves on a chair", "Same rest, easier."],
    ["Supported side-lying rest", "Cushion between knees, top arm long, breathe into ribs.", "Lying rest", "Flat and supported."],
    ["Supine twist, fully supported", "Cushions under knees, mild rotation only.", "Lying knee drops", "Tiny drops, slow."],
    ["Body-scan breathing", "Slow breaths, attention travels head to toes. Nothing to achieve.", "Seated breathing", "Chair, feet flat."],
    ["Seated closing breaths", "Sit tall, three slow breaths, done.", "Lying closing breaths", "Stay down if you prefer."],
  ],
};

// Dance blocks: [name, cues, lowImpactName, lowImpactCues]
const DANCE_BLOCKS = [
  ["Groove basics (step-touch, grapevine)", "Big easy steps on the beat, arms loose. Pick music you love; that is the equipment.", "Seated or supported groove", "Step-touch holding a chair, or seated with full arms."],
  ["Choreography block: learn an 8-count", "Learn it slow, loop it, then at song speed. Mistakes are part of the session.", "Low-impact choreography", "Same 8-count, no jumps or turns, march the transitions."],
  ["Footwork and rhythm drills", "Heel digs, step-taps, direction changes on the phrase.", "March-and-tap rhythm drills", "Feet stay close to the floor, tempo from the music."],
  ["Full-song run-throughs", "Dance the whole song, perform it a little. Effort comes from commitment, not impact.", "Full-song low-impact run-through", "Mark the jumps, keep the arms and the attitude."],
  ["Freestyle songs", "No choreography. Move how the song says, keep one foot in contact if joints prefer.", "Freestyle, feet grounded", "Groove in place, big upper body."],
  ["Turns and travelling (clear your space first)", "Spotting a fixed point helps. Only as much turning as feels good.", "Direction changes without turns", "Face new walls by stepping, not spinning."],
  ["Cool groove and stretch to music", "Slower song, reach and sway, breathe.", "Seated sway and stretch", "Chair, music still on."],
];

const STOP_RULES_BASE = [
  "Stop the session and get medical help promptly for chest pain or pressure, severe or unusual breathlessness, fainting, or dizziness.",
  "Stop an exercise for sharp pain, pain that changes how you move, or pain that keeps rising set to set. Muscle effort is fine; joint pain is information.",
  "Mild discomfort that eases as you warm up and is gone within a day is common; pain that lingers, worsens, or worries you deserves a qualified clinician, not a tougher plan.",
  "You may always do less: fewer sets, lighter load, shorter range, or stop early. A shorter session still counts.",
];

const STOP_RULES_BY_MODALITY = {
  "Zone 2 Running": "Walk any interval that stops feeling controlled. Calf, shin, knee, or foot pain that changes your stride ends the running for today.",
  "Rucking and Walks": "Drop the pack load or leave the pack at home if shoulders, back, or feet complain. Blisters and hot spots are a stop-and-fix, not a push-through.",
  "Cycling Base": "Numb hands, knee pain, or saddle pain mean adjust the bike or stop. Outdoors: helmet, lights, and roads you trust; when in doubt, ride indoors.",
  "Swimming": "Swim where there is a lifeguard or a buddy, stay in depths you are comfortable in, and get out if you feel dizzy, chilled, or breathless beyond the effort. Never breath-hold train alone.",
  "Intervals": "Intervals end when form goes, not when the clock says. Dizziness or nausea means the session is done.",
  "Dance Cardio": "Clear the floor first. Dizziness from turns, or ankle or knee pain, means mark it low-impact or stop.",
  "Mobility and Yoga": "No pose should pinch, tingle, or shoot pain anywhere. Come out slowly and use the supported version.",
  "Strength": "Set safeties before barbell work and never lift a load you might miss. A rep you have to twist or bounce to finish was one rep too many.",
  "Full Body Basics": "Every rep should look like the first one. When it stops looking like that, the set is over.",
};

const EQUIPMENT_NOTES = {
  "Strength": {
    none: "Bodyweight only: a floor, a chair, a doorframe, and household items for carries.",
    home: "Home dumbbells (and a chair or sofa). If your heaviest dumbbell gets easy, slow the tempo before you buy anything.",
    gym: "Full gym. Every barbell lift is submaximal with safeties set; machines are always an acceptable swap.",
  },
  "Full Body Basics": {
    none: "Bodyweight only: floor, chair, doorframe.",
    home: "Light home dumbbells and a chair.",
    gym: "Gym basics: machines, cables, and dumbbells. Nothing maximal.",
  },
  "Zone 2 Running": {
    none: "Outdoors in shoes that fit. No watch or heart-rate monitor needed; effort is by feel and breathing.",
    home: "Outdoors (dumbbells do not help here, and that is fine). Effort by feel and breathing.",
    gym: "Outdoors or treadmill. On a treadmill use a slight incline and the same efforts; hold rails only to get on and off.",
  },
  "Rucking and Walks": {
    none: "Walking shoes; a backpack with a little household load only when the session says so and it feels good.",
    home: "Walking shoes and a backpack. A dumbbell wrapped in a towel works as pack load, kept high and close.",
    gym: "Outdoors preferred; treadmill incline walking is the indoor version, no rail-holding.",
  },
  "Cycling Base": {
    none: "This needs a bicycle or a stationary bike; your other answers say no equipment, so use a borrowed, shared, or outdoor bike, or swap this block for walking.",
    home: "This needs a bicycle or stationary bike; dumbbells are not used. Outdoor, trainer, or spin bike all work.",
    gym: "Gym bike, spin bike, or your own bicycle. Set saddle height so knees stay slightly bent.",
  },
  "Swimming": {
    none: "This needs pool access and goggles. No other equipment; a kickboard or pull buoy is optional where mentioned.",
    home: "This needs pool access and goggles; home dumbbells stay home.",
    gym: "Pool and goggles; kickboard or pull buoy optional where mentioned.",
  },
  "Intervals": {
    none: "Bodyweight, a floor, and a chair or step. No jumping is required anywhere.",
    home: "Dumbbells and bodyweight. Loads stay light enough that form never breaks.",
    gym: "Bike, rower, dumbbells, or bodyweight. The machine options are the kindest to joints.",
  },
  "Dance Cardio": {
    none: "Music you love and a clear patch of floor. That is genuinely all.",
    home: "Music and floor space; dumbbells not needed.",
    gym: "A studio corner, a class, or your living room. Music is the equipment.",
  },
  "Mobility and Yoga": {
    none: "A mat or carpet, cushions, and a chair. Props are intelligence, not weakness.",
    home: "Mat, cushions, chair. Dumbbells mostly watch.",
    gym: "Mat, blocks, bolster, strap if the gym has them.",
  },
};

/* ---- sessions.mjs ---- */
// Deterministic session programming.
//
// Inputs: modality, the buyer's answers, where the week sits in its
// 4-week block, which training day of the week this is, and how many
// times this modality has already appeared in the year ("occurrence").
// Same inputs always produce the identical session; there is no random
// number generator anywhere in the core.
//
// Design rules (also in docs/SESSION_LIBRARY.md):
//  - Time budgets add up exactly: warmup + main + cooldown = session
//    minutes, and main item minutes sum to the main budget.
//  - Length changes structure, not just duration: 20 min is fewer
//    exercises / one interval set, 60 min adds accessories, a third
//    block, or longer sequences.
//  - Weeks 1-3 of a block progress a little (a rep, 30 seconds more
//    work per interval cycle, longer holds). Week 4 deloads: same
//    minutes, fewer sets / shorter work / lower RPE, more rest.
//  - Level changes the exercises and the effort caps. Zero-level running
//    is walk-run; zero-level HIIT is gentle intervals with full recovery
//    and no jumping. Nothing in this file tests a maximum, prescribes
//    loads in kilos, or promises any outcome. Effort is RPE-capped.
//  - Training days have roles (A / B / C / Easy / Support) so a 5-day
//    week is not five hard days: hard days are separated by easy ones.
//  - Pain limitations force the low-impact version of every main item.


const TIME_BUDGETS = {
  10: { warmup: 2, main: 6, cooldown: 2 },
  20: { warmup: 3, main: 14, cooldown: 3 },
  40: { warmup: 5, main: 30, cooldown: 5 },
  60: { warmup: 8, main: 44, cooldown: 8 },
};

// Role per training day, by days per week. 0=A 1=B 2=C 3=Easy 4=Support.
// Day patterns are Mon/Thu, Mon/Wed/Fri, Mon/Tue/Thu/Sat, Mon/Tue/Wed/Fri/Sat,
// so Easy/Support land on the consecutive days.
const ROLES_BY_DAYS = {
  2: [0, 1],
  3: [0, 1, 2],
  4: [0, 3, 1, 2],
  5: [0, 3, 1, 2, 4],
};
const ROLE_NAMES = ["A", "B", "C", "Easy", "Support"];

const item = (name, minutes, prescription, cues, swapName, swapCues, swapPrescription) =>
  ({ name, minutes, prescription, cues, swapName, swapCues, swapPrescription });

const fromPool = (entry, minutes, prescription) =>
  item(entry[0], minutes, prescription, entry[1], entry[2], entry[3]);

function fmtWork(min) {
  if (min < 1) return `${Math.round(min * 60)} seconds`;
  if (Number.isInteger(min)) return `${min} min`;
  return `${Math.floor(min)} min ${Math.round((min % 1) * 60)} sec`;
}

/* ---------------- warmup / cooldown ---------------- */

const WARMUPS = {
  strength: ["easy walk, march, or bike, gradually warmer", "joint circles and easy bodyweight squats or hinges", "one light practice set of the first exercise"],
  cardio: ["very easy version of today's movement", "gradually build to an easy, chatty effort", "a few short, relaxed pickups of 15-20 seconds (skip these on easy and deload days)"],
  swim: ["easy swimming in any stroke, or water walking", "easy lengths with long exhales into the water", "a few relaxed drill lengths"],
  yoga: ["arrive: slow nasal breathing, lying or seated", "gentle joint movements: neck, shoulders, wrists, hips", "easy cat-cow or spinal waves"],
  dance: ["easy groove to a mid-tempo song", "joint circles and easy step-touches", "mark today's steps at half energy"],
};
const COOLDOWNS = {
  strength: ["easy walk and slow breathing", "gentle stretches for the muscles you used, mild sensation only", "lie or sit and breathe slowly; note what you did"],
  cardio: ["very easy movement until breathing is normal", "calf, hip flexor, and hamstring stretches, mild only", "slow breathing; note how it felt"],
  swim: ["easy lengths in your most relaxed stroke", "water walking and shoulder rolls", "slow breathing at the wall"],
  yoga: ["supported rest, completely comfortable", "slow nasal breathing, longer exhales", "sit up slowly; three closing breaths"],
  dance: ["slow song, easy sway and reach", "gentle calf, hip, and shoulder stretches", "slow breathing; favourite song can stay on"],
};
function warmupKind(modality) {
  if (modality === "Strength" || modality === "Full Body Basics" || modality === "Intervals") return "strength";
  if (modality === "Swimming") return "swim";
  if (modality === "Mobility and Yoga") return "yoga";
  if (modality === "Dance Cardio") return "dance";
  return "cardio";
}
function timedStrings(texts, minutes) {
  const splits = { 2: [2], 3: [2, 1], 5: [3, 2], 8: [4, 2, 2] }[minutes] || [minutes];
  return splits.map((m, i) => `${m} min — ${texts[i]}`);
}

/* ---------------- strength ---------------- */

const STRENGTH_PATTERNS = [
  ["squat", "push", "hinge", "pull", "core", "calf"],       // A
  ["hinge", "pull", "single", "push", "glute", "carry"],   // B
  ["single", "push", "squat", "pull", "core", "carry"],    // C
  ["mobility", "glute", "core", "calf", "carry", "mobility"], // Easy
  ["mobility", "core", "glute", "calf", "mobility", "carry"], // Support
];
const MAIN_PATTERNS = new Set(["squat", "hinge", "push", "pull", "single"]);
const LEVEL_WINDOW = { zero: [0, 1], base: [2, 3], experienced: [3, 4] };

function strengthPrescription({ pattern, level, week, deload, length, occurrence, easy, minutes }) {
  const setsBase = { zero: { 20: 2, 40: 2, 60: 3 }, base: { 20: 2, 40: 3, 60: 3 }, experienced: { 20: 3, 40: 3, 60: 4 } }[level][length];
  let sets = MAIN_PATTERNS.has(pattern) ? setsBase
    : ["core", "carry", "mobility"].includes(pattern) ? ({ 20: 2, 40: 3, 60: 3 })[length]
    : Math.max(2, setsBase - 1);
  // Deload/easy cuts the main lifts; accessories keep their sets and
  // simply go lighter, with the block minutes absorbing the extra rest.
  if ((deload || easy) && MAIN_PATTERNS.has(pattern)) sets = Math.max(1, sets - 1);
  const rpe = deload || easy ? "RPE 4-5/10" : { zero: "RPE 5-6/10", base: "RPE 6-7/10", experienced: "RPE 7-8/10 at most" }[level];
  const rest = length === 20 ? "60-90 seconds" : "90 seconds to 2 minutes";
  if (["core", "carry", "mobility"].includes(pattern)) {
    const secs = deload || easy ? 30 : 30 + (week - 1) * 10;
    return `${sets} rounds of ${secs} seconds (per side where it applies) at ${rpe}, inside this ${minutes} minute block; rest and breathe between rounds, gentle mobility welcome.`;
  }
  const low = { zero: 6, base: 8, experienced: MAIN_PATTERNS.has(pattern) ? 5 : 8 }[level];
  const bump = deload || easy ? 0 : week - 1; // +1 rep in week 2, +2 in week 3
  const reps = `${low + bump}-${low + 2 + bump}`;
  const stepUp = occurrence > 0 && !deload && week === 1
    ? " If last block's reps were all clean, take the smallest step up available (a little load, slower tempo, or one more rep)."
    : "";
  const deloadNote = deload ? " Deload: lighter than feels necessary, extra rest, leave feeling fresh." : "";
  return `${sets} set${sets === 1 ? "" : "s"} of ${reps} reps at ${rpe} (about ${level === "experienced" && !deload ? "2-3" : "3-4"} good reps left in the tank), rest ${rest} between sets; the ${minutes} minutes include setup and rests.${stepUp}${deloadNote}`;
}

function strengthMain(ctx) {
  const { answers, week, deload, role, occurrence, length } = ctx;
  const easy = role >= 3;
  const count = { 20: 4, 40: 5, 60: 6 }[length];
  const minutes = { 20: [4, 4, 3, 3], 40: [7, 7, 6, 5, 5], 60: [9, 9, 8, 7, 6, 5] }[length];
  const patterns = STRENGTH_PATTERNS[role].slice(0, count);
  const seen = {};
  return patterns.map((pattern, i) => {
    const pool = STRENGTH_POOLS[answers.equipment][pattern];
    const win = LEVEL_WINDOW[answers.level];
    seen[pattern] = (seen[pattern] || 0) + 1;
    // A/B/C pick different exercises for shared patterns; later blocks
    // flip within the level window. Easy/Support stay at the kind end.
    let offset = easy ? 0 : ((role === 0 ? 0 : 1) + occurrence) % 2;
    if (seen[pattern] > 1) offset = 1 - offset;
    const entry = pool[win[offset]];
    return fromPool(entry, minutes[i],
      strengthPrescription({ pattern, level: answers.level, week, deload, length, occurrence, easy, minutes: minutes[i] }));
  });
}

/* ---------------- cardio (running, walking, cycling, swimming) ---------------- */

// Work minutes inside each 4-minute interval cycle, by level and block week.
const INTERVAL_WORK = {
  zero: [1, 1.5, 2, 1],
  base: [1.5, 2, 2.5, 1],
  experienced: [2, 2.5, 3, 1.5],
};
const INTERVAL_RPE = { zero: "RPE 6/10", base: "RPE 7/10", experienced: "RPE 7-8/10 at most" };

const CARDIO = {
  "Zone 2 Running": {
    easy: "easy running or run-walk", walk: "brisk walking",
    work: "running", recover: "easy jogging or walking",
    steadyName: "Zone 2 steady running",
    steadyCues: "Conversational: full sentences out loud. If you cannot, slow down or walk a minute. Slow is the point of this session.",
    intervalName: "Controlled running intervals",
    intervalCues: "Fast but tidy: tall posture, quick light steps, never sprinting. The last interval should look like the first.",
    qualityName: "Comfortably hard running (tempo-style)",
    qualityCues: "Short phrases only, still controlled. Hills are welcome if your route has them; shorten your stride uphill.",
    swap: ["Brisk walking intervals", "Same clock, walking: brisk for the work parts, easy for the recovery. No running impact at all."],
    steadySwap: ["Brisk walking", "Walk with purpose, arms swinging, conversational effort."],
  },
  "Rucking and Walks": {
    easy: "easy walking", walk: "easy walking",
    work: "brisk walking (or uphill)", recover: "easy walking",
    steadyName: "Steady walk",
    steadyCues: "Purposeful but conversational. Posture tall, arms swinging, route you enjoy.",
    intervalName: "Brisk walking intervals",
    intervalCues: "Brisk means short phrases, not gasping. Hills or stairs are scenery with a bonus, never a penalty.",
    qualityName: "Ruck or hill walk",
    qualityCues: "Light pack kept high and close, or a hilly route without a pack. You should be able to stand tall the whole way; if you are leaning and straining, it is too much load.",
    swap: ["Easy walking intervals", "Same clock at an easy-moderate effort, flat route, no pack."],
    steadySwap: ["Easy walking, flat route", "No pack, comfortable pace, benches allowed."],
  },
  "Cycling Base": {
    easy: "easy spinning", walk: "easy spinning",
    work: "harder pedalling", recover: "easy spinning",
    steadyName: "Steady base ride",
    steadyCues: "Conversational effort, comfortable cadence (most people like 80-95 rpm, but comfort wins). Change hand positions now and then.",
    intervalName: "Cycling intervals",
    intervalCues: "Build into each interval, smooth pedal stroke, stay seated unless standing feels good on your knees.",
    qualityName: "Hill or big-gear strength riding",
    qualityCues: "Moderate gear, slightly slower cadence, controlled effort. Knee pain means an easier gear immediately.",
    swap: ["Easy spinning intervals", "Same clock, light gear, gentle pickups only."],
    steadySwap: ["Easy spinning", "Light gear, conversational, stop and stretch if you like."],
  },
  "Swimming": {
    easy: "easy swimming", walk: "easy swimming or water walking",
    work: "steady swimming", recover: "easy swimming or rest at the wall",
    steadyName: "Steady easy swimming",
    steadyCues: "Any stroke, long exhales into the water, rest at the wall whenever you like. Time in the water is the metric, not distance.",
    intervalName: "Swim intervals with wall rest",
    intervalCues: "Swim the work part at a controlled effort, then genuinely rest. Goggles up, breathing normal before the next one.",
    qualityName: "Technique and drill swimming",
    qualityCues: "Drills you know (catch-up, fingertip drag, side kicking) mixed with easy full stroke. Slow and precise beats fast and splashy.",
    swap: ["Water walking and easy lengths", "Walk in chest-deep water or swim very easy lengths with full rests."],
    steadySwap: ["Water walking and easy lengths", "Chest-deep water walking, easy lengths, rests whenever."],
  },
};

function intervalMain(ctx, cfg, { name, cues, workLabel, rpe, workScale = 0 }) {
  const { answers, week, deload, occurrence, length } = ctx;
  const [lead, setMin, finish] = { 20: [3, 8, 3], 40: [5, 20, 5], 60: [6, 32, 6] }[length];
  let work = INTERVAL_WORK[answers.level][week - 1] + workScale;
  // Later blocks of the same modality: +30 sec work per cycle, once, capped.
  if (occurrence > 0 && !deload) work = Math.min(3, work + 0.5);
  work = Math.max(0.5, Math.min(3.5, work));
  const cycles = setMin / 4;
  const effort = deload ? "RPE 5/10" : rpe;
  return [
    item(`Build in: ${cfg.easy}`, lead,
      `${lead} min gradually building to an easy, conversational effort (RPE 3-4/10).`,
      "Start easier than feels necessary.", cfg.steadySwap[0], cfg.steadySwap[1],
      `${lead} min easy (RPE 3/10).`),
    item(name, setMin,
      `${cycles} rounds of ${fmtWork(work)} ${workLabel} at ${effort} + ${fmtWork(4 - work)} ${cfg.recover}.${deload ? " Deload week: this should feel almost too easy." : ""}`,
      cues, cfg.swap[0], cfg.swap[1],
      `${cycles} rounds of ${fmtWork(work)} gentle pickup at RPE 4-5/10 + ${fmtWork(4 - work)} very easy. Low impact throughout.`),
    item(`Settle: ${cfg.easy}`, finish,
      `${finish} min easy (RPE 3/10), breathing back to normal.`,
      "Finish feeling like you could do a little more.", cfg.steadySwap[0], cfg.steadySwap[1],
      `${finish} min very easy.`),
  ];
}

function steadyMain(ctx, cfg, { name, cues, rpe = "RPE 3-4/10", note = "" }) {
  const parts = { 20: [7, 7], 40: [10, 10, 10], 60: [11, 11, 11, 11] }[ctx.length];
  const checks = [
    "Settle in: posture tall, breathing easy.",
    "Check in: still conversational? Shoulders down, jaw unclenched.",
    "Hold the effort, not the speed. Drifting slower at the same effort is normal.",
    "Last part: finish tidy, a little in reserve.",
  ];
  return parts.map((m, i) => item(
    parts.length > 1 ? `${name}, part ${i + 1} of ${parts.length}` : name, m,
    `${m} min at ${rpe}.${note}`,
    `${cues} ${checks[i]}`,
    cfg.steadySwap[0], cfg.steadySwap[1],
    `${m} min at RPE 3/10, low impact, rests allowed.`));
}

function cardioMain(ctx) {
  const { modality, answers, role, deload, week, occurrence } = ctx;
  const cfg = CARDIO[modality];
  const level = answers.level;

  // Zero-level running is walk-run on every training day, full stop.
  if (modality === "Zone 2 Running" && level === "zero") {
    if (role >= 3) {
      return steadyMain(ctx, cfg, {
        name: "Easy walk (running shoes optional)",
        cues: "Walking is training. This day builds the habit and the legs without impact.",
      });
    }
    return intervalMain(ctx, cfg, {
      name: role === 1 ? "Walk-run, gentler day" : "Walk-run intervals",
      cues: "Run means an easy jog you could smile through. Walk breaks are planned, not earned. If a jog stops feeling controlled, walk it and carry on.",
      workLabel: "easy jogging", rpe: "RPE 5-6/10",
      workScale: role === 1 ? -0.5 : 0,
    });
  }

  // Zero level elsewhere: easy base plus short, friendly pickups.
  if (level === "zero" && role !== 0) {
    return steadyMain(ctx, cfg, {
      name: cfg.steadyName, cues: cfg.steadyCues,
      note: deload ? " Deload: easiest version of this." : "",
    });
  }
  if (role >= 3) {
    return steadyMain(ctx, cfg, {
      name: role === 4 ? `Very easy ${cfg.easy} and mobility pauses` : `Easy ${cfg.easy}`,
      cues: `${cfg.steadyCues} Easy days are where fitness actually consolidates; keep this one honestly easy.`,
      rpe: "RPE 3/10",
      note: role === 4 ? " Pause every part for a minute of gentle mobility if you like." : "",
    });
  }
  if (role === 1) {
    return steadyMain(ctx, cfg, {
      name: cfg.steadyName, cues: cfg.steadyCues,
      note: deload ? " Deload week: same time, easier effort."
        : week === 3 ? " Week 3: same effort, notice if the same route feels a touch easier." : "",
    });
  }
  if (role === 2 && level !== "zero") {
    // Quality day: tempo / hills / ruck / technique, as longer blocks.
    const [lead, setMin, finish] = { 20: [3, 8, 3], 40: [5, 20, 5], 60: [6, 32, 6] }[ctx.length];
    const block = setMin / 2;
    const rpe = deload ? "RPE 4-5/10" : modality === "Swimming" ? "RPE 4-5/10" : "RPE 6-7/10";
    const ruckNote = modality === "Rucking and Walks"
      ? (level === "experienced" ? " Pack load you can carry tall for the whole session; add load only in small steps between blocks, never within a week."
        : " Start with a light pack or none; hills alone are plenty.")
      : "";
    return [
      item(`Build in: ${cfg.easy}`, lead, `${lead} min easy (RPE 3-4/10).`,
        "Start easier than feels necessary.", cfg.steadySwap[0], cfg.steadySwap[1], `${lead} min easy.`),
      item(`${cfg.qualityName}, block 1`, block,
        `${block} min at ${rpe}.${ruckNote}${deload ? " Deload: keep it gentle." : ""}`,
        cfg.qualityCues, cfg.swap[0], cfg.swap[1], `${block} min easy-moderate, low impact (RPE 4/10).`),
      item(`${cfg.qualityName}, block 2`, block,
        `${block} min at ${rpe}${week === 3 && !deload ? ", last 2 minutes a shade stronger if everything feels good" : ""}.`,
        cfg.qualityCues, cfg.swap[0], cfg.swap[1], `${block} min easy-moderate, low impact (RPE 4/10).`),
      item(`Settle: ${cfg.easy}`, finish, `${finish} min easy (RPE 3/10).`,
        "Finish with something in reserve.", cfg.steadySwap[0], cfg.steadySwap[1], `${finish} min very easy.`),
    ];
  }
  return intervalMain(ctx, cfg, {
    name: cfg.intervalName, cues: cfg.intervalCues,
    workLabel: cfg.work, rpe: INTERVAL_RPE[level],
  });
}

/* ---------------- HIIT / intervals ---------------- */

const HIIT_PAIRS = {
  none: [
    ["Sit-to-stand + counter push-up", "Stand up briskly, sit with control; push-ups at a counter. Crisp, never frantic.", "Chair sit-to-stand, slow + wall push-up", "Slow reps, full rests."],
    ["Step-touch + glute bridge", "Quick light step-touches, then bridges with a squeeze.", "March in place + glute bridge", "Gentle march, no hurry."],
    ["Reverse lunge (supported) + doorframe row", "Hand on a chair, controlled lunges; rows with a squeeze.", "Supported split squat + doorframe row", "Feet stay put."],
    ["March with knee lifts + dead bug", "Tall march, then slow dead bugs. Heart up, then control.", "Easy march + heel taps", "Gentle throughout."],
  ],
  home: [
    ["Goblet squat + floor press (light dumbbells)", "Light load, perfect reps, brisk but tidy.", "Chair sit-to-stand + wall push-up", "No load, slow."],
    ["Dumbbell deadlift + farmer march", "Hinge with a flat back, then march tall holding the dumbbells.", "Glute bridge + tall march", "Floor and posture."],
    ["Split squat + one-arm row", "One side then the other; support hand welcome.", "Supported split squat + doorframe row", "Supported and light."],
    ["Dumbbell carry + dead bug", "Carry tall around your space, then slow core work.", "Tall march + heel taps", "No load."],
  ],
  gym: [
    ["Bike or rower pickups + goblet squat", "Machine effort is kind to joints; squats stay crisp.", "Easy bike + chair sit-to-stand", "Light gear, slow squats."],
    ["Sled push (light) or incline walk + cable row", "Sled only if you know it and it is light; incline walking is equally valid.", "Incline walk, easy + seated row", "Walking and supported rowing."],
    ["Kettlebell deadlift + farmer carry", "Hinge, do not swing, unless swings are already a coached skill for you.", "Glute bridge + tall march", "Floor-based."],
    ["Bike pickups + dead bug", "Heart up on the bike, control on the floor.", "Easy bike + heel taps", "Gentle throughout."],
  ],
};

function hiitMain(ctx) {
  const { answers, role, week, deload, length, occurrence } = ctx;
  const level = answers.level;
  const easy = role >= 3;
  // Work/rest inside 2-minute cycles. Zero level gets full recovery.
  const workSec = easy || deload ? 30
    : { zero: 30 + (week - 1) * 5, base: 40 + (week - 1) * 5, experienced: 45 + (week - 1) * 5 }[level];
  const rpe = easy || deload ? "RPE 4-5/10"
    : { zero: "RPE 5-6/10", base: "RPE 7/10", experienced: "RPE 7-8/10 at most" }[level];
  const layout = {
    20: [6, 2, 6],
    40: [8, 2, 8, 2, 6, 4],
    60: [10, 2, 10, 2, 10, 2, 8],
  }[length];
  const pairs = HIIT_PAIRS[answers.equipment];
  let blockNo = 0;
  return layout.map((m, i) => {
    if (m === 2) {
      return item("Reset: walk and breathe", 2,
        "2 min easy walking and slow breathing. Start the next block only when breathing is back to normal.",
        "Recovery is part of the training, not a break from it.",
        "Sit and breathe", "Seated slow breathing is fine.", "2 min seated breathing.");
    }
    const isLast = i === layout.length - 1 && length !== 20;
    const pair = pairs[(role + blockNo + occurrence) % pairs.length];
    blockNo += 1;
    if (isLast) {
      return item("Core and carry finisher (calm, not a burnout)", m,
        `${m} min rotating dead bugs, side planks (knees welcome), and a tall carry or march, about 40 seconds each with easy transitions, at RPE 5/10.`,
        "Finish organised, not flattened.",
        "Heel taps and supported march", "Floor core and gentle march.",
        `${m} min gentle floor core and marching, rests whenever.`);
    }
    const cycles = m / 2;
    return item(pair[0], m,
      `${cycles} rounds of ${workSec} seconds work at ${rpe} (alternate the two movements each round) + ${120 - workSec} seconds easy walking and breathing.${level === "zero" ? " Full recovery every round; no jumping anywhere in this session." : ""}${deload ? " Deload: shorter work, longer rest, leave fresh." : ""}`,
      pair[1], pair[2], pair[3],
      `${cycles} rounds of 30 seconds gentle work at RPE 4-5/10 + 90 seconds rest. Low impact throughout.`);
  });
}

/* ---------------- yoga and dance ---------------- */

function yogaMain(ctx) {
  const { role, deload, week, length, answers } = ctx;
  const seqName = deload ? (role % 2 ? "spine" : "restore")
    : ["spine", "hips", "strength", "balance", "restore"][role];
  const seq = YOGA_SEQUENCES[seqName];
  const minutes = { 20: [4, 4, 3, 3], 40: [5, 5, 5, 5, 5, 5], 60: [7, 7, 6, 6, 6, 6, 6] }[length];
  const breaths = deload ? 5 : 4 + week; // holds lengthen across the block
  const levelNote = {
    zero: "Supported version by default; cushions and a chair nearby.",
    base: "Props whenever they make the shape cleaner.",
    experienced: "Add the harder variation only while breathing stays slow.",
  }[answers.level];
  return minutes.map((m, i) => {
    const e = seq[i === minutes.length - 1 ? seq.length - 1 : i];
    return fromPool(e, m,
      `About ${m} min: move in slowly, hold each side for roughly ${breaths} slow breaths, come out slower than you went in. Mild sensation only. ${levelNote}`);
  });
}

function danceMain(ctx) {
  const { role, deload, week, length, answers, occurrence } = ctx;
  const minutes = { 20: [5, 5, 4], 40: [8, 8, 7, 7], 60: [9, 9, 9, 9, 8] }[length];
  const phase = deload ? "Deload: favourite songs only, mark it easy, sing along if you like."
    : ["Week 1: learn it slow, loop small pieces.",
       "Week 2: link the pieces, fewer pauses.",
       "Week 3: full songs, perform it a little."][week - 1] || "";
  const levelNote = {
    zero: "Low-impact by default: one foot stays in contact with the floor, turns are optional.",
    base: "Impact only where it feels good; mark anything that does not.",
    experienced: "Full energy welcome, technique still tidy, RPE 8/10 at most.",
  }[answers.level];
  const order = role >= 3 ? [0, 4, 6, 2, 4] : [0, 1, 2, 3, 5];
  return minutes.map((m, i) => {
    const e = DANCE_BLOCKS[order[(i + (role === 2 ? 1 : 0)) % order.length] % DANCE_BLOCKS.length];
    return fromPool(e, m,
      `About ${m} min (roughly ${Math.max(1, Math.round(m / 3.5))} songs) at ${deload || role >= 3 ? "RPE 3-5/10" : "RPE 5-7/10"}. ${phase} ${levelNote}${occurrence > 0 && i === 1 ? " New block, new playlist or style if you fancy it." : ""}`);
  });
}

/* ---------------- life weeks and benchmarks ---------------- */

const LIFE_MAINS = {
  "Strength": [
    [["Chair sit-to-stand", "Slow, controlled, hands allowed.", "Supported sit-to-stand", "Hold a counter."],
     ["Wall push-up + glute bridge", "Alternate a few of each, easy breathing.", "Wall push-up, feet close", "Easier angle."]],
    [["Glute bridge", "Squeeze at the top, slow lower.", "Small-range bridge", "Halfway up."],
     ["Dead bug or heel taps", "Slow, ribs down, exhale as you move.", "Heel taps", "One heel at a time."]],
  ],
  "Mobility and Yoga": [
    [["Cat-cow and child's pose", "Breath leads, cushions welcome.", "Seated spinal waves", "In a chair."],
     ["Supine twist and breathing", "Mild rotation, long exhales.", "Lying knee drops", "Tiny drops."]],
    [["90/90 hip switches", "Gentle, hands behind you.", "Lying knee drops", "On your back."],
     ["Legs on a chair, slow breathing", "Completely supported rest.", "Lying rest", "Knees bent, feet flat."]],
  ],
};
function lifeMain(ctx) {
  const { modality, dayIndex } = ctx;
  const specific = LIFE_MAINS[modality] || LIFE_MAINS[modality === "Full Body Basics" ? "Strength" : "Mobility and Yoga"];
  const cardioLife = {
    "Zone 2 Running": ["Easy walk outside", "Shoes on, door open, that is the session. No running required this week."],
    "Rucking and Walks": ["Easy walk, no pack", "The shortest loop you like."],
    "Cycling Base": ["Easy spin or walk", "Lightest gear, or just walk if the bike is a faff today."],
    "Swimming": ["Easy lengths or a walk", "If getting to the pool is the hard part this week, walk instead and count it."],
    "Intervals": ["Gentle march and mobility", "No intervals this week. Movement snacks count."],
    "Dance Cardio": ["Two favourite songs", "Groove in the kitchen. That counts, fully."],
  }[modality];
  if (cardioLife && !LIFE_MAINS[modality]) {
    return [
      item(cardioLife[0], 3, "3 min very easy (RPE 2-3/10).", cardioLife[1],
        "Easy walk indoors", "Around your space, gentle.", "3 min gentle walking."),
      item("Gentle mobility", 3, "3 min of cat-cow, hip circles, or stretches that feel good. Mild only.",
        "Leave feeling better than you started; that is the whole goal this week.",
        "Seated mobility", "Chair version.", "3 min seated gentle movement."),
    ];
  }
  return specific[dayIndex % 2].map((e) => fromPool(e, 3,
    "3 min easy (RPE 3-4/10), rests whenever. Life week: keeping the thread is the achievement."));
}

const BENCHMARKS = {
  "Strength": ["Proof point: sit-to-stand check-in", "In 60 seconds, comfortable chair sit-to-stands at a steady, controlled pace (not a race, hands allowed if that is your version). Write the number and the version down. Same chair, same version every test week."],
  "Full Body Basics": ["Proof point: sit-to-stand check-in", "In 60 seconds, comfortable chair sit-to-stands at a steady pace. Write the number and version down; keep them identical each test week."],
  "Zone 2 Running": ["Proof point: same-route check-in", "Cover your usual short route, or 10 minutes out and back, at the same conversational effort as last time. Note time or distance and how it felt. Same effort is the rule; this is not a race."],
  "Rucking and Walks": ["Proof point: same-walk check-in", "Your usual loop at a brisk-but-conversational effort, same pack or no pack as last time. Note the time and how your legs felt."],
  "Cycling Base": ["Proof point: same-ride check-in", "10 minutes at the same steady effort (RPE 5/10) on the same bike or route. Note distance or average speed if you have it, and how it felt if you do not."],
  "Swimming": ["Proof point: relaxed lengths check-in", "10 minutes of easy swimming with rests as needed. Note lengths and rests. Same pool, same effort each time."],
  "Intervals": ["Proof point: one tidy round", "One round of your usual interval pair at RPE 6/10. Note reps and how quickly breathing settled. Tidy beats more."],
  "Mobility and Yoga": ["Proof point: balance and reach check-in", "Supported single-leg stand each side (time to first wobble, wall nearby) and a comfortable forward fold. Note both, kindly. Bodies vary day to day."],
  "Dance Cardio": ["Proof point: full-song check-in", "Dance one favourite song start to finish at your usual energy. Note how many pauses you took and how it felt."],
};

/* ---------------- assembly ---------------- */

const TITLES = {
  "Strength": ["Strength A — squat and push", "Strength B — hinge and pull", "Strength C — single leg and carry", "Strength Easy — mobility and accessories", "Strength Support — core and mobility"],
  "Full Body Basics": ["Full Body Basics A", "Full Body Basics B", "Full Body Basics C", "Full Body Basics Easy", "Full Body Basics Support"],
  "Zone 2 Running": ["Running A — controlled intervals", "Running B — Zone 2 steady", "Running C — comfortably hard", "Running Easy", "Running Support — very easy"],
  "Rucking and Walks": ["Walks A — brisk intervals", "Walks B — steady walk", "Walks C — ruck or hills", "Walks Easy", "Walks Support — very easy"],
  "Cycling Base": ["Cycling A — intervals", "Cycling B — steady base", "Cycling C — hills and strength", "Cycling Easy", "Cycling Support — very easy"],
  "Swimming": ["Swimming A — intervals with rest", "Swimming B — steady easy", "Swimming C — technique", "Swimming Easy", "Swimming Support — very easy"],
  "Intervals": ["Intervals A — full body", "Intervals B — strength circuits", "Intervals C — mixed circuits", "Intervals Easy — gentle", "Intervals Support — gentle"],
  "Mobility and Yoga": ["Yoga A — spine", "Yoga B — hips", "Yoga C — strength and mobility", "Yoga Easy — balance", "Yoga Support — restore"],
  "Dance Cardio": ["Dance A — learn and loop", "Dance B — choreography", "Dance C — full songs", "Dance Easy — groove", "Dance Support — favourite songs"],
};

function buildSession(ctx) {
  const { modality, answers, weekInBlock, deload, life, dayIndex, occurrence, testWeek } = ctx;
  const length = life ? 10 : answers.length;
  const role = life ? dayIndex % 2 : (ROLES_BY_DAYS[answers.days] || ROLES_BY_DAYS[3])[dayIndex] ?? 0;
  const c = { ...ctx, week: weekInBlock, role, length };

  let main;
  if (life) main = lifeMain(c);
  else if (modality === "Strength" || modality === "Full Body Basics") main = strengthMain(c);
  else if (modality === "Intervals") main = hiitMain(c);
  else if (modality === "Mobility and Yoga") main = yogaMain(c);
  else if (modality === "Dance Cardio") main = danceMain(c);
  else main = cardioMain(c);

  // Test weeks: the first session ends with a submaximal proof point,
  // inside the same time budget. Test weeks land on deloads, so the
  // check-in happens while fresh.
  if (testWeek && !life && dayIndex === 0) {
    const [name, how] = BENCHMARKS[modality];
    const last = main[main.length - 1];
    main = [...main.slice(0, -1), item(name, last.minutes,
      `${how} Use the rest of these ${last.minutes} minutes to rest and write it down.`,
      "A number you can see, gathered kindly. Stop for any pain; a skipped test is also data.",
      "Gentle check-in walk and notes", "Walk easily and note how the block felt instead.",
      `${last.minutes} min easy walking and notes.`)];
  }

  const lowImpact = answers.screening.painLimitations === true;
  const mainOut = main.map((m) => lowImpact
    ? {
        name: m.swapName,
        prescription: m.swapPrescription || `${m.prescription} Low-impact version: smaller range and lighter load whenever you need them.`,
        cues: m.swapCues,
        lowImpactSwap: "Already the low-impact version — shorten the range, slow down, or rest more if anything complains.",
        minutes: m.minutes,
      }
    : {
        name: m.name,
        prescription: m.prescription,
        cues: m.cues,
        lowImpactSwap: `${m.swapName} — ${m.swapCues}`,
        minutes: m.minutes,
      });

  const budget = TIME_BUDGETS[length];
  const kind = warmupKind(modality);
  const intensity = life ? "Very easy (RPE 2-4/10)"
    : deload ? "Easy (RPE 3-5/10), deload"
    : role >= 3 ? "Easy (RPE 3-5/10)"
    : modality === "Mobility and Yoga" ? "Gentle to moderate (RPE 3-6/10)"
    : { zero: "Moderate (RPE 5-6/10)", base: "Moderate (RPE 6-7/10)", experienced: "Moderate to hard (RPE 7-8/10 at most)" }[answers.level];

  let title = life ? `Life week minimum — ${modality}`
    : TITLES[modality][role];
  if (!life && modality === "Zone 2 Running" && answers.level === "zero") {
    title = role >= 3 ? "Walk-Run Easy — walk" : `Walk-Run ${ROLE_NAMES[role]}`;
  }
  if (!life && modality === "Intervals" && answers.level === "zero") {
    title = title.replace("Intervals", "Gentle intervals");
  }
  if (testWeek && !life && dayIndex === 0) title += " + proof point";

  return {
    day: ctx.day,
    date: ctx.date,
    title,
    modality,
    minutes: length,
    intensity,
    warmup: timedStrings(WARMUPS[kind], budget.warmup),
    main: mainOut,
    cooldown: timedStrings(COOLDOWNS[kind], budget.cooldown),
    stopRules: [...STOP_RULES_BASE, STOP_RULES_BY_MODALITY[modality]].filter(Boolean),
    // Extras beyond the minimum contract, safe for renderers to ignore:
    timeBudget: { ...budget, total: length },
    equipmentNote: EQUIPMENT_NOTES[modality]?.[answers.equipment] || "",
    lowImpact,
  };
}

/* ---- plan.mjs ---- */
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




const PLAN_VERSION = "fityear-core-1.0.0";

const MONTHS = [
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

function modalitiesFor(styles) {
  const mods = ROTATION.filter((k) => styles.includes(k)).map((k) => STYLE_TO_MODALITY[k]);
  if (mods.length === 0) return ["Full Body Basics", "Rucking and Walks", "Mobility and Yoga"];
  if (mods.length === 1) mods.push(mods[0] === "Mobility and Yoga" ? "Full Body Basics" : "Mobility and Yoga");
  return mods;
}

function rulesFor(a) {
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

function generatePlan(input) {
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

function generatePreview(input) {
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

/* ---- ics.mjs ---- */
// RFC 5545 calendar export. Floating local time on purpose: a 07:00
// session should stay 07:00 when the buyer travels, and shift workers
// re-anchor it anyway. CRLF line endings, text escaping, and folding
// at 75 octets (UTF-8 aware) are all handled here.



function escapeICSText(s) {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Fold one logical line to <=75 octets per physical line. */
function foldLine(line) {
  const byteLen = (ch) => {
    const c = ch.codePointAt(0);
    return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  };
  let total = 0;
  for (const ch of line) total += byteLen(ch);
  if (total <= 75) return line;
  const out = [];
  let cur = "";
  let curBytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = byteLen(ch);
    if (curBytes + b > limit) {
      out.push(cur);
      cur = " " + ch; // continuation lines start with one space
      curBytes = 1 + b;
      limit = 75;
    } else {
      cur += ch;
      curBytes += b;
    }
  }
  if (cur) out.push(cur);
  return out.join("\r\n");
}

function stampUTC(now) {
  const d = now instanceof Date ? now : new Date(now ?? Date.now());
  if (Number.isNaN(d.getTime())) throw new Error("planToICS: options.now is not a valid date");
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function floating(isoDate, minutesFromMidnight) {
  const t = parseISODate(isoDate) + minutesFromMidnight * 60000;
  const d = new Date(t);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

function sessionDescription(week, s) {
  const lines = [
    `Week ${week.n} of 52 — ${week.focus}${week.life ? " (life week)" : week.deload ? " (deload)" : ""}${week.test ? " (test week)" : ""}`,
    week.note,
    "",
    `Intensity: ${s.intensity}`,
    s.equipmentNote ? `Equipment: ${s.equipmentNote}` : null,
    "",
    "Warmup:",
    ...s.warmup.map((w) => `- ${w}`),
    "",
    "Main:",
    ...s.main.flatMap((m) => [
      `- ${m.name} (${m.minutes} min): ${m.prescription}`,
      `  Cues: ${m.cues}`,
      `  Low-impact swap: ${m.lowImpactSwap}`,
    ]),
    "",
    "Cooldown:",
    ...s.cooldown.map((w) => `- ${w}`),
    "",
    "Stop rules:",
    ...s.stopRules.map((r) => `- ${r}`),
    "",
    DISCLAIMER,
  ];
  return lines.filter((l) => l !== null).join("\n");
}

/**
 * planToICS(plan, options?)
 *   options.startTime  'HH:MM' floating local, default '07:00'
 *   options.now        Date | string | number for DTSTAMP (tests inject it)
 *   options.uidDomain  default 'fityear.local'
 *   options.calendarName default 'FitYear'
 */
function planToICS(plan, options = {}) {
  const startTime = options.startTime ?? "07:00";
  const m = /^(\d{2}):(\d{2})$/.exec(startTime);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
    throw new Error("planToICS: options.startTime must be 'HH:MM'");
  }
  const startMin = Number(m[1]) * 60 + Number(m[2]);
  const dtstamp = stampUTC(options.now);
  const domain = options.uidDomain ?? "fityear.local";

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Eve Count//FitYear//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeICSText(options.calendarName ?? "FitYear")}`,
  ];

  for (const week of plan.weeks) {
    for (const s of week.sessions) {
      lines.push(
        "BEGIN:VEVENT",
        `UID:fityear-${plan.startDate}-w${week.n}-d${s.day}@${domain}`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${floating(s.date, startMin)}`,
        `DTEND:${floating(s.date, startMin + s.minutes)}`,
        `SUMMARY:${escapeICSText(`FitYear: ${s.title} (${s.minutes} min)`)}`,
        `DESCRIPTION:${escapeICSText(sessionDescription(week, s))}`,
        "END:VEVENT",
      );
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/* ---- pdf.mjs ---- */
// Minimal multi-page PDF of a generated FitYear plan. Zero dependencies.
// Helvetica only; text is escaped for PDF literal strings.


function pdfEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '?');
}

function wrapLine(text, width = 88) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length > width && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function planLines(plan) {
  const lines = [
    'FitYear 52-week plan',
    'General fitness planning for adults. Not medical advice, not coaching.',
    'No result is promised.',
    '',
    `Starts ${plan.startDate}`,
    `Styles: ${(plan.modalities || []).join(', ')}`,
    '',
  ];
  for (const rule of plan.rules || []) {
    lines.push(`${rule.name}: ${rule.text}`);
  }
  lines.push('');
  for (const week of plan.weeks || []) {
    lines.push(`Week ${week.n}  ${week.startDate}  ${week.focus}${week.life ? '  life week' : ''}${week.deload ? '  deload' : ''}`);
    if (week.note) lines.push(week.note);
    for (const session of week.sessions || []) {
      lines.push(`  ${session.title} (${session.minutes} min)`);
      for (const item of session.main || []) {
        lines.push(`    - ${item.name}: ${item.prescription}`);
        if (item.lowImpactSwap) lines.push(`      Swap: ${item.lowImpactSwap}`);
      }
    }
    lines.push('');
  }
  lines.push(DISCLAIMER);
  return lines.flatMap((line) => wrapLine(line));
}

function planToPDF(plan) {
  const lines = planLines(plan);
  const linesPerPage = 48;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (!pages.length) pages.push(['FitYear plan']);

  const objects = [];
  const add = (body) => {
    objects.push(body);
    return objects.length;
  };

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];
  const contentIds = [];

  for (const pageLines of pages) {
    const commands = ['BT', '/F1 10 Tf', '50 760 Td', '12 TL'];
    pageLines.forEach((line, idx) => {
      const escaped = pdfEscape(line);
      commands.push(idx === 0 ? `(${escaped}) Tj` : `T* (${escaped}) Tj`);
    });
    commands.push('ET');
    const stream = commands.join('\n');
    contentIds.push(add(`<< /Length ${utf8Len(stream)} >>\nstream\n${stream}\nendstream`));
  }

  const pagesId = objects.length + pages.length + 1;
  for (let i = 0; i < pages.length; i += 1) {
    pageIds.push(add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${contentIds[i]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
    ));
  }
  const pagesObjId = add(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`);

  let offset = 0;
  const chunks = ['%PDF-1.4\n'];
  offset = utf8Len(chunks[0]);
  const xref = [0];
  objects.forEach((body, i) => {
    xref.push(offset);
    const obj = `${i + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(obj);
    offset += utf8Len(obj);
  });
  const xrefStart = offset;
  let xrefTable = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xrefTable += `${String(xref[i]).padStart(10, '0')} 00000 n \n`;
  }
  chunks.push(xrefTable);
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);
  return new TextEncoder().encode(chunks.join(''));
}

function utf8Len(s){ return new TextEncoder().encode(String(s)).length; }
window.FitYearCore = { DISCLAIMER, SCREENING_QUESTIONS, RED_FLAG_IDS, assessScreening, PATTERNS, EQUIPMENT, LEVELS, STYLES, MILESTONES, FAILURES, parseISODate, toISODate, addDays, mondayOnOrAfter, validateAnswers, STRENGTH_POOLS, YOGA_SEQUENCES, DANCE_BLOCKS, STOP_RULES_BASE, STOP_RULES_BY_MODALITY, EQUIPMENT_NOTES, TIME_BUDGETS, buildSession, PLAN_VERSION, MONTHS, modalitiesFor, rulesFor, generatePlan, generatePreview, escapeICSText, foldLine, planToICS, planToPDF };
})();
