/**
 * Maximal inspiration recorded at the end of a forced expiration (generator version 6). The limb is part of the case: FIVC and FIF50 are
 * measured from it, and it is what the flow-volume loop draws.
 *
 * Inspiratory flow has no flow limitation in a healthy airway, so it depends on effort and is close to an ellipse against volume:
 *   F(x) = PIF [4 x (1 - x)]^b,   x the inspired fraction.
 * A lesion outside the thorax narrows during inspiration and holds flow at a ceiling, combined with F as in curve6.js.
 */
const SHARPNESS = 8;
const N = 100;
const INCOMPLETE_P = { 'early-termination': 0.25, 'glottic-closure': 0.35, 'variable-effort': 0.3, cough: 0.2, 'slow-start': 0.15 };
const SEAL_LOST = ['leak', 'mouthpiece-obstruction'];

/**
 * @param {{ fvc: number, faults: string[], belowTlcBy: number, pif: number, ceiling: number|null }} o liters and L/s; belowTlcBy is
 *   the volume (L) by which the blow began below total lung capacity
 * @param {ReturnType<import('./prng.js').createStream>} rng
 * @returns {{ recorded: true, maximal: boolean, afterEofe: boolean, t: number[], v: number[], f: number[], fivc: number, pif: number, fif50: number|null, flags: string[] }}
 *   v is in exhaled volume, from the FVC back toward zero; f is negative
 */
export function recordInspiration({ fvc, faults, belowTlcBy, pif, ceiling }, rng) {
  const nPif = rng.normal(), nFivc = rng.normal(), uIncomplete = rng.uniform(), uShort = rng.uniform(), uShape = rng.uniform(), nCeil = rng.normal();
  const tol = Math.max(0.1, 0.05 * fvc);
  const incomplete = faults.some((f) => SEAL_LOST.includes(f)) || uIncomplete < faults.reduce((p, f) => Math.max(p, INCOMPLETE_P[f] ?? 0), 0);
  const flags = [];
  let fivc = fvc + Math.min(Math.max(0.012 * fvc * nFivc - 0.01 * fvc, -0.7 * tol), 0.6 * tol);
  if (incomplete) { fivc = Math.max(0.3 * fvc, fvc - Math.max((0.08 + 0.2 * uShort) * fvc, 1.4 * tol)); flags.push('incomplete-loop'); }
  else if (belowTlcBy > 0) { fivc = fvc + belowTlcBy; flags.push(fivc - fvc > tol ? 'fivc-exceeds-fvc' : 'closed'); }
  else flags.push('closed');
  const peak = pif * Math.exp(0.05 * nPif) * (incomplete ? 0.8 : 1) * (faults.includes('submaximal-effort') ? 0.8 : 1);
  const b = 0.45 + 0.12 * uShape;
  const top = ceiling === null ? Infinity : ceiling * Math.exp(0.02 * nCeil);
  const flowAt = (x) => {
    const f = peak * Math.pow(Math.max(4 * x * (1 - x), 0), b);
    return top === Infinity ? f : f / Math.pow(1 + Math.pow(f / top, SHARPNESS), 1 / SHARPNESS);
  };
  // Volume samples are cosine-spaced; the time of each step is its volume over the mean flow, integrated in the angle, where it stays finite.
  const t = [0], v = [fvc], f = [0];
  const dtAt = (th) => { const x = (1 - Math.cos(th)) / 2; return (fivc * Math.sin(th)) / 2 / Math.max(flowAt(x), 1e-9); };
  for (let i = 1; i <= N; i++) {
    const h = Math.PI / N, x = (1 - Math.cos(i * h)) / 2;
    t.push(t[i - 1] + h * dtAt((i - 0.5) * h));
    v.push(i === N ? fvc - fivc : fvc - fivc * x);
    f.push(i === N ? 0 : -flowAt(x));
  }
  const at = (0.5 * fvc) / fivc; // flow at half of the forced vital capacity, the volume at which FEF50 is read
  const fif50 = at < 1 ? flowAt(1 - at) : null;
  // Maximal means that the technologist coached a full inspiration after the end of the blow and the patient kept the seal.
  const maximal = !incomplete && !faults.includes('submaximal-effort');
  return { recorded: true, maximal, afterEofe: true, t, v, f, fivc, pif: Math.max(...f.map((q) => -q)), fif50, flags };
}
