// FitYear core. Node 24 ESM, zero dependencies, no I/O, deterministic.
//
// Contract:
//   validateAnswers(input)  -> { ok:true, answers } | { ok:false, errors }
//   assessScreening(answers)-> { status:'ok'|'clearance_required'|'not_eligible', reasons, message }
//   generatePlan(answers)   -> full 52-week plan with real sessions
//   generatePreview(answers)-> free preview; week 1 sessions only
//   planToICS(plan, options)-> RFC 5545 string (floating local time)
//   DISCLAIMER, SCREENING_QUESTIONS
//
// The server MUST refuse checkout unless assessScreening status is "ok".
// startDate normalisation: a non-Monday moves forward to the next Monday.
// Conventions: blockIndex 0-12, weekInBlock 1-4, day 0=Mon, month 0-11
// (calendar month of the week's Monday).

export { validateAnswers } from "./validate.mjs";
export { assessScreening, SCREENING_QUESTIONS, DISCLAIMER } from "./screening.mjs";
export { generatePlan, generatePreview, PLAN_VERSION } from "./plan.mjs";
export { planToICS } from "./ics.mjs";
export { planToPDF } from "./pdf.mjs";
