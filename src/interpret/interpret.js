/**
 * Interpretation of a simulated report, following the ATS/ERS 2022 strategy as coded in SPEC.md.
 *
 * The engine is a pure function of reported values and the resolved references. It returns a
 * structured key. Items whose rule has not been checked against the 2022 statement are marked
 * `scored: false` or carry a `verification` field, so the learner pages can say so.
 *
 * Z-scores decide every label; percent predicted is reported but never used to classify.
 */
import { INTERPRETATION_2022 as S22 } from '../core/standards.js';
import { atMost, atLeast } from '../core/comparison.js';

export const LLN_Z = S22.llnZ.value; // -1.645
export const BORDERLINE_BAND = 0.25; // z units either side of a limit (SPEC default, confirmed by the project physician)

/**
 * Indices whose high side the engine acts on: TLC above the ULN (hyperinflation), RV or RV/TLC above the ULN (air trapping), a raised
 * DLCO and a high KCO in the VA-KCO subtype. The graphics draw an upper limit for these and no others; FVC, FEV1, FEV1/FVC and VA
 * are read on the lower side only (labelOf can return 'high' for them, and nothing is made of it). The one definition, imported by every graphic and flag.
 */
export const TWO_SIDED = new Set(['tlc', 'rv', 'rv_tlc', 'dlco', 'kco']);

export const labelOf = (z) => (z < LLN_Z ? 'low' : z > -LLN_Z ? 'high' : 'normal');
export const borderlineOf = (z) => Math.abs(z - LLN_Z) <= BORDERLINE_BAND || Math.abs(z + LLN_Z) <= BORDERLINE_BAND;

/** Impairment bins, ERS/ATS 2022 Fig 7 / 2024 clarification. Full-precision boundaries resolve rounded prose; normal-FEV1 obstruction is mild. */
export function severityOf(z) {
  if (z >= -2.5) return 'mild';
  if (z >= -4.0) return 'moderate';
  return 'severe';
}

const SEVERITY_BANDS = ['mild', 'moderate', 'severe'];
/**
 * Bands accepted besides the key when the z-score, as printed to two decimals, is at a cut point: the 2022 text gives the cut points to
 * reporting precision: only a printed -2.50 or -4.00 admits its adjacent grade. This is a display-scoring convention, not a diagnostic bin.
 * The key is unchanged.
 */
export function severityAlso(severity) {
  if (!severity || !Number.isFinite(severity.z) || !(severity.scored || severity.notGraded)) return [];
  const z2 = Number(severity.z.toFixed(2));
  const near = (lo, hi) => z2 >= lo - 1e-9 && z2 <= hi + 1e-9;
  const pairs = [[near(-2.5, -2.5), 0], [near(-4.0, -4.0), 1]];
  const out = [];
  for (const [hit, i] of pairs) if (hit && (SEVERITY_BANDS[i] === severity.id || SEVERITY_BANDS[i + 1] === severity.id)) out.push(SEVERITY_BANDS[i] === severity.id ? SEVERITY_BANDS[i + 1] : SEVERITY_BANDS[i]);
  return out;
}

/** Legacy response ID retained for old quiz records; no longer emitted by the corrected engine. */
export const FEV1_NORMAL = 'fev1-normal';

export const PATTERNS = {
  normal: 'Normal',
  obstruction: 'Obstruction',
  'obstruction-low-fvc': 'Obstruction with low FVC (volumes needed)',
  restriction: 'Restriction',
  mixed: 'Mixed obstruction and restriction',
  nonspecific: 'Preserved ratio, low FVC or FEV₁, TLC not low (nonspecific)',
  prism: 'Preserved-ratio spirometric impairment (TLC needed)',
  indeterminate: 'Not interpretable',
};

const SPIRO = ['fev1', 'fvc', 'fev1_fvc'];
const VOLS = ['tlc', 'rv', 'rv_tlc', 'vc', 'frc', 'erv', 'ic'];

/**
 * @typedef {object} Report
 * @property {{ age: number, sex: 'M'|'F', heightCm: number, group: string, weightKg: number, hbGdl: number }} patient
 * @property {{ fev1: number|null, fvc: number|null, post: { fev1: number|null, fvc: number|null }|null }} spirometry liters
 * @property {{ tlc: number, rv: number, vc: number, frc: number, erv: number, ic: number }|null} volumes liters
 * @property {{ dlcoAdjusted: number, va: number }|null} dlco DLCO already corrected for hemoglobin (mL/min/mmHg), VA in liters
 * @property {{ fev1: string, fvc: string, postFev1?: string, postFvc?: string }} grades
 * @property {{ pef: number|null, fef2575: number|null, post: { pef: number|null, fef2575: number|null }|null }} [flows] L/s; generator version 6
 * @property {{ id: string }} [loop] contour of the flow-volume loop (loop.js); its id is copied into key.loop
 * @property {string[]} [caveatIds] ids of the scenario caveats a careful interpreter states; copied into key.caveatIds
 */

/**
 * @param {Report} report
 * @param {(measure: string, patient: object, family?: string) => object} resolve resolveReference from gli.js
 * @param {'GLI2012'|'GLIglobal'} spirometryEquation
 * @param {{ generatorKey?: boolean }} [opts] generatorKey: the generator's self-check form (case.anchorKey), whose severity is always the FEV1 band
 */
export function interpret(report, resolve, spirometryEquation = 'GLIglobal', opts = {}) {
  const { patient } = report;
  const measures = {};
  const add = (name, measure, measured, extra = {}) => {
    if (measured === null || measured === undefined || !Number.isFinite(measured)) return;
    const r = resolve(measure, { ...patient, measured }, spirometryEquation);
    if (!r.available || !Number.isFinite(r.z)) { measures[name] = { measure, value: measured, available: false, reason: r.fallbackReason ?? 'reference-result-unavailable', equationId: r.equationId }; return; }
    measures[name] = {
      measure, value: measured, predicted: r.predicted, lln: r.lln, uln: r.uln, z: r.z, percentPredicted: r.percentPredicted,
      label: labelOf(r.z), borderline: borderlineOf(r.z), equationId: r.equationId, matched: r.matched, fallbackReason: r.fallbackReason, ...(r.ageClamped ? { ageClamped: true, ageUsed: r.ageUsed } : {}), ...extra,
    };
  };
  const sp = report.spirometry;
  add('fev1', 'fev1', sp.fev1);
  add('fvc', 'fvc', sp.fvc);
  if (sp.fev1 && sp.fvc) add('fev1_fvc', 'fev1_fvc', sp.fev1 / sp.fvc);
  const v = report.volumes;
  if (v) {
    add('tlc', 'tlc', v.tlc); add('rv', 'rv', v.rv); add('rv_tlc', 'rv_tlc', Number.isFinite(v.rv) && v.tlc > 0 ? (100 * v.rv) / v.tlc : null);
    add('vc', 'vc', v.vc); add('frc', 'frc', v.frc); add('erv', 'erv', v.erv); add('ic', 'ic', v.ic);
  }
  const dl = report.dlco;
  if (dl) { add('dlco', 'dlco', dl.dlcoAdjusted); add('va', 'va', dl.va); add('kco', 'kco', Number.isFinite(dl.dlcoAdjusted) && dl.va > 0 ? dl.dlcoAdjusted / dl.va : null); }

  const m = measures;
  const low = (k) => m[k]?.available !== false && m[k]?.label === 'low';
  const have = (k) => m[k] && m[k].available !== false;
  const flags = [];

  // ------------- pattern -------------
  let pattern;
  if (!have('fev1') || !have('fvc') || !have('fev1_fvc')) pattern = 'indeterminate';
  else {
    const ratioLow = low('fev1_fvc');
    const spiroLow = low('fvc') || low('fev1');
    const tlcKnown = have('tlc');
    if (ratioLow) {
      if (tlcKnown) pattern = low('tlc') ? 'mixed' : 'obstruction';
      else pattern = low('fvc') ? 'obstruction-low-fvc' : 'obstruction';
    } else if (tlcKnown && low('tlc')) pattern = 'restriction';
    else if (spiroLow) pattern = tlcKnown ? 'nonspecific' : 'prism';
    else pattern = 'normal';
  }
  if (opts.generatorKey) {
    // Historical generator-v2 anchor metadata; not used as the learner interpretation.
    if (tlcFlag(m, 'tlc')) flags.push({ id: 'hyperinflation', text: 'TLC above the upper limit of normal (hyperinflation).', verification: 'definition unverified' });
    if ((have('rv') && m.rv.label === 'high') || (have('rv_tlc') && m.rv_tlc.label === 'high')) flags.push({ id: 'air-trapping', text: 'RV or RV/TLC above the upper limit of normal (air trapping).', verification: 'definition unverified' });
  } else {
    const highRatio = have('rv_tlc') && m.rv_tlc.label === 'high';
    const source = 'ERS/ATS 2022 Figure 10, Table 7 and pp20–22; FRC/TLC reference unavailable in this port';
    if (tlcFlag(m, 'tlc')) flags.push(highRatio
      ? { id: 'possible-hyperinflation', text: 'TLC and RV/TLC are above their upper limits, with possible hyperinflation; the FRC/TLC reference is unavailable, so this does not establish the full Table 7 classification.', verification: source }
      : { id: 'high-tlc', text: 'TLC above its upper limit. Increased TLC alone does not establish hyperinflation; fractional volumes and context are needed.', verification: source });
    if (highRatio) flags.push({ id: low('tlc') ? 'high-rv-tlc' : 'air-trapping', text: 'RV/TLC above its upper limit. Gas trapping is one explanation; restriction, muscle weakness and effort also affect this ratio.', verification: source });
    else if (have('rv') && m.rv.label === 'high') flags.push({ id: 'high-rv', text: 'RV above its upper limit; review fractional volumes, technique and clinical context.', verification: source });
  }
  if (have('erv') && low('erv')) flags.push({ id: 'low-erv', text: `Low ERV; BMI ${(patient.weightKg / (patient.heightCm / 100) ** 2).toFixed(1)} kg/m².`, verification: 'finding, not a pattern' });

  if (report.dlcoQuality && report.dlcoQuality.status !== 'repeatable') flags.push({ id: 'dlco-measurement-limited', text: `DLCO session ${report.dlcoQuality.status}; ${report.dlcoQuality.status === 'qualified' ? 'interpret the reported values with caution' : 'no diffusion classification is possible'}.`, details: report.dlcoQuality.warnings, verification: 'ERS/ATS 2017 measurement Table 3 and reporting' });
  if (report.volumeQuality && (report.volumeQuality.status !== 'reported' || !['A', 'B'].includes(report.volumeQuality.grade))) flags.push({ id: 'volume-measurement-limited', text: `Lung volumes ${report.volumeQuality.status}, overall grade ${report.volumeQuality.grade ?? 'unassigned'}; interpret available values with qualification. ${report.volumeQuality.warnings.join(' ')}`, verification: 'ERS/ATS 2023 reporting and quality qualification' });

  // ------------- severity -------------
  let severity = null;
  if (['obstruction', 'obstruction-low-fvc'].includes(pattern) && have('fev1')) {
    const fev1WithinLimits = m.fev1.label !== 'low';
    if (opts.generatorKey) {
      // The generator's own check of its archetype targets (case.anchorKey) keeps the severity band of FEV1 whatever the label of the learner's key, so that the case and its hashes do not depend on the key's wording.
      severity = { id: severityOf(m.fev1.z), basis: 'FEV1 z-score', z: m.fev1.z, scored: true, fev1WithinLimits, verification: 'bands per secondary sources; boundary rule unresolved' };
    } else {
      severity = { id: severityOf(m.fev1.z), basis: 'FEV1 z-score', measure: 'fev1', z: m.fev1.z, scored: true, fev1WithinLimits,
        verification: 'ERS/ATS 2022 Figure 7 and authors clarification 2024 (doi:10.1183/13993003.00055-2024): low ratio with normal FEV1 is mild obstruction; continuous bins resolve rounded prose' };
    }
  } else if (pattern === 'restriction' && !opts.generatorKey && have('tlc')) {
    severity = { id: severityOf(m.tlc.z), basis: 'TLC z-score', measure: 'tlc', z: m.tlc.z, scored: true,
      verification: 'ERS/ATS 2022 Figure 7 and authors clarification 2024: TLC grades restrictive impairment; continuous bins resolve rounded prose' };
  } else if (pattern !== 'normal' && pattern !== 'indeterminate') {
    severity = { id: null, basis: 'No single composite severity grade for this pattern', scored: false, perMeasure: Object.fromEntries(['fev1', 'fvc', 'tlc'].filter(have).map((k) => [k, m[k].z >= LLN_Z ? 'within limits' : severityOf(m[k].z)])) };
  }

  // ------------- bronchodilator -------------
  let bd = null;
  if (sp.post && have('fev1') && have('fvc') && sp.post.fev1 && sp.post.fvc) {
    const dFev1 = sp.post.fev1 - sp.fev1, dFvc = sp.post.fvc - sp.fvc;
    const boundaryPercent = (x) => !opts.generatorKey && atLeast(x, 10) && atMost(x, 10) ? 10 : x;
    const pctPred = { fev1: boundaryPercent((100 * dFev1) / m.fev1.predicted), fvc: boundaryPercent((100 * dFvc) / m.fvc.predicted) };
    const pctBase = { fev1: (100 * dFev1) / sp.fev1, fvc: (100 * dFvc) / sp.fvc };
    const rule2022 = pctPred.fev1 > 10 || pctPred.fvc > 10;
    // Select inclusive Table 9 thresholds (ATS/ERS 2005 p960); adjacent prose differs on equality.
    const rule2005 = (atLeast(pctBase.fev1, 12) && atLeast(dFev1, 0.2)) || (atLeast(pctBase.fvc, 12) && atLeast(dFvc, 0.2));
    bd = {
      dFev1, dFvc, pctPred, pctBase,
      rule2022: { significant: rule2022, which: [pctPred.fev1 > 10 && 'FEV1', pctPred.fvc > 10 && 'FVC'].filter(Boolean), verification: opts.generatorKey ? 'threshold from secondary sources; inclusive or exclusive boundary unresolved' : 'ERS/ATS 2022 Table 1: change above 10% of the predicted value in FEV1 or FVC (strict comparison)' },
      rule2005: { significant: rule2005, verification: 'ATS/ERS 2005 Table 9 inclusive >=12% baseline AND >=200 mL; selected table convention, prose differs; machine-equality tolerance only', which: [atLeast(pctBase.fev1, 12) && atLeast(dFev1, 0.2) && 'FEV1', atLeast(pctBase.fvc, 12) && atLeast(dFvc, 0.2) && 'FVC'].filter(Boolean) },
      rulesAgree: rule2022 === rule2005,
      postRatio: sp.post.fev1 / sp.post.fvc,
      discordant: (dFev1 > 0) !== (dFvc > 0) || Math.abs(pctPred.fvc - pctPred.fev1) > 8,
    };
  }

  // ------------- diffusing capacity -------------
  let dlco = null;
  if (have('dlco')) {
    const cat = m.dlco.label === 'low' ? 'reduced' : m.dlco.label === 'high' ? 'raised' : 'normal';
    let subtype = null;
    if (cat === 'reduced' && have('va') && have('kco')) {
      const vaLow = m.va.label === 'low', kcoLow = m.kco.label === 'low', kcoHigh = m.kco.label === 'high';
      subtype = vaLow && kcoLow ? 'both-low' : vaLow && kcoHigh ? 'low-va-high-kco' : vaLow ? 'low-va-normal-kco' : kcoLow ? 'low-kco-preserved-va' : 'low-dlco-only';
    }
    if (cat === 'normal' && have('va') && have('kco') && m.va.label === 'low' && m.kco.label === 'normal') subtype = 'normal-kco-at-low-va';
    dlco = { category: cat, severity: cat === 'reduced' ? severityOf(m.dlco.z) : null, severityVerification: opts.generatorKey ? 'unverified' : 'ERS/ATS 2022 Figure 7 and authors clarification 2024: DLCO grades diffusion impairment; continuous bins resolve rounded prose', subtype, vaOverTlc: have('tlc') && have('va') ? m.va.value / m.tlc.value : null };
  }

  const quality = report.grades ?? {};
  const limited = ['fev1', 'fvc'].some((k) => ['D', 'E', 'U', 'F'].includes(quality[k]));
  const key = {
    pattern,
    severity: severity?.scored ? severity.id : severity?.notGraded ?? null,
    gradeFev1: quality.fev1 ?? null,
    gradeFvc: quality.fvc ?? null,
    bronchodilator: bd ? (bd.rule2022.significant ? 'significant' : 'not-significant') : null,
    dlco: dlco ? dlco.category : report.dlco || report.dlcoQuality ? 'unavailable' : null,
  };
  // Scenario caveats the laboratory record supports (src/scenarios); absent for a plain case.
  const also = opts.generatorKey ? [] : severityAlso(severity);
  if (also.length) key.severityAlso = also;
  if (report.caveatIds?.length) key.caveatIds = [...new Set(report.caveatIds)].sort();
  if (report.loop) key.loop = report.loop.id;
  // Reference values of the flows are printed beside the measured ones. They carry no label, because neither flow classifies (ERS/ATS 2022).
  const flowRef = (o) => Object.fromEntries(['pef', 'fef2575'].filter((k) => Number.isFinite(o?.[k])).map((k) => [k, { ...resolve(k, { ...patient, measured: o[k] }, spirometryEquation), value: o[k] }]));
  const flows = report.flows && !opts.generatorKey ? { ...flowRef(report.flows), post: report.flows.post ? flowRef(report.flows.post) : null } : null;
  const patternReason = pattern === 'indeterminate' && SPIRO.some((k) => m[k]?.available === false) ? 'reference-unavailable' : null;
  return { spirometryEquation, measures, pattern, ...(patternReason ? { patternReason } : {}), patternLabel: PATTERNS[pattern], flags, severity, bd, dlco, qualityLimited: limited, ...(flows ? { flows } : {}), key };
}

function tlcFlag(m, k) { return m[k] && m[k].available !== false && m[k].label === 'high'; }

/**
 * Compare the same report under two spirometry equations. Volumes and TLCO use the same
 * equations in both runs, so any change is attributable to the spirometry equation.
 */
export function compareEquations(report, resolve, a = 'GLI2012', b = 'GLIglobal') {
  const ia = interpret(report, resolve, a), ib = interpret(report, resolve, b);
  const changes = [];
  for (const k of ['fev1', 'fvc', 'fev1_fvc']) {
    const x = ia.measures[k], y = ib.measures[k];
    if (x && y && x.available !== false && y.available !== false && (x.label !== y.label)) changes.push({ measure: k, from: x.label, to: y.label, zA: x.z, zB: y.z });
  }
  const borderline = ['fev1', 'fvc', 'fev1_fvc'].filter((k) => ia.measures[k]?.borderline || ib.measures[k]?.borderline);
  return {
    a: ia, b: ib,
    labelChanges: changes,
    patternChanged: ia.pattern !== ib.pattern,
    severityChanged: (ia.severity?.id ?? null) !== (ib.severity?.id ?? null),
    bronchodilatorChanged: (ia.bd?.rule2022.significant ?? null) !== (ib.bd?.rule2022.significant ?? null),
    borderline,
  };
}
