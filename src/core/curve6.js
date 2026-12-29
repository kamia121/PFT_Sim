/**
 * Forced expiratory curve of generator version 6 (curve.js dispatches here when a curve carries `kind: 'maximal-flow'`).
 *
 *   s(t) = t - r (1 - exp(-t / r))                              smooth start, as in the earlier family
 *   y(s) = w exp(-kf s) + (1 - w) (1 + (p - 1) q s)^(-1/(p-1))  fraction of the volume scale A still to be exhaled
 *   V(t) = A (1 - y(s(t)))
 *
 * The power-law term gives flow proportional to (volume remaining)^p, which is a straight descending limb at p = 1, a convex-to-the-axis
 * (scooped) limb at p > 1 and a full limb at p < 1, where emptying ends in a finite time. The small fast compartment (w, kf) is the
 * volume expelled during the peak in airflow obstruction, where flow falls abruptly after an early peak. Three measurements are
 * solved for: FVC, FEV1 and PEF. Earlier generators solved for FVC and FEV1 only and left PEF about one third too low.
 *
 * Central and upper airway obstruction limits flow at a nearly constant value over most of the expired volume. It is represented by a
 * ceiling C(V) combined with the flow F0 of the unobstructed lung as F = (F0^-n + C^-n)^(-1/n). Flow is a function of volume, so
 * time is stretched by F0/F at each volume and the end volume is unchanged; FEV1 falls because of the ceiling and is not a target.
 *
 * A hesitant start is a small leak of air before the blast. Flow is a fraction g(t) of the flow that the same lung gives at the same
 * exhaled volume: g = e (t / d)^2 during the leak (0 <= t <= d), then g = 1 - (1 - e) exp(-(t - d) / m). The curve runs through its own time u
 * at the rate du/dt = g, so the FEV1 follows from the curve and, without a fast compartment, flow never exceeds the maximal flow at any
 * volume (withHesitation). In obstruction part of the fast compartment waits for the blast (`delayed`), so a lower peak remains.
 *
 * No source gives this parameterization; it is a construction chosen to reproduce the published PEF and FEF25-75 values
 * (SPEC.md, Generator v6). The parameter bounds are simulator choices.
 */

export const CURVE6_KIND = 'maximal-flow';
const CEILING_SHARPNESS = 8;
const CEILING_STEP_S = 0.004;

const sOf = (t, r) => t - r * (1 - Math.exp(-t / r));
const dsOf = (t, r) => 1 - Math.exp(-t / r);

/** Power-law emptying: fraction remaining and its rate of loss per unit s. */
function powerLaw(s, q, p) {
  if (Math.abs(p - 1) < 1e-6) { const y = Math.exp(-q * s); return [y, q * y]; }
  const b = 1 + (p - 1) * q * s;
  if (b <= 0) return [0, 0];
  const y = Math.pow(b, -1 / (p - 1));
  return [y, q * Math.pow(y, p)];
}

/** Volume and flow of the lung without a ceiling, at its own time u. */
function open(c, u) {
  if (u <= 0) return [0, 0];
  const s = sOf(u, c.r);
  const [y, dy] = powerLaw(s, c.q, c.p);
  const fast = c.w > 0 ? c.w * Math.exp(-c.kf * s) : 0;
  return [c.A * (1 - fast - (1 - c.w) * y), c.A * (c.kf * fast + (1 - c.w) * dy) * dsOf(u, c.r)];
}

/** Ceiling flow (L/s) at exhaled volume v: a slight downward slope, and for intrathoracic lesions a brief initial transient. */
const ceilingAt = (g, v) => g.flow * (1 - g.slope * (v / g.fvc)) * (1 + g.transient * Math.exp(-v / (0.025 * g.fvc)));
const stretch = (f0, ceiling) => Math.pow(1 + Math.pow(f0 / ceiling, CEILING_SHARPNESS), 1 / CEILING_SHARPNESS);

// Time table of a curve with a ceiling. Derived from the curve's own numbers, so it is cached per object and never stored on the case.
const tables = new WeakMap();
function table(c) {
  let tb = tables.get(c);
  if (tb) return tb;
  const n = Math.ceil(c.openT / CEILING_STEP_S), h = c.openT / n;
  const t = new Float64Array(n + 1);
  const rate = (u) => { const [v, f] = open(c, u); return stretch(f, ceilingAt(c.ceiling, v)); };
  let prev = rate(0);
  for (let i = 1; i <= n; i++) { const mid = rate((i - 0.5) * h), next = rate(i * h); t[i] = t[i - 1] + (h * (prev + 4 * mid + next)) / 6; prev = next; }
  tb = { t, h, n };
  tables.set(c, tb);
  return tb;
}
/** Time of the unobstructed lung at which the same volume has been exhaled. */
function openTime(c, t) {
  if (!c.ceiling) return t;
  const { t: ts, h, n } = table(c);
  if (t <= 0) return 0;
  if (t >= ts[n]) return c.openT;
  let lo = 0, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  // Hermite interpolation of the inverse: the end slopes are du/dt = 1 / stretch, so volume and flow agree.
  const d = ts[hi] - ts[lo], x = (t - ts[lo]) / d;
  const slope = (i) => { const [v, f] = open(c, i * h); return 1 / stretch(f, ceilingAt(c.ceiling, v)); };
  const x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * lo * h + (x3 - 2 * x2 + x) * d * slope(lo) + (3 * x2 - 2 * x3) * hi * h + (x3 - x2) * d * slope(hi);
}

/** The curve's own time after t seconds of a hesitant start, and the fraction of maximal flow reached. */
function effort(c, t) {
  if (!c.hesitation) return [t, 1];
  const { e, d, m } = c.hesitation;
  if (t <= d) return [(e * t * t * t) / (3 * d * d), e * (t / d) ** 2];
  const x = Math.exp(-(t - d) / m);
  return [(e * d) / 3 + (t - d) - (1 - e) * m * (1 - x), 1 - (1 - e) * x];
}

/**
 * Part of the fast compartment that a leak leaves in the lung for the blast: at most this share of it, and at most this fraction of the
 * volume scale A. Both are fitted, not measured: they bring the fall in peak flow toward that of recorded slow blows while flow at a given
 * volume stays near that of the prompt blow (SPEC.md, Hesitant starts).
 */
const HELD_SHARE = 0.65, HELD_VOLUME = 0.03;
/**
 * A blow after a leak in obstruction, [volume, flow]. Part of the fast compartment waits for the blast and the rest of the lung empties along
 * the hesitant time. Once the held gas is out, the flow at every volume is that of the same lung without the leak.
 */
function delayed(c, t) {
  const [u, g] = effort(c, t), { d, m } = c.hesitation, s = u > 0 ? sOf(u, c.r) : 0, ds = g * dsOf(Math.max(u, 0), c.r), late = Math.max(0, t - d);
  const [y, dy] = powerLaw(s, c.q, c.p), held = Math.min(HELD_SHARE, HELD_VOLUME / c.w), early = (1 - held) * Math.exp(-c.kf * s), blast = held * Math.exp(-c.kf * sOf(late, m));
  return [
    c.A * ((1 - c.w) * (1 - y) + c.w * (1 - early - blast)),
    c.A * ((1 - c.w) * dy * ds + c.w * c.kf * (early * ds + blast * dsOf(late, m))),
  ];
}
const isDelayed = (c) => c.hesitation && c.w > 0 && !c.ceiling;

export function volume6(c, t) {
  if (t <= 0) return 0;
  if (isDelayed(c)) return delayed(c, Math.min(t, c.T))[0];
  return open(c, openTime(c, effort(c, Math.min(t, c.T))[0]))[0];
}
export function flow6(c, t) {
  if (t <= 0 || t > c.T) return 0;
  if (isDelayed(c)) return delayed(c, t)[1];
  const [u, g] = effort(c, t), [v, f] = open(c, openTime(c, u));
  return g * (c.ceiling ? f / stretch(f, ceilingAt(c.ceiling, v)) : f);
}

const golden = (fn, lo, hi, n) => {
  const g = (Math.sqrt(5) - 1) / 2;
  let x1 = hi - g * (hi - lo), x2 = lo + g * (hi - lo), f1 = fn(x1), f2 = fn(x2);
  for (let i = 0; i < n; i++) {
    if (f1 < f2) { lo = x1; x1 = x2; f1 = f2; x2 = lo + g * (hi - lo); f2 = fn(x2); }
    else { hi = x2; x2 = x1; f2 = f1; x1 = hi - g * (hi - lo); f1 = fn(x1); }
  }
  return (lo + hi) / 2;
};

/** Time and value of maximum flow. A flow plateau has no single sharp peak and a leak can add an early one, so those curves are scanned before the local refinement. */
export function peakFlow6(c) {
  if (!c.ceiling && !c.hesitation) { const t = golden((x) => flow6(c, x), 0, Math.min(2, c.T, 12 * c.r + 0.05), 28); return { t, pef: flow6(c, t) }; }
  let best = 0.01, fBest = 0;
  const step = 0.01, look = (t) => { const f = flow6(c, t); if (f > fBest) { fBest = f; best = t; } };
  const h = c.hesitation;
  if (!h) for (let t = step; t <= Math.min(2, c.T); t += step) look(t);
  else {
    // Flow rises throughout the leak except in a lung that empties faster than the leak grows, and the blast develops within a few m.
    for (let k = 1; k <= 12; k++) look((h.d * k) / 12);
    for (let t = h.d + step; t <= Math.min(h.d + 10 * h.m, c.T); t += step) look(t);
    if (best < h.d) { const from = Math.max(0, best - h.d / 12); for (let t = from; t <= best + h.d / 12; t += step) look(t); }
  }
  const t = golden((x) => flow6(c, x), Math.max(0, best - step), Math.min(c.T, best + step), 30);
  return { t, pef: flow6(c, t) };
}

const fev1Of = (c) => { const { t, pef } = peakFlow6(c); const t0 = Math.max(0, t - volume6(c, t) / pef); return { fev1: volume6(c, t0 + 1), pef }; };

/** Curve whose volume at T is the FVC, for given shape parameters. */
function scaled(shape, fvc, T) {
  const c = { kind: CURVE6_KIND, A: 1, ...shape, T };
  return { ...c, A: fvc / open(c, T)[0] };
}
/** Root of an increasing function on [lo, hi] whose end values have opposite signs (Illinois variant of regula falsi). */
export function root(fn, lo, hi, fLo, fHi, tol) {
  let side = 0;
  for (let i = 0; i < 80; i++) {
    const x = (lo * fHi - hi * fLo) / (fHi - fLo), f = fn(x);
    if (Math.abs(f) < tol || hi - lo < 1e-12) return x;
    if (f < 0) { lo = x; fLo = f; if (side === -1) fHi /= 2; side = -1; }
    else { hi = x; fHi = f; if (side === 1) fLo /= 2; side = 1; }
  }
  return (lo + hi) / 2;
}
/** Rate q of the power-law term that gives the FEV1. `near` is the rate of a similar curve, tried first in a narrow bracket. */
function solveRate(shape, fvc, fev1, T, near) {
  const at = (x) => scaled({ ...shape, q: Math.exp(x) }, fvc, T);
  const err = (x) => fev1Of(at(x)).fev1 / fvc - fev1 / fvc;
  if (near) {
    const l = Math.log(near) - 0.12, h = l + 0.24, a = err(l), b = err(h);
    if (a < 0 && b > 0) return at(root(err, l, h, a, b, 1e-7));
  }
  // With very slow emptying the volume at T is mostly the fast compartment and the ratio rises again, so the search starts at the minimum.
  const starts = shape.w > 0 ? [0.05, 0.08, 0.12, 0.18] : [0.01];
  const [a, lo] = starts.map((q) => [err(Math.log(q)), Math.log(q)]).sort((x, y) => x[0] - y[0])[0];
  const hi = Math.log(40), b = err(hi);
  if (a >= 0) return at(lo);
  if (b <= 0) return at(hi);
  return at(root(err, lo, hi, a, b, 1e-7));
}

/**
 * Share of the volume in the fast compartment, rising to 0.12 as the ratio falls, and in very severe obstruction held well below
 * the ratio itself so that the first second is not made of the fast compartment alone.
 */
export const fastShare = (ratio) => Math.max(0, Math.min(0.12 * Math.min(Math.max((0.75 - ratio) / 0.25, 0), 1), 0.32 * ratio - 0.02));

/**
 * Solve the curve for FVC, FEV1 and PEF. At a ratio of 0.60 or above the exponent p sets PEF when it can; otherwise the rate of the
 * fast compartment does.
 * @param {{ fvc: number, fev1: number, pef: number, r: number, T: number, near?: object }} o liters, L/s, seconds; near is the curve of a
 *   similar maneuver, which only shortens the search
 * @returns {{ curve: object, clamped: boolean }} clamped: PEF was outside what the family can give at this FEV1/FVC
 */
export function solveCurve6({ fvc, fev1, pef, r, T, near = null }) {
  const ratio = fev1 / fvc, w = fastShare(ratio);
  let q = near?.q;
  const search = (shape, lo, hi, x0) => {
    const make = (x) => { const c = solveRate(shape(x), fvc, fev1, T, q); q = c.q; return c; };
    const err = (x) => peakFlow6(make(x)).pef - pef;
    if (x0 > lo + 0.1 && x0 < hi - 0.1) {
      const u = err(x0 - 0.1), v = err(x0 + 0.1);
      if (u < 0 && v > 0) return { curve: make(root(err, x0 - 0.1, x0 + 0.1, u, v, 1e-4)), clamped: false };
    }
    const a = err(lo), b = err(hi);
    if (a >= 0) return { curve: make(lo), clamped: true, low: true };
    if (b <= 0) return { curve: make(hi), clamped: true };
    return { curve: make(root(err, lo, hi, a, b, 1e-4)), clamped: false };
  };
  if (ratio >= 0.6 || w === 0) {
    const plain = search((p) => ({ w: 0, kf: 0, p, r }), 0.55, 3, near && near.w === 0 ? near.p : undefined);
    if (!plain.clamped || plain.low || w < 0.02) return plain;
  }
  return search((x) => ({ w, kf: Math.exp(x), p: 1.5, r }), Math.log(1.5), Math.log(60), near?.w > 0 ? Math.log(near.kf) : undefined);
}

/** Time (s) after which the last second adds less than `liters`: the volume-time plateau of the 2019 standard. */
export function plateauTime(c, liters = 0.025, tMax = 40) {
  const long = { ...c, T: tMax };
  let lo = 1, hi = tMax;
  const gain = (t) => volume6(long, t) - volume6(long, t - 1);
  if (gain(hi) > liters) return tMax;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (gain(m) > liters) lo = m; else hi = m; }
  return hi;
}

/**
 * Add a flow ceiling. The curve reaches the same volume later; T becomes the stretched time.
 * @param {object} c curve without a ceiling @param {{ flow: number, slope?: number, transient?: number }} g flow in L/s
 */
export function withCeiling(c, { flow, slope = 0.05, transient = 0 }) {
  const out = { ...c, openT: c.T, ceiling: { flow, slope, transient, fvc: open(c, c.T)[0] } };
  const { t, n } = table(out);
  // The table was made with the final numbers except T, which it does not read.
  const done = { ...out, T: t[n] };
  tables.set(done, tables.get(out));
  return done;
}

/** Largest share of maximal flow reached during a leak; a larger one would be the blast itself. */
const LEAK_MAX = 0.8;
/**
 * Start the blow with a leak of air whose size gives the back-extrapolated volume `bev`. The lung, and with it the largest flow at each
 * exhaled volume, is unchanged; T becomes longer by the delay, so the FVC is unchanged.
 * @param {object} c curve with or without a ceiling
 * @param {{ bev: number, seconds: number, rise: number }} o bev in liters; seconds is the duration of the leak, extended when the lung
 *   cannot leak that volume in the time; rise is the time constant of the blast in seconds
 */
export function withHesitation(c, { bev, seconds, rise }) {
  let d = seconds;
  const make = (e) => {
    const x = { ...c, T: c.T + d * (1 - e / 3) + (1 - e) * rise, hesitation: { e, d, m: rise } };
    if (c.ceiling) tables.set(x, table(c)); // the lung's own time table does not depend on the leak
    return x;
  };
  const err = (e) => { const x = make(e), { t, pef } = peakFlow6(x); return volume6(x, Math.max(0, t - volume6(x, t) / pef)) - bev; };
  // A stronger leak first raises the back-extrapolated volume and then turns into the blast, so the root is bracketed from below.
  for (let i = 0; i < 5; i++, d *= 1.4) {
    let lo = 0.01, a = err(lo);
    if (a >= 0) return make(lo);
    for (let hi = 0.02; hi <= LEAK_MAX; hi *= 1.35) {
      const b = err(hi);
      if (b > 0) return make(root(err, lo, hi, a, b, 1e-3));
      if (b < a) break;
      lo = hi; a = b;
    }
  }
  return make(0.3);
}
