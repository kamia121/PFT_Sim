import { loadDatasets } from '../reference/load.js';
import { createReference } from '../reference/gli.js';
import { buildCase } from '../core/case.js';
import { serializeDescriptor, parseDescriptor } from '../core/descriptor.js';
import { decodeCase } from '../core/code.js';
import { interpret, compareEquations } from '../interpret/interpret.js';
import * as R from './render.js';
import { esc } from './format.js';
import { bindFigureDownloads } from './figure-downloads.js';
import { GENERATOR_VERSION } from '../core/standards.js';
import { buildReportModel, allTables } from '../report/model.js';
import { renderReportHtml, reportPageHref } from '../report/html.js';
import { toCsv, reportFilename, downloadCsv, copyTable, printReport, downloadReportHtml } from '../report/export.js';
import { interpretationFor } from '../report/statement.js';
import { PALETTES, PAGE_PALETTE } from '../ui/palettes.js';
import { loadOptionalModules } from './modules.js';
import { createStage, showStatement, canCheck, check as checkStage, openDetails, setQualityChallenge, canEnableQualityChallenge, setReview, canSetReview, fallbackVisibility } from './stage.js';
import { parseAddress, buildSearch } from './address.js';
import { emptyResponses, applyChange } from './collect.js';
import { buildFeedback, addToTally } from './feedback.js';
import { renderPractice, detailsBodyHtml, detailsAreaHtml } from './practice-view.js';
import { pageRulesCss } from '../report-page/pages.js';
import { watchScrollRegions, markScrollRegions } from '../ui/scroll-regions.js';
import { reportFontsReady } from '../ui/report-fonts.js';
watchScrollRegions();

const $ = (sel) => document.querySelector(sel);
const state = {
  datasets: null, resolve: null, mods: null,
  case: null, mode: 'code', rt: null,
  spirometryEquation: 'GLIglobal', flags: 'lln',
  stage: createStage(), responses: emptyResponses(), detailsOpen: false, feedback: null, wsView: 'summary', wsChart: 'open',
  showSchematic: false, figView: {},
  modelCache: null, itemsCache: null,
  reportModel: null, reportInterp: false,
  tally: { answered: 0, matched: 0, items: 0 }, fitContent: null,
};

/** Practice mix: weights are teaching choices, not prevalence. */
const MIX = [['normal', 14], ['obstruction', 22], ['restriction-parenchymal', 10], ['restriction-extraparenchymal', 6], ['mixed', 8], ['nonspecific', 8], ['low-dlco', 7], ['anemia', 4], ['obesity-low-erv', 7], ['bd-discordant', 8], ['central-airway', 8]];

function randomUint32() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0];
}
function randomCase(options) {
  const total = MIX.reduce((s, [, w]) => s + w, 0);
  let r = (randomUint32() / 4294967296) * total, archetype = MIX[0][0];
  for (const [a, w] of MIX) { r -= w; if (r <= 0) { archetype = a; break; } }
  const u = () => randomUint32() / 4294967296;
  const technique = options.technique === 'varies' ? (u() < 0.6 ? 'good' : u() < 0.7 ? 'fair' : 'poor') : options.technique;
  const panel = options.panel === 'varies' ? (u() < 0.8 ? 'full' : 'spirometry') : options.panel;
  const level = options.scenario === 'varies' ? (() => { const r = u(); return r < 0.25 ? 'none' : r < 0.65 ? 'light' : r < 0.9 ? 'moderate' : 'heavy'; })() : options.scenario;
  // About one case in twelve is a patient above 80 years, so that the upper age limit of the volume and TLCO equations is met in practice.
  const old = u() < 1 / 12 ? { age: 81 + Math.floor(u() * 15) } : {};
  return { seed: randomUint32(), archetype, severity: 1 + Math.floor(u() * 3), technique, panel, ...old, ...(level && level !== 'none' ? { scenarioLevel: level } : {}) };
}

function setUrl() {
  try {
    const url = new URL(location.href);
    url.search = buildSearch({ query: serializeDescriptor(state.case.descriptor), mode: state.mode, equation: state.spirometryEquation, qualityChallenge: state.stage.qualityChallenge, flags: state.flags, review: state.stage.review });
    history.replaceState(null, '', url);
  } catch { /* the address bar is a convenience */ }
}

function interpretations() {
  const a = interpret(state.case.report, state.resolve, state.spirometryEquation);
  const other = state.spirometryEquation === 'GLIglobal' ? 'GLI2012' : 'GLIglobal';
  const b = interpret(state.case.report, state.resolve, other);
  const cmp = compareEquations(state.case.report, state.resolve, 'GLI2012', 'GLIglobal');
  return { a, b, cmp };
}

const visibilityNow = () => (state.mods.visibility ?? fallbackVisibility)({ qualityChallenge: state.stage.qualityChallenge, stage: state.stage.stage });

/** Challenge items for the case under the displayed equation; recomputed only when the case, equation or challenge setting changes. */
function itemsNow(a) {
  if (!state.mods.buildChallenges || !state.rt) return [];
  const key = `${state.spirometryEquation}|${state.stage.qualityChallenge}|${state.stage.review}`;
  if (state.itemsCache?.case === state.case && state.itemsCache.key === key) return state.itemsCache.items;
  let items = [];
  try { items = state.mods.buildChallenges(state.case, { rt: state.rt, interp: a, qualityChallenge: state.stage.qualityChallenge, review: state.stage.review }) ?? []; } catch { items = []; }
  state.itemsCache = { case: state.case, key, items };
  return items;
}

/** Report model for the sheets, rebuilt only when the case, equation, grade visibility or palette changes. */
function modelNow(a, vis, { palette = PALETTES.white, interpretation = null } = {}) {
  const key = `${state.spirometryEquation}|${vis.showGradeColumns}|${palette.id}|${interpretation?.text ?? ''}`;
  if (state.modelCache?.case === state.case && state.modelCache.key === key) return state.modelCache.model;
  const model = buildReportModel(state.case, a, {
    equation: state.spirometryEquation, includeGrades: vis.showGradeColumns, resolve: state.resolve, palette,
    interpretationText: interpretation?.text ?? null, interpretationNotes: interpretation?.notes ?? [], interpretationParts: interpretation?.parts ?? null, interpretationSupporting: interpretation?.supporting ?? '',
  });
  state.modelCache = { case: state.case, key, model };
  return model;
}

function announce(text) {
  const el = $('#status');
  if (el) el.textContent = text;
}

/** The context of the practice area, from the state. The feedback is built only once the answers are checked. */
function practiceContext() {
  const c = state.case;
  const { a, b, cmp } = interpretations();
  const vis = visibilityNow();
  const stage = state.stage.stage;
  const sheetsWanted = Boolean(state.mods.summarySheetHtml || state.mods.detailsSheetHtml);
  const model = sheetsWanted ? modelNow(a, vis) : null;
  const items = itemsNow(a);
  state.feedback = stage === 3
    ? buildFeedback({ caseData: c, interp: a, interpOther: b, equation: state.spirometryEquation, responses: state.responses, items, scoreChallenge: state.mods.scoreChallenge, rt: state.rt, detailsOpened: state.stage.detailsOpened })
    : null;
  return {
    caseData: c, interp: a, cmp, equation: state.spirometryEquation, flags: state.flags,
    qualityChallenge: state.stage.qualityChallenge, review: state.stage.review, stage, scored: state.stage.scored, detailsOpen: state.detailsOpen,
    vis, canCheck: canCheck(state.stage), rt: state.rt, items, responses: state.responses,
    model, sheets: { summarySheetHtml: state.mods.summarySheetHtml, detailsSheetHtml: state.mods.detailsSheetHtml },
    palette: PAGE_PALETTE, figView: state.figView, showSchematic: state.showSchematic, resolve: state.resolve, feedback: state.feedback, wsView: state.wsView, wsChart: state.wsChart,
  };
}

/**
 * Draws the practice area from the state. `focus` is a selector to focus afterwards, because the markup is replaced. On a wide screen
 * the answer column keeps its scroll position through the redraw (a new case starts at the top), and the focused control is brought
 * into the column's view.
 */
function render({ focus = null, keepColumn = true } = {}) {
  if (!$('#panel-report').hidden) { renderReportView(); return; }
  const column = keepColumn ? $('#case .sheet-interp')?.scrollTop ?? 0 : 0;
  $('#case').innerHTML = renderPractice(practiceContext());
  syncWorkspace();
  const box = $('#case .sheet-interp');
  if (box && column) box.scrollTop = column;
  $('#tally').textContent = state.tally.answered ? `Cases checked: ${state.tally.answered}. Items matching the key: ${state.tally.matched} of ${state.tally.items}.` : '';
  $('#caseCode').value = location.href;
  fitSheets();
  if (focus) { const el = $(focus); el?.focus?.({ preventScroll: true }); keepInAnswerColumn(el); }
}

/** Scroll the wide-screen answer column (never the page) so that `el`, when it is in the column, is wholly in the column's view. */
function keepInAnswerColumn(el) {
  const box = el instanceof Element ? el.closest('#case[data-ws] .sheet-interp') : null;
  if (!box || box === el || box.scrollHeight <= box.clientHeight + 1) return;
  const b = box.getBoundingClientRect(), r = (el.closest('label, fieldset.row-q') ?? el).getBoundingClientRect(), pad = 8;
  if (r.bottom > b.bottom - pad) box.scrollTop += Math.min(r.bottom - b.bottom + pad, r.top - b.top - pad);
  else if (r.top < b.top + pad) box.scrollTop -= b.top + pad - r.top;
}

/** Whether the wide-screen workspace layout is the one on the screen. */
const wideWorkspace = () => Boolean($('#case[data-ws]')) && getComputedStyle($('#case')).display === 'grid';

/**
 * View attributes of the interpretation workspace (src/app/workspace.css) on the case area, which is not redrawn: `data-ws` when the
 * summary sheet is on the page, the report page beside the answers on a wide screen, and the narrow-screen disclosure of the tables
 * and curves. They change the screen layout only; the view buttons' pressed state follows.
 */
const NARROW = window.matchMedia('(max-width: 1199.98px)');
function syncWorkspace() {
  const c = $('#case');
  const on = Boolean(c.querySelector('.ws-bar'));
  c.toggleAttribute('data-ws', on);
  // The collapsed disclosure is a narrow-screen view: its attribute is set only while that layout applies (the state is kept for the
  // next narrow view), so a wide layout never depends on the engine re-evaluating the narrow media rules.
  if (on) { c.dataset.wsPage = state.wsView; c.dataset.wsChart = NARROW.matches ? state.wsChart : 'open'; } else { delete c.dataset.wsPage; delete c.dataset.wsChart; }
  for (const b of c.querySelectorAll('[data-ws-view]')) b.setAttribute('aria-pressed', String(b.dataset.wsView === state.wsView));
}

/**
 * Wide-screen choice of the report page beside the answers. Page 2 is opened the first time it is chosen, exactly as by the page-2
 * control (it is then recorded as opened, and prints as opened); choosing page 1 again changes the view only.
 */
function selectView(view) {
  if (view === 'details' && !state.detailsOpen) toggleDetails({ focus: null });
  state.wsView = view === 'details' ? 'details' : 'summary';
  syncWorkspace();
  announce(state.wsView === 'details' ? 'Page 2, the detailed report, is beside the answers.' : 'Page 1, the summary, is beside the answers.');
}

/** The narrow-screen disclosure: a view change only, so the form, its answers and the focused control are left as they are. */
function toggleChart(button) {
  state.wsChart = state.wsChart === 'collapsed' ? 'open' : 'collapsed';
  button.setAttribute('aria-expanded', String(state.wsChart === 'open'));
  // The control stays where it was in the window whatever the browser's scroll anchoring does with the content that collapses.
  const top = button.getBoundingClientRect().top;
  syncWorkspace();
  const moved = button.getBoundingClientRect().top - top;
  if (Math.abs(moved) > 0.5) window.scrollBy(0, moved);
  announce(state.wsChart === 'open' ? 'The report tables and curves are shown.' : 'The report tables and curves are hidden; the values for each question are beside it.');
}

/** Scale the summary sheet (816 px wide) to the width of the page; the sheet grows downward with the interpretation form. */
async function fitSheets() {
  const el = $('#summary-slot');
  if (!el || !state.mods.summarySheetHtml) return;
  try { (await import('../sheets/summary.js')).fitSheetScale(el, 1); } catch { /* the sheet stays at full size */ }
  // The scale changes the width of the boxes inside the sheet (the form is scaled back), so which of them overflow is decided again.
  markScrollRegions();
}
/**
 * A control that takes keyboard focus inside the wide-screen answer column, when the column scrolls, is brought wholly into the
 * column's view (only the column scrolls, never the page), so that the answer being given is not cut off at the column's edge. Focus
 * from a pointer is left alone: the control is already where the pointer is, and moving it under the pointer would misplace the click.
 */
document.addEventListener('focusin', (e) => { if (e.target instanceof Element && e.target.matches(':focus-visible')) keepInAnswerColumn(e.target); });
NARROW.addEventListener?.('change', () => syncWorkspace());
let fitPending = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(fitPending); fitPending = requestAnimationFrame(fitSheets); });

/** Selector of the control that has focus, for the figure view controls (which have no id) and for controls that do. */
function focusSelector(el) {
  if (!el || el === document.body) return null;
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.dataset?.figView) return `input[data-fig-view="${CSS.escape(el.dataset.figView)}"][value="${CSS.escape(el.value)}"]`;
  if (el.dataset?.figChip) return `input[data-fig-chip="${CSS.escape(el.dataset.figChip)}"][value="${CSS.escape(el.value)}"]`;
  return null;
}

/** The details sheet markup for the page now showing it (the Lab report view or page 2 of the practice page), with the current figure state. */
function currentDetailsHtml() {
  if (!$('#panel-report').hidden) {
    const { a } = interpretations();
    const vis = visibilityNow();
    return state.mods.detailsSheetHtml?.(state.reportModel, { rt: state.rt, caseData: state.case, interp: a, equation: state.spirometryEquation, palette: PAGE_PALETTE, showGrades: vis.showGradeColumns, views: state.figView, controls: true, resolve: state.resolve }) ?? '';
  }
  return state.mods.detailsSheetHtml ? detailsBodyHtml(practiceContext()) : '';
}

let announceTimer = 0;
/** One short, polite announcement after a run of changes (arrowing through the radios gives one message, not three). */
function announceLater(text) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => announce(text), 350);
}

/**
 * Redraw one panel of the details sheet in place after a view or chip change: the figure, and the chips when the view changed. The radio or the
 * checkbox the learner used is not replaced, so it keeps focus, its checked state and its place in the reading order of a screen reader; the answers, the scroll
 * position and (in the Lab report) the fit of the summary sheet are not touched. Returns false when the page holds no such parts (the card view), and the caller redraws.
 * @param {string} id panel id @param {{ chips: boolean }} o chips: the view changed, so the chip group appears, disappears or is redrawn
 */
function updatePanelInPlace(id, { chips }) {
  const root = !$('#panel-report').hidden ? $('#report-root') : $('#details-slot');
  const html = currentDetailsHtml();
  if (!root || !html) return false;
  const next = document.createElement('template');
  next.innerHTML = html;
  const oldFig = root.querySelector(`figure[data-figure-id="${CSS.escape(id)}"]`), newFig = next.content.querySelector(`figure[data-figure-id="${CSS.escape(id)}"]`);
  const oldBox = root.querySelector(`[data-fig-controls="${CSS.escape(id)}"]`), newBox = next.content.querySelector(`[data-fig-controls="${CSS.escape(id)}"]`);
  if (!oldFig || !newFig || !oldBox || !newBox) return false;
  oldFig.replaceWith(newFig);
  if (chips) {
    oldBox.querySelector('[data-fig-chips]')?.remove();
    const fresh = newBox.querySelector('[data-fig-chips]');
    if (fresh) oldBox.append(fresh);
  }
  const shown = oldBox.querySelectorAll('input[data-fig-chip]:checked').length;
  const view = oldBox.querySelector('input[data-fig-view]:checked')?.value;
  const noun = id === 'panel-pleth' ? 'trial' : 'maneuver';
  announceLater(`${id === 'panel-pleth' ? 'Plethysmography' : 'Spirometry'} panel: ${view === 'best' ? `best ${noun}` : `${shown} ${noun}${shown === 1 ? '' : 's'}, ${view === 'all' ? 'overlaid' : 'separate'}`}.`);
  return true;
}

/**
 * Redraws only page 2 (a figure view or chip change), so the answers, the checked state of the form and the scroll position stay as they
 * are, and the control the learner used keeps focus. In the Lab report view the report is redrawn, which holds no answers.
 */
function renderDetailsOnly() {
  const focus = focusSelector(document.activeElement);
  if (!$('#panel-report').hidden) { renderReportView(); if (focus) $(focus)?.focus?.({ preventScroll: true }); return; }
  const slot = $('#details-slot');
  if (!slot) return render();
  const ctx = practiceContext();
  const figs = $('#figs');
  if (figs && !state.mods.detailsSheetHtml) { figs.innerHTML = R.renderFigures(state.case, ctx.interp, { revealed: ctx.vis.showGradeColumns, showSchematic: state.showSchematic, figView: state.figView, resolve: state.resolve }); return; }
  slot.innerHTML = detailsBodyHtml(ctx);
  if (focus) $(focus)?.focus?.({ preventScroll: true });
}

function loadCase(descriptorLike, { mode = 'code', qualityChallenge = false, review = 'basic' } = {}) {
  state.case = buildCase(descriptorLike, state.datasets);
  $('#version').textContent = String(state.case.descriptor.v);
  state.mode = mode;
  state.rt = null;
  if (state.mods.buildRtReport) { try { state.rt = state.mods.buildRtReport(state.case); } catch { state.rt = null; } }
  state.figView = {};
  state.responses = emptyResponses();
  // The quality challenge needs the technologist's report; without it the page runs as with the challenge off.
  state.stage = createStage({ qualityChallenge: qualityChallenge && Boolean(state.rt), review });
  state.detailsOpen = false;
  state.wsView = 'summary';
  state.wsChart = 'open';
  state.feedback = null;
  state.itemsCache = null;
  setUrl();
  render({ keepColumn: false });
  announce('A new case is ready.');
  $('#case').scrollIntoView?.({ block: 'start' });
}

/** The quality challenge for a new case: the toolbar setting, with Varies drawn at random. */
function chosenQualityChallenge() {
  const v = $('#qc').value;
  return v === 'on' || (v === 'varies' && randomUint32() / 4294967296 < 0.5);
}

/** The review level chosen in the toolbar; anything but advanced is basic. It carries from case to case. */
const chosenReview = () => ($('#qd').value === 'advanced' ? 'advanced' : 'basic');

function newCase() {
  loadCase(randomCase({ technique: $('#technique').value, panel: $('#panel').value, scenario: $('#scenario').value }), { qualityChallenge: chosenQualityChallenge(), review: chosenReview() });
}

/**
 * A change of the review level. While the answers are open and nothing has been released (stage 1) it applies to the case on the page and
 * starts a fresh attempt at the quality items: their answers are cleared, the structured answers and the impression are kept. Once the
 * technologist's statement has been shown or the answers checked, the case keeps its level (disclosure has already happened) and the
 * toolbar setting applies to the next case.
 */
function changeReview(value) {
  if (!state.case) return;
  const next = setReview(state.stage, value);
  if (!canSetReview(state.stage)) { announce('The review level of this case is fixed once the statement is shown. The setting applies to the next case.'); return; }
  if (next === state.stage) return;
  state.stage = next;
  state.responses = { ...state.responses, challenge: {} };
  state.itemsCache = null;
  setUrl();
  render({ focus: '#qd' });
  announce(`${next.review === 'advanced' ? 'Maneuver-level' : 'Study-level'} quality review. The quality answers were cleared.`);
}

function checkAnswers(scored) {
  const next = checkStage(state.stage, { scored });
  if (next === state.stage) return;
  state.stage = next;
  render();
  if (scored) {
    state.tally = addToTally(state.tally, state.feedback);
    $('#tally').textContent = `Cases checked: ${state.tally.answered}. Items matching the key: ${state.tally.matched} of ${state.tally.items}.`;
    announce(`Answers checked: ${state.feedback.matched} of ${state.feedback.total} matched the key.`);
  } else announce('The key is shown.');
  $('#reveal')?.scrollIntoView?.({ block: 'start' });
}

function releaseStatement() {
  // In the basic review the release locks the one study-level answer, so it is refused while that answer is empty.
  if (state.stage.review === 'basic' && state.stage.qualityChallenge && !state.responses.challenge.studyInterpretable) {
    announce('Answer the study-level question first; showing the statement locks it.');
    return;
  }
  const next = showStatement(state.stage);
  if (next === state.stage) return;
  state.stage = next;
  // The statement is printed in the comment box of page 1, so the wide-screen view returns to page 1 (page 2 stays open), the note
  // is brought into the answer column's view, and the page scrolls (as little as it must) to show the comment box beside it.
  state.wsView = 'summary';
  render({ focus: '#statement-note' });
  if (wideWorkspace()) $('#case .sheet-comments')?.scrollIntoView({ block: 'nearest' });
  announce('The technologist’s statement is shown in the comment box on page 1.');
}

/**
 * Open or close page 2. The page-2 control and its slot take what a full redraw would give them (detailsAreaHtml, which renderPractice
 * also uses; nothing else on the page depends on whether page 2 is open): the control's expanded state, the slot's hidden state and
 * content. The control keeps its node and focus, and the form keeps its node, its answers, the caret of the impression and its scroll.
 */
function toggleDetails({ focus = '#toggle-details' } = {}) {
  state.detailsOpen = !state.detailsOpen;
  if (state.detailsOpen) state.stage = openDetails(state.stage);
  state.wsView = state.detailsOpen ? 'details' : 'summary';
  const button = $('#toggle-details'), slot = $('#details-slot');
  if (!button || !slot) { render({ focus }); return; }
  const next = document.createElement('template');
  next.innerHTML = detailsAreaHtml(practiceContext());
  button.setAttribute('aria-expanded', next.content.querySelector('#toggle-details').getAttribute('aria-expanded'));
  const fresh = next.content.querySelector('#details-slot');
  slot.hidden = fresh.hidden;
  slot.replaceChildren(...fresh.childNodes);
  syncWorkspace();
  if (focus && document.activeElement !== $(focus)) $(focus)?.focus({ preventScroll: true });
}

/** The page settings that ride in the address of the printable report page: the quality challenge as set for the case, and the flags. */
const linkSettings = () => ({ qualityChallenge: state.stage.qualityChallenge, review: state.stage.review, flags: state.flags, stage: state.stage.qualityChallenge ? state.stage.stage : 1 });

/** Lab report view: the same case and spirometry equation as the summary and details sheets, for printing and download. Nothing from the key appears before the visibility rule releases it. */
function renderReportView() {
  if (!state.case) return;
  const { a, cmp } = interpretations();
  const vis = visibilityNow();
  const revealed = state.stage.stage === 3;
  const interpretation = revealed && state.reportInterp ? interpretationFor(state.case, a, cmp) : null;
  const sheets = state.mods.summarySheetHtml || state.mods.detailsSheetHtml;
  // The sheets draw with the page palette, whose colors are theme variables; the model keeps the white palette, which the downloads use.
  const palette = PAGE_PALETTE;
  const model = buildReportModel(state.case, a, {
    equation: state.spirometryEquation, includeGrades: vis.showGradeColumns, resolve: state.resolve,
    palette: 'white',
    interpretationText: interpretation?.text ?? null, interpretationNotes: interpretation?.notes ?? [], interpretationParts: interpretation?.parts ?? null, interpretationSupporting: interpretation?.supporting ?? '',
  });
  state.reportModel = model;
  if (sheets) {
    const common = { rt: state.rt, caseData: state.case, interp: a, equation: state.spirometryEquation, palette };
    const summary = state.mods.summarySheetHtml ? state.mods.summarySheetHtml(model, { ...common, flags: state.flags, showQualityLines: vis.showQualityLines }) : `<p class="muted">${'Summary sheet not available in this build.'}</p>`;
    const details = state.mods.detailsSheetHtml ? state.mods.detailsSheetHtml(model, { ...common, showGrades: vis.showGradeColumns, views: state.figView, controls: true, resolve: state.resolve }) : `<p class="muted">${'Details sheet not available in this build.'}</p>`;
    const link = model.meta.caseToken ? `<p class="no-print"><a href="${esc(reportPageHref(model, linkSettings()))}">Open the printable report page</a></p>` : '';
    const statement = state.mods.interpretationSectionHtml?.(model) ?? '';
    // The print rules are the report page's: edge-to-edge summary sheet, then flowing pages with margins and a page number.
    $('#report-root').innerHTML = `${link}<div class="sheet-wrap">${summary}<div class="report-flow pft-report rp-flow">${details}${statement}</div></div><style>${pageRulesCss(model, 'Lab report view')}</style>`;
  } else {
    $('#report-root').innerHTML = renderReportHtml(model, { interactive: true, settings: linkSettings() });
  }
  if (sheets && state.fitContent) {
    state.fitContent($('#report-root'));
    // The first fit can precede the web font; the sheet is fitted again once fonts are ready.
    reportFontsReady().then(() => { if (!$('#panel-report').hidden) state.fitContent($('#report-root')); });
  }
  $('#report-eq').value = state.spirometryEquation;
  $('#report-interp').disabled = !revealed;
  $('#report-interp').checked = revealed && state.reportInterp;
  $('#report-hint').hidden = revealed;
}

function showTab(name) {
  for (const t of document.querySelectorAll('.tabs [role=tab]')) t.setAttribute('aria-selected', String(t.dataset.tab === name));
  for (const p of document.querySelectorAll('.panel')) p.hidden = p.id !== `panel-${name}`;
  document.body.classList.toggle('report-active', name === 'report');
  // The sheets of the practice and report views are never in the page together, so that figure definitions with the same ids do not collide.
  if (name === 'report') { $('#case').innerHTML = ''; syncWorkspace(); renderReportView(); }
  else { $('#report-root').innerHTML = ''; if (state.case) render(); }
}

function addSheetStyles() {
  if (document.querySelector('link[data-sheets-css]')) return Promise.resolve();
  // The details sheet's own rules (running header, figure frames, pagination) are the ones the report page loads. The fit of the fixed
  // summary sheet measures laid-out content, so the page waits for the rules.
  return Promise.all(['./src/sheets/sheets.css', './src/sheets/details.css'].map((href) => new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.sheetsCss = '1';
    link.onload = link.onerror = () => resolve();
    document.head.appendChild(link);
  })));
}

async function boot() {
  $('#version').textContent = String(GENERATOR_VERSION);
  $('#method').innerHTML = R.renderMethod(GENERATOR_VERSION);
  state.datasets = await loadDatasets();
  state.resolve = createReference(state.datasets).resolveReference;
  // The sheets, the technologist's report and the challenge list come from other modules; a build without one still works.
  state.mods = await loadOptionalModules({
    summary: () => import('../sheets/summary.js'),
    details: () => import('../sheets/details.js'),
    rt: () => import('../core/rt-report.js'),
    challenges: () => import('../challenges/index.js'),
    visibility: () => import('../challenges/visibility.js'),
  });
  if (state.mods.summarySheetHtml || state.mods.detailsSheetHtml) await addSheetStyles();
  // The fit of the fixed summary sheet runs synchronously at every redraw of the Lab report view (it must hold when the page prints), so the helper is held here.
  try { state.fitContent = (await import('../sheets/summary.js')).fitSheetContent; } catch { state.fitContent = null; }
  bindFigureDownloads($('#case'), () => R.figureCaseData(state.case, interpretations().a, { revealed: state.stage.stage === 3, showSchematic: state.showSchematic, figView: state.figView, resolve: state.resolve }));

  // The practice page and the report page share the equation in the address; the quality challenge and the flag setting ride beside the case.
  const addr = parseAddress(location.search);
  if (addr.equation) state.spirometryEquation = addr.equation;
  state.flags = addr.flags;
  $('#flags').value = state.flags;
  if (addr.kind) $('#qc').value = addr.qualityChallenge ? 'on' : 'off';
  $('#qd').value = addr.review;
  try {
    if (addr.kind === 'code') loadCase(parseDescriptor(decodeCase(addr.code)), { mode: 'code', qualityChallenge: addr.qualityChallenge, review: addr.review });
    else if (addr.kind === 'plain') loadCase(parseDescriptor(addr.plainQuery), { mode: 'plain', qualityChallenge: addr.qualityChallenge, review: addr.review });
    else newCase();
  } catch (e) {
    const msg = String(e.message).replace(/[<>&"']/g, '');
    $('#case').innerHTML = `<section class="card"><h2>This case link cannot be opened</h2><p>${msg}</p><p>Start a new case with the button above.</p></section>`;
  }

  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'new-case') newCase();
    else if (t.id === 'check-answers') checkAnswers(true);
    else if (t.id === 'show-key') checkAnswers(false);
    else if (t.id === 'show-statement') releaseStatement();
    else if (t.id === 'toggle-details') toggleDetails();
    else if (t.id === 'ws-chart-toggle') toggleChart(t);
    else if (t.dataset.wsView) selectView(t.dataset.wsView);
    else if (t.id === 'copy-link') navigator.clipboard?.writeText(location.href).then(() => { t.textContent = 'Copied'; setTimeout(() => (t.textContent = 'Copy case link'), 1500); }).catch(() => $('#caseCode').select());
    else if (t.dataset.tab) showTab(t.dataset.tab);
    else if (t.id === 'report-print') printReport();
    else if (t.id === 'report-csv') downloadCsv(reportFilename(state.reportModel, 'csv'), toCsv(state.reportModel));
    else if (t.id === 'report-csv-wide') downloadCsv(reportFilename(state.reportModel, 'csv', 'wide'), toCsv(state.reportModel, { layout: 'wide' }));
    else if (t.id === 'report-html') downloadReportHtml(state.reportModel);
    else if (t.dataset.copyTable) {
      const table = allTables(state.reportModel).find((x) => x.id === t.dataset.copyTable);
      copyTable(table).then((how) => { t.textContent = how ? 'Copied' : 'Copy failed'; setTimeout(() => (t.textContent = 'Copy table'), 1500); });
    }
  });
  document.addEventListener('submit', (e) => e.preventDefault());
  document.addEventListener('input', (e) => {
    if (e.target.id === 'impression') state.responses = applyChange(state.responses, { name: 'impression', value: e.target.value });
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'report-eq') { state.spirometryEquation = t.value; setUrl(); render({ focus: '#report-eq' }); }
    else if (t.id === 'report-interp') { state.reportInterp = t.checked; renderReportView(); }
    else if (t.name === 'eq') { state.spirometryEquation = t.value; setUrl(); render({ focus: `input[name=eq][value=${t.value}]` }); }
    else if (t.id === 'flags') { state.flags = t.value === 'none' ? 'none' : 'lln'; setUrl(); render(); }
    else if (t.id === 'qc') {
      // On and Off apply to the case on the page until its answers are checked; Varies is drawn at the next new case.
      if (t.value !== 'varies' && state.case) {
        if (t.value === 'on' && !state.stage.qualityChallenge && !canEnableQualityChallenge(state.stage)) {
          // The grades or the statement were already shown for this case: it continues without the challenge, and the setting applies to the next case.
          announce('This case has already shown the grades and the statement, so it continues without the quality challenge. The setting applies to the next case.');
          return;
        }
        state.stage = setQualityChallenge(state.stage, t.value === 'on'); state.itemsCache = null; setUrl(); render();
      }
    }
    else if (t.id === 'qd') changeReview(t.value);
    else if (t.id === 'schematic') { state.showSchematic = t.checked; render(); }
    else if (t.dataset?.figView) {
      const id = t.dataset.figView;
      state.figView[id] = { ...state.figView[id], view: t.value };
      if (!updatePanelInPlace(id, { chips: true })) renderDetailsOnly();
    } else if (t.dataset?.figChip) {
      const id = t.dataset.figChip;
      const boxes = [...document.querySelectorAll(`input[data-fig-chip="${id}"]`)];
      const selected = boxes.filter((b) => b.checked).map((b) => Number(b.value));
      state.figView[id] = { ...state.figView[id], selected: selected.length ? selected : [Number(t.value)] };
      if (selected.length === 0) t.checked = true; // the last chip cannot be switched off: a panel always draws something
      if (!updatePanelInPlace(id, { chips: false })) renderDetailsOnly();
    } else if (t.closest?.('#answer-form') && t.name) {
      const checkedValues = t.type === 'checkbox' ? [...document.querySelectorAll(`#answer-form input[name="${CSS.escape(t.name)}"]:checked`)].map((x) => x.value) : [];
      state.responses = applyChange(state.responses, { name: t.name, type: t.type, value: t.value, checkedValues });
    }
  });
}

// Figures print on white whatever the on-screen panel choice.

boot();
