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

import {
  STRENGTH_POOLS, YOGA_SEQUENCES, DANCE_BLOCKS,
  STOP_RULES_BASE, STOP_RULES_BY_MODALITY, EQUIPMENT_NOTES,
} from "./exercises.mjs";

export const TIME_BUDGETS = {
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

export function buildSession(ctx) {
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
