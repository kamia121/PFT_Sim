/**
 * Entry module of batch.html. The instructor chooses case types, issues and settings; the page plans the batch (plan.js), lists
 * the cases with their links, and delivers them as one ZIP file (export.js, zip.js) or as one print job of the printable reports
 * (assembleReport of the report page, stacked). The address carries the case codes and the case types of the batch (`b` and `t`,
 * dot-separated, in case order) and the equation, so that a batch can be reopened and shared without storage.
 */
import { loadDatasets } from '../reference/load.js';
import { createReference } from '../reference/gli.js';
import { buildCase } from '../core/case.js';
import { decodeCase } from '../core/code.js';
import { parseDescriptor } from '../core/descriptor.js';
import { GENERATOR_VERSION } from '../core/standards.js';
import { interpret } from '../interpret/interpret.js';
import { loadReportCss } from '../report/export.js';
import { caseCode } from '../report/model.js';
import { assembleReport } from '../report-page/assemble.js';
import { loadZInline } from '../report-page/panels.js';
import { loadSheetModules } from '../report-page/modules.js';
import { fitPages, scalePages } from '../report-page/fit.js';
import { PAGE_PALETTE } from '../ui/palettes.js';
import { esc } from '../app/format.js';
import { CASE_TYPES, MAX_BATCH, planBatch, BatchPlanError } from './plan.js';
import { ISSUE_GROUPS, ISSUE_LABELS } from './labels.js';
import { batchFiles, caseToken, linksFor, stackedDocs, EQUATION_LABELS } from './export.js';
import { makeZip } from './zip.js';
import { getScenario } from '../scenarios/library.js';
import { reportFontsReady } from '../ui/report-fonts.js';

const $ = (sel) => document.querySelector(sel);
const state = { datasets: null, resolve: null, cases: [], equation: 'GLIglobal', sheets: null, zInline: null, fitSheetContent: null };
const PATTERN_KEY = { normal: 'Normal', obstruction: 'Obstruction', 'obstruction-low-fvc': 'Obstruction, low FVC', restriction: 'Restriction', mixed: 'Mixed', nonspecific: 'Nonspecific', prism: 'PRISm', indeterminate: 'Indeterminate' };
const typeShort = (id) => CASE_TYPES.find((t) => t.id === id)?.short ?? id;

const randomUint32 = () => crypto.getRandomValues(new Uint32Array(1))[0];
const announce = (text) => { $('#bt-status').textContent = text; };

function drawForm() {
  $('#bt-n').innerHTML = Array.from({ length: MAX_BATCH }, (_, i) => `<option value="${i + 1}"${i + 1 === 10 ? ' selected' : ''}>${i + 1}</option>`).join('');
  $('#bt-types').innerHTML = CASE_TYPES.map((t) => `<label><input type="checkbox" name="type" value="${esc(t.id)}"${t.id === 'prism' || t.id === 'nonspecific' ? ' checked' : ''}> ${esc(t.label)}</label>`).join('');
  $('#bt-issues').innerHTML = ISSUE_GROUPS.map((g) => `<details class="bt-issue-group"><summary>${esc(g.label)} <span class="muted" data-group-count="${esc(g.id)}"></span></summary><div class="bt-checks">${
    [...g.ids].sort((a, b) => ISSUE_LABELS[a].localeCompare(ISSUE_LABELS[b])).map((id) => `<label><input type="checkbox" name="issue" value="${esc(id)}"> ${esc(ISSUE_LABELS[id] ?? id)}</label>`).join('')}</div></details>`).join('');
  $('#bt-seed').value = String(randomUint32());
  countIssues();
}

function countIssues() {
  const checked = (g) => g.ids.filter((id) => document.querySelector(`input[name=issue][value="${CSS.escape(id)}"]`)?.checked).length;
  let all = 0;
  for (const g of ISSUE_GROUPS) {
    const k = checked(g);
    all += k;
    document.querySelector(`[data-group-count="${g.id}"]`).textContent = k ? `(${k} selected)` : '';
  }
  $('#bt-issue-count').textContent = all ? `${all} issue${all === 1 ? '' : 's'} selected.` : 'No issue selected.';
}

function showError(text) {
  const el = $('#bt-error');
  el.textContent = text;
  el.hidden = !text;
}

function setUrl() {
  try {
    const url = new URL(location.href);
    url.search = state.cases.length ? `?b=${state.cases.map((c) => caseToken(c.descriptor)).join('.')}&t=${state.cases.map((c) => c.type).join('.')}&eq=${state.equation}` : '';
    history.replaceState(null, '', url);
  } catch { /* the address bar is a convenience */ }
}

function generate() {
  showError('');
  const options = {
    n: Number($('#bt-n').value),
    seed: Number($('#bt-seed').value),
    types: [...document.querySelectorAll('input[name=type]:checked')].map((b) => b.value),
    issues: [...document.querySelectorAll('input[name=issue]:checked')].map((b) => b.value),
    technique: $('#bt-technique').value,
    severity: $('#bt-severity').value === 'varies' ? 'varies' : Number($('#bt-severity').value),
    extraNotes: Number($('#bt-extra').value),
    equation: $('#bt-eq').value,
  };
  try {
    state.equation = options.equation;
    state.cases = planBatch(options, state).cases;
  } catch (e) {
    showError(e instanceof BatchPlanError ? e.message : `The batch could not be built: ${String(e?.message ?? e).slice(0, 200)}`);
    return;
  }
  // A new seed is offered for the next batch; the seed of this batch is shown with the list.
  state.lastSeed = options.seed;
  clearStage();
  setUrl();
  drawResult();
  $('#bt-seed').value = String(randomUint32());
  announce(`${state.cases.length} case${state.cases.length === 1 ? '' : 's'} generated.`);
}

/** Rebuilds a batch from the address (`b` case codes, `t` case types, `eq`). */
function loadFromAddress() {
  const p = new URLSearchParams(location.search);
  if (!p.has('b')) return false;
  const tokens = p.get('b').split('.').filter(Boolean);
  const types = (p.get('t') ?? '').split('.');
  const eq = p.get('eq') ?? 'GLIglobal';
  if (!tokens.length || tokens.length > MAX_BATCH) { showError(`This batch link holds ${tokens.length} cases; a batch has 1 to ${MAX_BATCH}.`); return true; }
  if (!EQUATION_LABELS[eq]) { showError('This batch link names a spirometry equation this page does not offer.'); return true; }
  try {
    state.equation = eq;
    $('#bt-eq').value = eq;
    state.cases = tokens.map((tok, i) => {
      const descriptor = parseDescriptor(decodeCase(tok));
      const caseData = buildCase(descriptor, state.datasets);
      const type = CASE_TYPES.some((t) => t.id === types[i]) ? types[i] : null;
      const issue = descriptor.scenarioIds?.find((id) => getScenario(id)) ?? null;
      return { index: i + 1, type, issue, descriptor: caseData.descriptor, caseData, pattern: interpret(caseData.report, state.resolve, eq).pattern };
    });
  } catch (e) {
    state.cases = [];
    showError(`This batch link cannot be opened: ${String(e?.message ?? e).replace(/[<>&"']/g, '').slice(0, 200)}`);
    return true;
  }
  drawResult();
  return true;
}

function drawResult() {
  const box = $('#bt-result');
  const rows = state.cases.map((c) => {
    const l = linksFor(caseToken(c.descriptor), location.href, state.equation);
    const d = c.descriptor;
    return `<tr><td>${c.index}</td><td>${esc(caseCode(d.seed))}</td>
      <td class="l key">${esc(c.type ? typeShort(c.type) : '')}</td><td class="l key">${esc(c.issue ? ISSUE_LABELS[c.issue] ?? c.issue : '')}</td>
      <td class="l key">${esc(PATTERN_KEY[c.pattern] ?? c.pattern)}</td><td class="l">${d.panel === 'full' ? 'Full' : 'Spirometry'}</td>
      <td class="l"><a href="${esc(l.practice)}">Practice</a> · <a href="${esc(l.student)}">Report</a> · <a href="${esc(l.instructor)}">Instructor</a></td></tr>`;
  }).join('');
  box.innerHTML = `<section class="card"><h2>Batch of ${state.cases.length} case${state.cases.length === 1 ? '' : 's'}</h2>
    <p class="muted">Spirometry reference ${esc(EQUATION_LABELS[state.equation])}${state.lastSeed !== undefined ? `; batch seed ${state.lastSeed}` : ''}. The address of this page reopens the same cases. The type, issue and key pattern columns are the answer key.</p>
    <div class="bt-actions">
      <button type="button" class="primary" id="bt-zip">Download all (ZIP)</button>
      <label><input type="checkbox" id="bt-zip-key" checked> Include the instructor answer key</label>
      <label><input type="checkbox" id="bt-show-key" checked> Show the key columns in this list</label>
    </div>
    <div class="bt-actions">
      <button type="button" class="secondary" id="bt-print-student">Print all, student copies</button>
      <button type="button" class="secondary" id="bt-print-instructor">Print all, instructor copies</button>
      <span class="muted">One print job; choose Save as PDF for a single file.</span>
    </div>
    <div class="scroll"><table class="data bt-list" id="bt-list"><thead><tr><th>Case</th><th>Code</th><th class="l key">Type</th><th class="l key">Issue</th><th class="l key">Key pattern</th><th class="l">Tests</th><th class="l">Open</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  box.hidden = false;
}

async function downloadZip() {
  const button = $('#bt-zip');
  button.disabled = true;
  try {
    const css = await loadReportCss();
    const files = batchFiles({ planned: state.cases, resolve: state.resolve, equation: state.equation, css, baseUrl: location.href, includeKey: $('#bt-zip-key').checked });
    const blob = new Blob([makeZip(files)], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pft-sim-batch-${state.cases.length}-cases-${caseCode(state.cases[0].descriptor.seed).toLowerCase()}.zip`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    announce('The ZIP file was created.');
  } catch (e) {
    showError(`The ZIP file could not be created: ${String(e?.message ?? e).slice(0, 200)}`);
  } finally {
    button.disabled = false;
  }
}

function clearStage() {
  const stage = $('#bt-stage');
  stage.innerHTML = '';
  stage.hidden = true;
}

async function printAll(copy) {
  const stage = $('#bt-stage');
  const buttons = [$('#bt-print-student'), $('#bt-print-instructor')];
  for (const b of buttons) b.disabled = true;
  announce('Preparing the reports for printing.');
  try {
    state.sheets ??= await loadSheetModules();
    state.zInline ??= await loadZInline();
    if (!state.fitSheetContent) { try { state.fitSheetContent = (await import('../sheets/summary.js')).fitSheetContent; } catch { state.fitSheetContent = () => {}; } }
    stage.innerHTML = stackedDocs(state.cases.map((c) => assembleReport({ palette: PAGE_PALETTE, caseData: c.caseData, resolve: state.resolve, equation: state.equation, copy, zInline: state.zInline, sheets: state.sheets }).html));
    stage.hidden = false;
    await reportFontsReady();
    fitPages(stage);
    try { state.fitSheetContent(stage); } catch { /* the sheet stays at its laid-out size */ }
    scalePages(stage);
    document.body.dataset.ready = '1';
    window.print();
  } catch (e) {
    showError(`The reports could not be prepared for printing: ${String(e?.message ?? e).slice(0, 200)}`);
  } finally {
    for (const b of buttons) b.disabled = false;
  }
}

async function boot() {
  $('#version').textContent = String(GENERATOR_VERSION);
  drawForm();
  try {
    state.datasets = await loadDatasets();
    state.resolve = createReference(state.datasets).resolveReference;
  } catch (e) {
    showError(`The reference tables could not be loaded: ${String(e?.message ?? e).slice(0, 200)}`);
    return;
  }
  loadFromAddress();
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'bt-generate') generate();
    else if (t.id === 'bt-issues-none') { for (const b of document.querySelectorAll('input[name=issue]')) b.checked = false; countIssues(); }
    else if (t.id === 'bt-zip') downloadZip();
    else if (t.id === 'bt-print-student') printAll('student');
    else if (t.id === 'bt-print-instructor') printAll('instructor');
  });
  document.addEventListener('change', (e) => {
    if (e.target.name === 'issue') countIssues();
    else if (e.target.id === 'bt-show-key') $('#bt-list')?.classList.toggle('hide-key', !e.target.checked);
  });
  document.addEventListener('submit', (e) => e.preventDefault());
  let pending = 0;
  new ResizeObserver(() => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => { const s = $('#bt-stage'); if (!s.hidden && s.querySelector('.rp-doc')) scalePages(s); }); }).observe($('.rp-main'));
  document.body.dataset.boot = '1';
}

boot();
