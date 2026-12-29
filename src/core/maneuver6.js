/**
 * Forced maneuvers of generator version 6. Differences from versions 2 to 5 (maneuver.js, unchanged):
 *   - each blow is solved for FVC, FEV1 and PEF (curve6.js), with PEF following FEV1 between blows;
 *   - the expiration lasts until the volume-time plateau (less than 0.025 L in one second) plus a short margin, and at most about
 *     16 s, so young and restricted lungs empty in 4 to 7 s and obstructed lungs need 10 s or more;
 *   - early termination stops at a fraction of the plateau time, so it always leaves the plateau unmet;
 *   - a slow start is a small leak of air before the blast, sized so that the back-extrapolated volume reaches a drawn value;
 *   - central and upper airway obstruction places a ceiling on expiratory flow, inspiratory flow or both;
 *   - the maximal inspiration that follows the blow is recorded, so the 2019 comparison of FIVC with FVC is applied.
 * Fault probabilities are those of maneuver.js. Magnitudes are simulator choices.
 */
import { createStream } from './prng.js';
import { volume, flow, backExtrapolation, timeAtVolume, peakFlow } from './curve.js';
import { solveCurve6, plateauTime, withCeiling, withHesitation } from './curve6.js';
import { summarizeSession } from './quality.js';
import { recordInspiration } from './inspiratory6.js';
import { SPIROMETRY_2019 as S } from './standards.js';

const FAULT_RATE = { good: 0.05, fair: 0.2, poor: 0.45 };
const MAX_MANEUVERS = 8;
const DECLINE_STOP_FRACTION = 0.8;
/** Time constant (s) with which the blast develops after a leak. */
const HESITANT_RISE = 0.05;
/** Longest expiration drawn (s): just beyond the 15 s at which the 2019 standard accepts the end of the test without a plateau. */
const FET_MAX = [15.1, 16.4];

/** Scenario faults (names as in SCENARIO_FAULTS of maneuver.js). `stopFraction` is a fraction of the plateau time. */
const FAULTS = {
  'slow-start': (s, g) => { s.bevOfLimit = g.range(1.3, 2.2); s.leak = g.range(0.3, 0.9); },
  'early-termination': (s, g) => { s.stopFraction = Math.min(s.stopFraction, g.range(0.35, 0.7)); },
  'no-plateau': (s, g) => { s.stopFraction = Math.min(s.stopFraction, g.range(0.6, 0.85)); },
  'variable-effort': (s, g) => { const f = g.range(0.82, 0.95); s.fvcT *= f; s.fev1T *= f; s.pefT *= f * f; },
  cough: (s, g) => { s.fev1T *= g.range(0.88, 0.95); },
  'glottic-closure': (s, g) => { s.glottisClosedAt = g.range(0.5, 4); },
  leak: (s, g) => {
    const f = g.range(0.88, 0.97);
    s.fvcT *= g.range(0.8, 0.94); s.fev1T *= f; s.pefT *= f;
    if (g.chance(0.5)) s.stopFraction = Math.min(s.stopFraction, g.range(0.5, 0.85));
  },
  'mouthpiece-obstruction': (s, g) => { const f = g.range(0.78, 0.92); s.fev1T *= f; s.pefT *= f * f; s.fvcT *= g.range(0.9, 0.98); s.r = Math.max(s.r, g.range(0.05, 0.08)); },
  'pause-at-TLC': (s, g) => { const f = g.range(0.88, 0.95); s.pauseSeconds = g.range(3.5, 6.5); s.fev1T *= f; s.pefT *= f; s.fvcT *= g.range(0.97, 1); s.r = Math.max(s.r, g.range(0.05, 0.08)); },
};
const FAULT_ORDER = Object.keys(FAULTS);

/** The curve that reaches the FVC at the time its own plateau, plus `margin` seconds, is reached. */
function curveToPlateau(targets, r, margin, tMax, tFirst, near = null) {
  let T = tFirst, curve = solveCurve6({ ...targets, r, T, near }).curve;
  for (let i = 0; i < 6; i++) {
    const next = Math.min(Math.max(plateauTime(curve) + margin, 3), tMax);
    if (Math.abs(next - T) < 0.02) break;
    T = next;
    curve = solveCurve6({ ...targets, r, T, near: curve }).curve;
  }
  return curve;
}

/** The blow after a leak that brings the back-extrapolated volume to the drawn multiple of the 2019 limit. */
const hesitant = (curve, st) => withHesitation(curve, {
  bev: st.bevOfLimit * Math.max(S.bevFractionOfFvc.value * st.fvcT, S.bevAbsoluteLiters.value), seconds: st.leak, rise: HESITANT_RISE,
});

function tabulate(curve, tStop, faults, glottisClosedAt) {
  const { t0, bev } = backExtrapolation(curve);
  const fvc = volume(curve, tStop);
  const t25 = timeAtVolume(curve, 0.25 * fvc), t75 = timeAtVolume(curve, 0.75 * fvc);
  return {
    fvc,
    fev1: volume(curve, Math.min(t0 + 1, tStop)),
    pef: peakFlow(curve).pef,
    fef2575: (0.5 * fvc) / (t75 - t25),
    fef25: flow(curve, t25),
    fef50: flow(curve, timeAtVolume(curve, 0.5 * fvc)),
    fef75: flow(curve, t75),
    fet: tStop,
    bev, t0,
    plateau: volume(curve, tStop) - volume(curve, Math.max(0, tStop - 1)),
    faults,
    coughFirstSecond: faults.includes('cough'),
    glottisClosedAt,
  };
}

/**
 * @param {number} seed
 * @param {{ fvc: number, fev1: number, flow: { pef: number, pif: number, rise: number, ceiling: { exp: number|null, insp: number|null, transient: number }|null },
 *   technique: 'good'|'fair'|'poor', prefix?: string, earlyStop?: [number, number]|null, scenario?: import('./maneuver.js').ManeuverScenario|null }} truth
 *   ceilings are fractions of the mid-expiratory flow (FEF50) of the same lung without the lesion
 */
export function generateManeuvers6(seed, { fvc, fev1, flow: fl, technique, prefix = 'maneuver', earlyStop = null, scenario = null }) {
  const maneuvers = [];
  const limit = Math.min(MAX_MANEUVERS, scenario?.maxManeuvers ?? MAX_MANEUVERS);
  const cap = createStream(seed, `v6-${prefix}-session`).range(...FET_MAX);
  // The patient's best effort sets the time scale and, with a lesion, the ceilings, which every blow then shares.
  const best = curveToPlateau({ fvc, fev1, pef: fl.pef }, fl.rise, 1, cap, 8);
  const open50 = flow(best, timeAtVolume(best, 0.5 * fvc));
  const FLOOR = 0.9; // L/s; below this a patient could not perform the test
  const ceilingExp = fl.ceiling?.exp ? Math.max(fl.ceiling.exp * open50, FLOOR) : null;
  const ceilingInsp = fl.ceiling?.insp ? Math.max(fl.ceiling.insp * open50, FLOOR * 0.75) : null;
  let firstFev1 = null;
  for (let i = 0; i < limit; i++) {
    const rng = createStream(seed, `v6-${prefix}-${i}`);
    const faults = [];
    const cv = technique === 'good' ? 0.012 : technique === 'fair' ? 0.02 : 0.03;
    const common = rng.normal(), indep = rng.normal(), pefNoise = rng.normal(), riseNoise = rng.normal(), ceilNoise = rng.normal();
    const margin = rng.range(0.3, 2.5);
    const st = {
      fvcT: fvc * Math.exp(cv * common), fev1T: fev1 * Math.exp(cv * (0.9 * common + 0.44 * indep)), pefT: 0,
      r: fl.rise * Math.exp(0.12 * riseNoise), bevOfLimit: null, leak: null, stopFraction: Infinity, glottisClosedAt: null, pauseSeconds: null, belowTlc: false,
    };
    st.pefT = fl.pef * (st.fev1T / fev1) * Math.exp(1.5 * cv * pefNoise);
    const p = FAULT_RATE[technique];
    if (rng.chance(p)) { faults.push('slow-start'); st.bevOfLimit = rng.range(0.7, 2); st.leak = rng.range(0.3, 0.9); }
    if (rng.chance(p)) { faults.push('early-termination'); st.stopFraction = rng.range(0.35, 0.8); }
    // A submaximal blow is either a weaker push from full inflation or a full push from an incomplete inspiration; only the second shows in the FIVC.
    if (rng.chance(p)) {
      const f = rng.range(0.86, 0.96);
      st.belowTlc = rng.chance(0.4);
      faults.push(st.belowTlc ? 'start-below-tlc' : 'variable-effort');
      st.fvcT *= f; st.fev1T *= f; st.pefT *= st.belowTlc ? f : f * f;
    }
    if (rng.chance(p * 0.6)) { faults.push('cough'); st.fev1T *= rng.range(0.88, 0.95); }
    if (rng.chance(p * 0.4)) { faults.push('glottic-closure'); st.glottisClosedAt = rng.range(0.5, 4); }
    if (earlyStop) { st.stopFraction = Math.min(st.stopFraction, rng.range(0.3, 0.5)); if (!faults.includes('early-termination')) faults.push('early-termination'); }
    if (scenario) {
      const g = createStream(seed, `v6-scn-${prefix}-${i}`);
      const want = new Set();
      for (const name of Object.keys(scenario.faultProb ?? {}).sort()) if (g.chance(scenario.faultProb[name])) want.add(name);
      for (const f of scenario.forced ?? []) if (i === f.first || g.chance(f.p)) want.add(f.fault);
      for (const name of FAULT_ORDER) {
        if (!want.has(name) || faults.includes(name)) continue;
        FAULTS[name](st, g);
        faults.push(name);
      }
      if (scenario.effort) {
        const e = scenario.effort, noise = Math.exp(0.008 * g.normal());
        st.fvcT *= (e.fvc ?? 1) * noise; st.fev1T *= (e.fev1 ?? 1) * noise; st.pefT *= (e.fev1 ?? 1) ** 2;
        st.r = Math.max(st.r, Math.min(e.r ?? 0, 0.1));
        faults.push('submaximal-effort');
      }
      if (scenario.decline) {
        const k = Math.max(0.3, 1 - scenario.decline.perBlow * i);
        st.fev1T *= k; st.pefT *= k;
        st.fvcT *= Math.max(0.3, 1 - 0.5 * scenario.decline.perBlow * i);
      }
    }
    const targets = { fvc: st.fvcT, fev1: Math.min(st.fev1T, 0.985 * st.fvcT), pef: st.pefT };
    let near = best;
    const lung = (fev1) => {
      const c = curveToPlateau({ ...targets, fev1 }, st.r, margin, cap - (st.leak ?? 0), near.T, near);
      near = c;
      return ceilingExp === null ? c : withCeiling(c, { flow: ceilingExp * Math.exp(0.02 * ceilNoise), transient: fl.ceiling.transient });
    };
    let curve = lung(targets.fev1);
    if (st.bevOfLimit !== null) {
      // The leak costs FEV1 on a fixed flow-volume curve, and the smaller compression of thoracic gas returns about as much
      // (research/airflow-model), so the blow keeps the FEV1 it would have had with a prompt start.
      const goal = volume(curve, backExtrapolation(curve).t0 + 1);
      const fev1After = (c) => volume(c, backExtrapolation(c).t0 + 1);
      // Damped steps: in severe obstruction the FEV1 after the leak changes almost twice as fast as the target.
      let aim = targets.fev1, slow = hesitant(curve, st), miss = goal - fev1After(slow), least = Math.abs(miss);
      for (let k = 0; k < 5 && Math.abs(miss) > 0.005 * goal; k++) {
        aim = Math.min(aim + 0.7 * miss, 0.985 * targets.fvc);
        const next = hesitant(lung(aim), st), left = goal - fev1After(next);
        if (Math.abs(left) < least) { slow = next; least = Math.abs(left); }
        miss = left;
      }
      curve = slow;
    }
    // After a leak the times of an early stop and of a glottic closure count from time zero, not from the first gas that escaped.
    const zero = st.bevOfLimit === null ? 0 : backExtrapolation(curve).t0;
    let tStop = curve.T;
    if (st.stopFraction < Infinity) tStop = Math.min(tStop, Math.max(zero + 1.6, st.stopFraction * Math.min(plateauTime(curve), curve.T)));
    if (st.glottisClosedAt !== null) {
      st.glottisClosedAt = zero + Math.min(st.glottisClosedAt, 0.8 * (tStop - zero));
      tStop = st.glottisClosedAt;
    }
    const row = tabulate(curve, tStop, faults, st.glottisClosedAt);
    if (zero > 0 && st.glottisClosedAt !== null) row.closedAfterZero = st.glottisClosedAt - zero;
    if (st.pauseSeconds !== null) row.pauseSeconds = st.pauseSeconds;
    const inspiratory = recordInspiration({ fvc: row.fvc, faults, belowTlcBy: st.belowTlc ? Math.max(fvc - st.fvcT, 0) : 0, pif: fl.pif, ceiling: ceilingInsp }, createStream(seed, `v6-${prefix}-inspiration-${i}`));
    maneuvers.push({ ...row, fif50: inspiratory.fif50, inspiratory, curve, index: i });
    if (scenario?.decline) {
      if (firstFev1 === null) firstFev1 = row.fev1;
      if (i > 0 && row.fev1 < DECLINE_STOP_FRACTION * firstFev1) break;
    }
    if (i >= 2 && !scenario?.decline) {
      const s = summarizeSession(maneuvers);
      if (s.grades.fev1 === 'A' && s.grades.fvc === 'A') break;
    }
  }
  return { maneuvers, summary: summarizeSession6(maneuvers) };
}

/**
 * Session summary with the flows of the blow with the largest sum of FEV1 and FVC, as the 2019 standard directs for FEF25-75 and as
 * laboratories do for the loop they print. PEF stays the largest value recorded.
 */
export function summarizeSession6(maneuvers) {
  const s = summarizeSession(maneuvers);
  const ok = (key) => maneuvers.filter((_, i) => key.every((k) => s.evaluations[i][k].acceptable));
  const usable = maneuvers.filter((_, i) => s.evaluations[i].fev1.usable && s.evaluations[i].fvc.usable);
  const pool = [ok(['fev1', 'fvc']), usable].find((x) => x.length) ?? [];
  const best = pool.length ? pool.reduce((a, b) => (b.fev1 + b.fvc > a.fev1 + a.fvc ? b : a)) : null;
  const of = (k) => (best && Number.isFinite(best[k]) ? best[k] : null);
  return { ...s, bestIndex: best ? best.index : null, fef2575: of('fef2575'), fef25: of('fef25'), fef50: of('fef50'), fef75: of('fef75'), fif50: best?.inspiratory.maximal ? of('fif50') : null };
}
