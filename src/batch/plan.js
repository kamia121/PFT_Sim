/**
 * Batch planning: a set of 1 to 10 cases for a teaching session, drawn from case types and encounter issues chosen by the
 * instructor. The plan is a pure function of its options (the batch seed included), the reference datasets and the resolver,
 * so the same options give the same cases; each planned case is an ordinary descriptor, and the batch address carries only the
 * case codes.
 *
 * A case type is either a pattern of the interpretation key (normal, obstruction, PRISm, nonspecific, ...) or an archetype whose
 * finding lies outside the pattern (isolated low DLCO, anemia, obesity, discordant bronchodilator response). For a key pattern,
 * cases are drawn from the archetypes and tests that usually produce it and kept only when the key under the chosen spirometry
 * equation gives that pattern, with the issue applied; the source lists are a sampling convenience, and acceptance is decided by
 * the interpreter alone. PRISm and obstruction with a low FVC exist only without lung volumes, so those types draw spirometry-only
 * cases; restriction, mixed and nonspecific need a measured TLC and draw the full panel.
 *
 * Issues are encounter scenarios forced by id (descriptor key `si`). The scenario layer applies a forced id without testing its
 * applicability predicate, so the planner tests it here and redraws until the issue applies to the case.
 */
import { createStream } from '../core/prng.js';
import { resolveDescriptor, TECHNIQUE_LEVELS } from '../core/descriptor.js';
import { buildCase } from '../core/case.js';
import { interpret } from '../interpret/interpret.js';
import { getScenario, compatible } from '../scenarios/library.js';
import { shuffled } from '../quiz/shuffle.js';

export const MAX_BATCH = 10;
/** Draws per case before the planner gives up on a type and issue pair. */
export const MAX_ATTEMPTS = 400;

/**
 * @typedef {object} CaseType
 * @property {string} id @property {string} short name in the case list @property {string} label
 * @property {string[]} archetypes sources drawn from
 * @property {'full'|'spirometry'|null} panel tests; null draws the full panel in four cases of five
 * @property {string|null} keyPattern the key's pattern a case must have, or null when the archetype defines the type
 */
/** @type {CaseType[]} */
export const CASE_TYPES = [
  { id: 'normal', short: 'Normal', label: 'Normal', archetypes: ['normal'], panel: null, keyPattern: 'normal' },
  { id: 'obstruction', short: 'Obstruction', label: 'Obstruction', archetypes: ['obstruction'], panel: null, keyPattern: 'obstruction' },
  { id: 'obstruction-low-fvc', short: 'Obstruction, low FVC', label: 'Obstruction with low FVC, no lung volumes', archetypes: ['obstruction', 'mixed'], panel: 'spirometry', keyPattern: 'obstruction-low-fvc' },
  { id: 'prism', short: 'PRISm', label: 'PRISm (preserved-ratio impaired spirometry, no lung volumes)', archetypes: ['nonspecific', 'restriction-parenchymal', 'restriction-extraparenchymal'], panel: 'spirometry', keyPattern: 'prism' },
  { id: 'nonspecific', short: 'Nonspecific', label: 'Nonspecific pattern (low FVC or FEV₁, preserved ratio, TLC not low)', archetypes: ['nonspecific'], panel: 'full', keyPattern: 'nonspecific' },
  { id: 'restriction', short: 'Restriction', label: 'Restriction', archetypes: ['restriction-parenchymal', 'restriction-extraparenchymal'], panel: 'full', keyPattern: 'restriction' },
  { id: 'mixed', short: 'Mixed', label: 'Mixed obstruction and restriction', archetypes: ['mixed'], panel: 'full', keyPattern: 'mixed' },
  { id: 'low-dlco', short: 'Isolated low DLCO', label: 'Isolated low DLCO', archetypes: ['low-dlco'], panel: 'full', keyPattern: null },
  { id: 'anemia', short: 'Anemia', label: 'Anemia (hemoglobin-adjusted DLCO)', archetypes: ['anemia'], panel: 'full', keyPattern: null },
  { id: 'obesity', short: 'Obesity', label: 'Obesity (low ERV and FRC)', archetypes: ['obesity-low-erv'], panel: null, keyPattern: null },
  { id: 'bd-discordant', short: 'Discordant BD response', label: 'Discordant bronchodilator response', archetypes: ['bd-discordant'], panel: 'full', keyPattern: null },
  { id: 'central-airway', short: 'Central airway', label: 'Central or upper airway obstruction (flattened loop)', archetypes: ['central-airway'], panel: null, keyPattern: null },
];
const TYPE_BY_ID = new Map(CASE_TYPES.map((t) => [t.id, t]));

export class BatchPlanError extends Error {
  constructor(message) { super(message); this.name = 'BatchPlanError'; }
}

/** Scenario level for a total number of scenarios (src/scenarios/apply.js LEVEL_TARGETS: light 1, moderate 2, heavy 3 or 4). */
const levelFor = (count) => (count <= 0 ? null : count === 1 ? 'light' : count === 2 ? 'moderate' : 'heavy');

/**
 * @typedef {object} BatchOptions
 * @property {number} n 1 to 10
 * @property {number} seed batch seed, unsigned 32-bit
 * @property {string[]} types case type ids (CASE_TYPES), at least one
 * @property {string[]} [issues] scenario ids; each case carries one, every selected issue once before any repeats
 * @property {'varies'|'good'|'fair'|'poor'} [technique]
 * @property {'varies'|1|2|3} [severity]
 * @property {0|1|2} [extraNotes] further random technologist notes on top of the chosen issue
 * @property {'GLIglobal'|'GLI2012'} [equation] equation of the key used to accept a case
 */

/**
 * @param {BatchOptions} opts
 * @param {{ datasets: object, resolve: Function }} ref
 * @returns {{ cases: { index: number, type: string, issue: string|null, descriptor: object, caseData: object, pattern: string }[] }}
 * @throws {BatchPlanError} when the options are invalid or a type and issue pair cannot be produced
 */
export function planBatch(opts, { datasets, resolve }) {
  const n = Number(opts.n);
  if (!Number.isInteger(n) || n < 1 || n > MAX_BATCH) throw new BatchPlanError(`The number of cases must be a whole number from 1 to ${MAX_BATCH}.`);
  const seed = Number(opts.seed);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new BatchPlanError('The batch seed must be a whole number from 0 to 4294967295.');
  const types = [...new Set(opts.types ?? [])];
  if (!types.length) throw new BatchPlanError('Choose at least one case type.');
  for (const t of types) if (!TYPE_BY_ID.has(t)) throw new BatchPlanError(`Unknown case type: ${t}.`);
  const issues = [...new Set(opts.issues ?? [])];
  for (const id of issues) if (!getScenario(id)) throw new BatchPlanError(`Unknown issue: ${id}.`);
  const technique = opts.technique ?? 'varies';
  if (technique !== 'varies' && !TECHNIQUE_LEVELS.includes(technique)) throw new BatchPlanError(`Unknown test quality: ${technique}.`);
  const severity = opts.severity ?? 'varies';
  if (severity !== 'varies' && ![1, 2, 3].includes(Number(severity))) throw new BatchPlanError('Severity must be 1, 2, 3 or varies.');
  const extra = Number(opts.extraNotes ?? 0);
  if (![0, 1, 2].includes(extra)) throw new BatchPlanError('Further notes must be 0, 1 or 2.');
  const equation = opts.equation ?? 'GLIglobal';

  // Every selected type and every selected issue appears once before any repeats; the orders are fixed by the batch seed.
  const typeOrder = shuffled(types, seed, 'batch-types');
  const issueOrder = shuffled(issues, seed, 'batch-issues');
  const rng = createStream(seed, 'batch-cases');
  const cases = [];
  for (let i = 0; i < n; i++) {
    const issue = issueOrder.length ? issueOrder[i % issueOrder.length] : null;
    const first = typeOrder[i % typeOrder.length];
    // An issue that cannot occur with this case's type is tried with the other selected types, in their batch order.
    const tryTypes = issue ? [first, ...typeOrder.filter((t) => t !== first)] : [first];
    let found = null;
    for (const typeId of tryTypes) {
      found = drawCase(TYPE_BY_ID.get(typeId), issue, { rng, technique, severity, extra, equation, datasets, resolve });
      if (found) break;
    }
    if (!found) {
      const what = issue ? `the issue “${issue}” with the selected case types` : `the case type “${first}”`;
      throw new BatchPlanError(`No case was found for ${what} in ${MAX_ATTEMPTS} draws. The issue may need lung volumes or DLCO, a particular pattern, or patient characteristics that the selected types do not produce. Change the selection and try again.`);
    }
    cases.push({ index: i + 1, issue, ...found });
  }
  return { cases };
}

/** Draws until a case of the type, carrying the issue, is accepted; null after MAX_ATTEMPTS draws. */
function drawCase(type, issue, { rng, technique, severity, extra, equation, datasets, resolve }) {
  const scenario = issue ? getScenario(issue) : null;
  for (let k = 0; k < MAX_ATTEMPTS; k++) {
    // A fixed number of draws per attempt, so the stream position never depends on which branch was taken.
    const caseSeed = Math.floor(rng.uniform() * 4294967296) >>> 0;
    const uArch = rng.uniform(), uSev = rng.uniform(), uTech = rng.uniform(), uPanel = rng.uniform();
    const archetype = type.archetypes[Math.floor(uArch * type.archetypes.length)];
    const sev = severity === 'varies' ? 1 + Math.floor(uSev * 3) : Number(severity);
    // Test quality "varies" follows the practice page: good 60%, fair 28%, poor 12%.
    const tech = technique === 'varies' ? (uTech < 0.6 ? 'good' : uTech < 0.88 ? 'fair' : 'poor') : technique;
    const panel = type.panel ?? (uPanel < 0.8 ? 'full' : 'spirometry');
    const level = levelFor((issue ? 1 : 0) + extra);
    let d;
    try {
      d = resolveDescriptor({ seed: caseSeed, archetype, severity: sev, technique: tech, panel, ...(level ? { scenarioLevel: level } : {}), ...(issue ? { scenarioIds: [issue] } : {}) });
    } catch { continue; }
    if (scenario && !scenario.applies(d, null)) continue;
    let caseData;
    try { caseData = buildCase(d, datasets); } catch { continue; }
    // The random further notes are drawn by the scenario layer; a clash with the forced issue cannot occur there, but is checked.
    const ids = caseData.scenario?.ids ?? [];
    if (scenario && ids.some((id) => id !== issue && !compatible(getScenario(id), scenario))) continue;
    const pattern = interpret(caseData.report, resolve, equation).pattern;
    if (type.keyPattern && pattern !== type.keyPattern) continue;
    return { type: type.id, descriptor: caseData.descriptor, caseData, pattern };
  }
  return null;
}
