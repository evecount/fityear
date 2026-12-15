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

import { RED_FLAG_IDS } from "./screening.mjs";

export const PATTERNS = ["early", "desk", "shifts", "irregular"];
export const EQUIPMENT = ["none", "home", "gym"];
export const LEVELS = ["zero", "base", "experienced"];
export const STYLES = [
  "strength", "running", "walking", "yoga",
  "hiit", "cycling", "swimming", "dance",
];
export const MILESTONES = ["job", "wedding", "baby", "move", "exams", "trip", "none"];
export const FAILURES = [
  "allornothing", "boredom", "notime", "injury",
  "motivation", "lifebusy", "gymshy",
];

const DAY_MS = 86400000;

export function parseISODate(s) {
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

export function toISODate(t) {
  return new Date(t).toISOString().slice(0, 10);
}

export function addDays(iso, days) {
  return toISODate(parseISODate(iso) + days * DAY_MS);
}

/** Monday on or after the given ISO date. */
export function mondayOnOrAfter(iso) {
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

export function validateAnswers(input) {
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
