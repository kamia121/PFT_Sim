/**
 * Files of a batch download: for each case a self-contained student report (the same file as "Download report HTML" on the
 * practice page, with the quality challenge off) and its long CSV, a list of links to the cases on the site, and, when asked
 * for, the instructor answer key. Pure apart from the report stylesheet, which the caller passes in.
 */
import { interpret, compareEquations } from '../interpret/interpret.js';
import { buildReportModel, caseCode } from '../report/model.js';
import { encodeCase } from '../core/code.js';
import { serializeDescriptor } from '../core/descriptor.js';
import { renderReportDocument } from '../report/html.js';
import { toCsv as reportCsv } from '../report/export.js';
import { interpretationFor } from '../report/statement.js';
import { csvCell } from '../quiz/export.js';
import { reportQuery, practiceHref } from '../report-page/query.js';
import { CASE_TYPES } from './plan.js';
import { ISSUE_LABELS, PATTERN_LABELS } from './labels.js';

export const EQUATION_LABELS = { GLIglobal: 'GLI Global 2022', GLI2012: 'GLI-2012' };
const PATTERN_KEY_LABELS = {
  normal: 'Normal', obstruction: 'Obstruction', 'obstruction-low-fvc': 'Obstruction with low FVC (volumes needed)', restriction: 'Restriction',
  mixed: 'Mixed', nonspecific: 'Nonspecific', prism: 'PRISm (TLC needed)', indeterminate: 'Indeterminate',
};
const typeLabel = (id) => CASE_TYPES.find((t) => t.id === id)?.label ?? id;
const csv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const pad = (i) => String(i).padStart(2, '0');

/** Case-relative file stem, so that the files sort in case order: case-01, case-02, ... */
export const caseStem = (index) => `case-${pad(index)}`;

/**
 * Key row facts for one case: the key's pattern under both equations, changes of label between them and the borderline measures,
 * and the interpretation statement under the chosen equation.
 */
export function caseKey(planned, resolve, equation) {
  const { caseData } = planned;
  const a = interpret(caseData.report, resolve, equation);
  const cmp = compareEquations(caseData.report, resolve, 'GLI2012', 'GLIglobal');
  const statement = interpretationFor(caseData, a, cmp);
  const changes = cmp.labelChanges.map((c) => `${c.measure}: ${c.from} under GLI-2012, ${c.to} under GLI Global`);
  return {
    a, cmp, statement,
    patternGlobal: cmp.b.pattern, pattern2012: cmp.a.pattern,
    changes: [...(cmp.patternChanged ? ['pattern'] : []), ...(cmp.severityChanged ? ['severity'] : []), ...(cmp.bronchodilatorChanged ? ['bronchodilator response'] : []), ...changes].join('; '),
    borderline: cmp.borderline.join(', '),
  };
}

export const KEY_COLUMNS = ['case', 'report case code', 'case type', 'generating archetype', 'severity drawn', 'test quality drawn', 'tests', 'chosen issue',
  'all technologist notes (scenario ids)', 'key pattern, GLI Global', 'key pattern, GLI-2012', 'changes between equations', 'borderline measures (z near -1.645)',
  'interpretation statement'];

/** Instructor answer key, one row per case. */
export function keyCsv(planned, resolve, equation) {
  const rows = [KEY_COLUMNS];
  for (const p of planned) {
    const k = caseKey(p, resolve, equation);
    const d = p.descriptor;
    rows.push([p.index, caseCode(d.seed), typeLabel(p.type), PATTERN_LABELS[d.archetype] ?? d.archetype,
      d.severity, d.technique, d.panel === 'full' ? 'spirometry, volumes, DLCO' : 'spirometry only', p.issue ? ISSUE_LABELS[p.issue] ?? p.issue : '',
      (p.caseData.scenario?.ids ?? []).map((id) => `${ISSUE_LABELS[id] ?? id} (${id})`).join('; '),
      PATTERN_KEY_LABELS[k.patternGlobal] ?? k.patternGlobal, PATTERN_KEY_LABELS[k.pattern2012] ?? k.pattern2012, k.changes, k.borderline, k.statement.text]);
  }
  return csv(rows);
}

/** The opaque case code of the case links (the descriptor query in base64url), as on the practice page. */
export const caseToken = (descriptor) => encodeCase(serializeDescriptor(descriptor));

/** Absolute addresses of a case on the site: the practice page, and the student and instructor copies of the printable report. */
export function linksFor(token, baseUrl, equation) {
  const base = new URL('./', baseUrl);
  return {
    practice: new URL(practiceHref({ token, equation }), base).href,
    student: new URL(`report.html${reportQuery({ token, equation })}`, base).href,
    instructor: new URL(`report.html${reportQuery({ token, equation, copy: 'instructor' })}`, base).href,
  };
}

/**
 * @param {{ planned: object[], resolve: Function, equation: 'GLIglobal'|'GLI2012', css: string, baseUrl: string, includeKey: boolean }} args
 * @returns {{ name: string, data: string }[]}
 */
export function batchFiles({ planned, resolve, equation, css, baseUrl, includeKey }) {
  const files = [];
  const linkRows = [['case', 'report case code', 'practice page', 'printable report, student copy', ...(includeKey ? ['printable report, instructor copy'] : [])]];
  for (const p of planned) {
    const a = interpret(p.caseData.report, resolve, equation);
    // The student copy: grades and acceptability are shown, as on the practice page with the quality challenge off; no key.
    const model = buildReportModel(p.caseData, a, { equation, resolve, includeGrades: true, includeKey: false, palette: 'white' });
    files.push({ name: `${caseStem(p.index)}-report.html`, data: renderReportDocument(model, { css }) });
    files.push({ name: `${caseStem(p.index)}-values.csv`, data: '﻿' + reportCsv(model) });
    const l = linksFor(caseToken(p.descriptor), baseUrl, equation);
    linkRows.push([p.index, model.meta.caseCode, l.practice, l.student, ...(includeKey ? [l.instructor] : [])]);
  }
  files.push({ name: 'case-links.csv', data: '﻿' + csv(linkRows) });
  if (includeKey) files.push({ name: 'instructor-answer-key.csv', data: '﻿' + keyCsv(planned, resolve, equation) });
  files.push({ name: 'README.txt', data: readme({ n: planned.length, equation, includeKey }) });
  return files;
}

function readme({ n, equation, includeKey }) {
  return [
    'PFT Sim batch of simulated pulmonary function reports.',
    'SIMULATED REPORTS - educational use only. Values are synthetic and uncalibrated. Not patient records; not for clinical decisions.',
    '',
    `Cases: ${n}. Spirometry reference equation: ${EQUATION_LABELS[equation]}.`,
    'case-NN-report.html   student copy of each report; open it in a browser and print or save as PDF.',
    'case-NN-values.csv    every value of the report, one per row.',
    'case-links.csv        links that reopen each case on the site (the case is encoded in the link).',
    ...(includeKey ? ['instructor-answer-key.csv   case types, issues, key patterns under both equations, and the interpretation statement. Do not distribute to learners.'] : []),
    '',
  ].join('\r\n');
}

/**
 * The printed reports of the batch on one page. Each report keeps its own footer text: its @page rules are renamed per case
 * (cont1, apx1, ...) and its flowing pages are assigned to them, and its element ids are prefixed so that no two reports share one.
 * The unnamed @page rule (Letter, no margin) is taken out of each report and written once before all of them: Chromium lets an
 * unnamed rule that comes later in the document override the margins of an earlier named page, which removed the footers (case
 * code and page number) of every report but the last.
 */
export const UNNAMED_PAGE_RULE = '@page{size:8.5in 11in;margin:0}';

export function stackedDoc(html, i) {
  const prefixed = html
    .replace(/\b(id|for|aria-labelledby|aria-describedby|aria-controls)="([^"]+)"/g, (_, attr, v) => `${attr}="${v.split(/\s+/).map((x) => `b${i}-${x}`).join(' ')}"`)
    .replace(/@page\s*\{[^{}]*\}/g, '')
    .replace(/@page cont\b/g, `@page cont${i}`)
    .replace(/@page apx\b/g, `@page apx${i}`);
  return `<div class="bt-doc bt-doc-${i}"><style>@media print{.bt-doc-${i} .rp-box.flow{page:apx${i}}.bt-doc-${i} .rp-box.flow.cont{page:cont${i}}}</style>${prefixed}</div>`;
}

/** @param {string[]} htmls assembled reports in case order @returns {string} */
export const stackedDocs = (htmls) => `<style>${UNNAMED_PAGE_RULE}</style>${htmls.map((h, i) => stackedDoc(h, i + 1)).join('')}`;
