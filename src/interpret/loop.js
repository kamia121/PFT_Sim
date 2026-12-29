/**
 * Contour of the maximal flow-volume loop: which limb, if any, is flattened (generator version 6, where both limbs are measured).
 *
 * ERS/ATS 2022, section on central and upper airway obstruction and Table 6: a plateau of expiratory flow, inspiratory flow or both, repeatable
 * between maneuvers, points to the site. In fixed obstruction both limbs are flat and FIF50/FEF50 is near 1; in variable
 * extrathoracic obstruction the inspiratory limb is flat and the ratio is below 1; in variable intrathoracic obstruction the
 * expiratory limb is flat and the ratio is above 1. The statement gives no numerical definition of a plateau. The definition below is a
 * simulator choice that separates the limbs this generator draws; it is not a clinical criterion.
 */
import { flow, timeAtVolume } from '../core/curve.js';

export const LOOP_CONTOURS = {
  'no-plateau': 'No plateau: neither limb is flattened',
  fixed: 'Plateau of both limbs: fixed central or upper airway obstruction',
  'variable-extrathoracic': 'Plateau of the inspiratory limb: variable extrathoracic obstruction',
  'variable-intrathoracic': 'Plateau of the expiratory limb: variable intrathoracic obstruction',
  'not-readable': 'Cannot be judged: fewer than two complete, acceptable loops',
};
/** A limb counts as flattened when flow stays within `tolerance` of its largest value over at least this share of the limb's volume. */
export const PLATEAU_RULE = { tolerance: 0.1, expiratoryShare: 0.38, inspiratoryShare: 0.5, minManeuvers: 2 };

/** Expiratory flow of a maneuver at equal steps of exhaled volume. */
function expiration(m) {
  const v = [], f = [];
  for (let x = 0.02; x < 0.985; x += 0.01) { v.push(x * m.fvc); f.push(flow(m.curve, timeAtVolume(m.curve, x * m.fvc))); }
  return { v, f };
}

/** Largest share of the limb's volume over which flow varies by no more than `tol` of the largest flow in that stretch. */
function flatShare(v, f, tol) {
  const total = Math.abs(v[v.length - 1] - v[0]);
  let best = 0;
  for (let i = 0; i < f.length; i++) {
    let hi = f[i], lo = f[i];
    for (let j = i + 1; j < f.length; j++) {
      hi = Math.max(hi, f[j]); lo = Math.min(lo, f[j]);
      if (lo < hi * (1 - tol)) break;
      best = Math.max(best, Math.abs(v[j] - v[i]) / total);
    }
  }
  return best;
}

/**
 * @param {{ maneuvers: object[], summary: { evaluations: object[] } }} set version 6 maneuver set
 * @returns {{ id: keyof typeof LOOP_CONTOURS, exp: number, insp: number, assessed: number }} 'not-readable' when fewer than two loops can be read
 */
export function classifyLoop({ maneuvers, summary: { evaluations } }) {
  const loops = maneuvers.filter((m, i) => evaluations[i].fev1.acceptable && m.inspiratory?.maximal && m.glottisClosedAt === null
    && !m.faults.some((f) => ['variable-effort', 'early-termination', 'no-plateau', 'submaximal-effort'].includes(f)));
  if (loops.length < PLATEAU_RULE.minManeuvers) return { id: 'not-readable', exp: 0, insp: 0, assessed: loops.length };
  let exp = 0, insp = 0, cleanExp = 0;
  for (const m of loops) {
    const e = expiration(m), n = m.inspiratory;
    if (flatShare(e.v, e.f, PLATEAU_RULE.tolerance) >= PLATEAU_RULE.expiratoryShare) { exp++; if (!m.faults.includes('slow-start')) cleanExp++; }
    if (flatShare(n.v, n.f.map((x) => -x), PLATEAU_RULE.tolerance) >= PLATEAU_RULE.inspiratoryShare) insp++;
  }
  // Repeatable: the finding is present in more than half of the loops that can be read.
  // A slow start blunts the peak and can imitate an expiratory plateau, so one loop with a prompt start must show it as well.
  if (exp > loops.length / 2 && loops.every((m) => m.faults.includes('slow-start'))) return { id: 'not-readable', exp, insp, assessed: loops.length };
  const e = exp > loops.length / 2 && cleanExp > 0, i = insp > loops.length / 2;
  const id = e && i ? 'fixed' : i ? 'variable-extrathoracic' : e ? 'variable-intrathoracic' : 'no-plateau';
  return { id, exp, insp, assessed: loops.length };
}
