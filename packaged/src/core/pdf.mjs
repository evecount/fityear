// Minimal multi-page PDF of a generated FitYear plan. Zero dependencies.
// Helvetica only; text is escaped for PDF literal strings.

import { DISCLAIMER } from './screening.mjs';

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

export function planToPDF(plan) {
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
    contentIds.push(add(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`));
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
  offset = Buffer.byteLength(chunks[0]);
  const xref = [0];
  objects.forEach((body, i) => {
    xref.push(offset);
    const obj = `${i + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(obj);
    offset += Buffer.byteLength(obj);
  });
  const xrefStart = offset;
  let xrefTable = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xrefTable += `${String(xref[i]).padStart(10, '0')} 00000 n \n`;
  }
  chunks.push(xrefTable);
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);
  return Buffer.from(chunks.join(''), 'utf8');
}
