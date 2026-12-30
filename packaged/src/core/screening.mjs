// Health screening gate for FitYear.
//
// This is a conservative pre-participation screen for a general fitness
// planning product. It does not diagnose anything and it is not a medical
// assessment. Its only job is to decide whether the server may sell a plan
// as-is, must ask for clinician clearance first, or must not sell at all.

export const DISCLAIMER =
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
export const SCREENING_QUESTIONS = [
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

export const RED_FLAG_IDS = SCREENING_QUESTIONS.map((q) => q.id);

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
export function assessScreening(answers) {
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
