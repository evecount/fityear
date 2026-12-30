// RFC 5545 calendar export. Floating local time on purpose: a 07:00
// session should stay 07:00 when the buyer travels, and shift workers
// re-anchor it anyway. CRLF line endings, text escaping, and folding
// at 75 octets (UTF-8 aware) are all handled here.

import { DISCLAIMER } from "./screening.mjs";
import { parseISODate } from "./validate.mjs";

export function escapeICSText(s) {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Fold one logical line to <=75 octets per physical line. */
export function foldLine(line) {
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
export function planToICS(plan, options = {}) {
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
