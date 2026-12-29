/**
 * Generator version 6 (SPEC.md, "Generator v6"): the maximal-flow curve, the recorded inspiration, the central-airway archetype, the
 * loop contour, and the FEF25-75 and PEF references. The ranges are regression limits around the recorded numerical check; they are
 * not a clinical validation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ds, resolveReference, interpret, buildCase } from './helpers/rt-cases.mjs';
import { solveCurve6, volume6, flow6, peakFlow6, withCeiling, withHesitation, plateauTime } from '../src/core/curve6.js';
import { backExtrapolation } from '../src/core/curve.js';
import { pefReference } from '../src/reference/nhanes3-pef.js';
import { classifyLoop } from '../src/interpret/loop.js';

const quantile = (xs, p) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))];
const sample = (archetype, n, extra = {}) => Array.from({ length: n }, (_, i) => buildCase({ seed: i + 1, archetype, ...extra }, ds));
const index = (s) => (1000 * s.fev1) / (60 * s.pef);

test('the solved curve returns the FVC, FEV1 and PEF it was given, from normal to severe obstruction', () => {
  for (const [fvc, fev1, pef] of [[5.3, 4.35, 10], [3.9, 3.3, 7], [2.8, 2.05, 6], [3.8, 2.4, 6], [3.2, 1.6, 4.2], [2.9, 1.05, 3.35], [2.3, 1.9, 6.5]]) {
    const { curve: c, clamped } = solveCurve6({ fvc, fev1, pef, r: 0.035, T: 12 });
    assert.ok(!clamped);
    assert.ok(Math.abs(volume6(c, 12) - fvc) < 1e-6, 'FVC');
    assert.ok(Math.abs(peakFlow6(c).pef - pef) < 0.01 * pef, `PEF ${peakFlow6(c).pef} for ${pef}`);
    const { t0 } = backExtrapolation(c);
    assert.ok(Math.abs(volume6(c, t0 + 1) - fev1) < 0.002, `FEV1 ${volume6(c, t0 + 1)} for ${fev1}`);
  }
});

test('after the peak, flow falls and volume rises without interruption, and obstruction reaches its plateau later', () => {
  const make = (fvc, fev1, pef) => solveCurve6({ fvc, fev1, pef, r: 0.035, T: 14 }).curve;
  const normal = make(5, 4, 9.5), obstructed = make(4, 1.6, 4);
  for (const c of [normal, obstructed]) {
    let v = 0, f = Infinity;
    for (let t = peakFlow6(c).t + 0.02; t < 14; t += 0.05) {
      assert.ok(volume6(c, t) >= v); assert.ok(flow6(c, t) <= f + 1e-9);
      v = volume6(c, t); f = flow6(c, t);
    }
  }
  assert.ok(plateauTime(obstructed) > plateauTime(normal) + 2);
});

test('a flow ceiling flattens the start of the expiration and lowers PEF more than FEV1', () => {
  const base = solveCurve6({ fvc: 5, fev1: 4, pef: 9.5, r: 0.035, T: 10 }).curve;
  const c = withCeiling(base, { flow: 3 });
  assert.ok(peakFlow6(c).pef <= 3.05);
  const fev1 = (x) => volume6(x, backExtrapolation(x).t0 + 1);
  assert.ok(fev1(c) / fev1(base) > 1.5 * (peakFlow6(c).pef / peakFlow6(base).pef));
  assert.ok(index({ fev1: fev1(c), pef: peakFlow6(c).pef }) <= 1000 / 60 + 0.1, 'FEV1 in one second cannot exceed PEF times one second');
});

test('a hesitant start gives the asked back-extrapolated volume, keeps the FVC and returns to the flow of the same lung', () => {
  const timeAt = (c, v) => { let lo = 0, hi = c.T; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (volume6(c, m) < v) lo = m; else hi = m; } return lo; };
  for (const [fvc, fev1, pef, ceiling] of [[5, 4, 9.5], [4, 1.9, 4.5], [3, 1.45, 3.2], [2.3, 1.9, 6.5], [5, 4, 9.5, 3]]) for (const k of [0.8, 1.5, 2.2]) {
    const lung = solveCurve6({ fvc, fev1, pef, r: 0.035, T: 12 }).curve, base = ceiling ? withCeiling(lung, { flow: ceiling }) : lung;
    const bev = k * Math.max(0.1, 0.05 * fvc), c = withHesitation(base, { bev, seconds: 0.6, rise: 0.05 });
    assert.ok(Math.abs(backExtrapolation(c).bev - bev) < 0.005, `BEV ${backExtrapolation(c).bev} for ${bev}`);
    assert.ok(Math.abs(volume6(c, c.T) - fvc) < 0.003, `FVC ${volume6(c, c.T)}`);
    assert.ok(peakFlow6(c).pef < peakFlow6(base).pef);
    // In obstruction part of the early peak waits for the blast, so flow exceeds that of the unhesitant blow there by a bounded amount.
    const delayed = base.w > 0 && !ceiling, out = delayed ? volume6(c, c.hesitation.d + 0.6) / fvc : 0;
    for (let v = 0.05; v < 0.95; v += 0.05) {
      const excess = flow6(c, timeAt(c, v * fvc)) / flow6(base, timeAt(base, v * fvc)) - 1;
      assert.ok(excess <= (delayed && v < out ? 0.25 : 0.005), `flow at ${v}: ${excess}`);
    }
    for (let t = 0.05, h = 1e-4; t < 3; t += 0.13) assert.ok(Math.abs((volume6(c, t + h) - volume6(c, t - h)) / (2 * h) - flow6(c, t)) < 0.02 * peakFlow6(c).pef, `flow is the slope of volume at ${t}`);
  }
});

test('slow starts exceed the 2019 limit in obstruction as in normal lungs and leave the FEV1 near that of the clean blows', () => {
  for (const archetype of ['normal', 'obstruction', 'mixed']) {
    const ratio = [], change = [];
    for (const c of sample(archetype, 30, { technique: 'fair' })) {
      const ms = c.spirometry.pre.maneuvers, clean = ms.filter((m) => !m.faults.length).map((m) => m.fev1);
      for (const m of ms) {
        if (!m.faults.includes('slow-start')) continue;
        ratio.push(m.bev / Math.max(0.1, 0.05 * m.fvc));
        if (m.faults.length === 1 && clean.length) change.push(m.fev1 / quantile(clean, 0.5) - 1);
      }
    }
    assert.ok(ratio.length > 10 && Math.min(...ratio) > 0.65, `${archetype}: lowest BEV ${Math.min(...ratio)} of the limit`);
    assert.ok(ratio.filter((x) => x > 1).length / ratio.length > 0.5, archetype);
    assert.ok(Math.abs(quantile(change, 0.5)) < 0.03, `${archetype}: median FEV1 change ${quantile(change, 0.5)}`);
  }
});

test('normal adults have a peak flow near the NHANES III prediction and FEV1/PEF is below 8 in most', () => {
  const cases = sample('normal', 60);
  const pct = cases.map((c) => interpret(c.report, resolveReference).flows.pef).filter((x) => x?.available).map((x) => x.percentPredicted);
  assert.ok(quantile(pct, 0.5) > 88 && quantile(pct, 0.5) < 115, `median ${quantile(pct, 0.5)}%`);
  const high = (cs) => cs.filter((c) => index(c.spirometry.pre.summary) > 8).length / cs.length;
  assert.ok(high(cases) < 0.4, `normal ${high(cases)}`);
  assert.ok(high(sample('obstruction', 40)) < 0.1);
  const flat = sample('central-airway', 60, { severity: 3 }).filter((c) => c.truth.flow.site !== 'variable-extrathoracic');
  assert.ok(high(flat) > 0.9, `central ${high(flat)}`);
});

test('expiratory time is longer in obstruction and no longer fixed', () => {
  const fet = (a, x) => sample(a, 25, x).flatMap((c) => c.spirometry.pre.maneuvers.map((m) => m.fet));
  const n = fet('normal', {}), o = fet('obstruction', { severity: 3 });
  assert.ok(new Set(n.map((x) => x.toFixed(1))).size > 20);
  assert.ok(quantile(o, 0.5) > quantile(n, 0.5) + 3);
});

test('the loop contour names the generated site and never a site that is absent', () => {
  for (const a of ['normal', 'obstruction', 'restriction-parenchymal', 'restriction-extraparenchymal']) for (const technique of ['good', 'fair']) {
    for (const c of sample(a, 15, { technique })) assert.ok(['no-plateau', 'not-readable'].includes(c.report.loop.id), `${a} ${c.descriptor.seed}: ${c.report.loop.id}`);
  }
  const seen = new Set();
  for (const technique of ['good', 'fair']) for (const c of sample('central-airway', 40, { technique })) {
    assert.ok([c.truth.flow.site, 'not-readable'].includes(c.report.loop.id), `${c.descriptor.seed}: ${c.truth.flow.site} read as ${c.report.loop.id}`);
    seen.add(c.report.loop.id);
    const s = c.spirometry.pre.summary, q = s.fif50 / s.fef50;
    if (technique === 'good' && c.report.loop.id === 'fixed') assert.ok(q > 0.7 && q < 1.4, `fixed ratio ${q}`);
    if (technique === 'good' && c.report.loop.id === 'variable-extrathoracic') assert.ok(q < 1, `extrathoracic ratio ${q}`);
    if (technique === 'good' && c.report.loop.id === 'variable-intrathoracic') assert.ok(q > 1, `intrathoracic ratio ${q}`);
  }
  for (const id of ['fixed', 'variable-extrathoracic', 'variable-intrathoracic']) assert.ok(seen.has(id), id);
});

test('fewer than two complete loops are not read', () => {
  const c = sample('central-airway', 1)[0], set = structuredClone(c.spirometry.pre);
  set.maneuvers.slice(1).forEach((m) => { m.inspiratory.maximal = false; });
  assert.equal(classifyLoop(set).id, 'not-readable');
});

test('a start below TLC is found by an FIVC above the FVC and makes the maneuver unacceptable', () => {
  let n = 0;
  for (const c of sample('normal', 40, { technique: 'poor' })) c.spirometry.pre.maneuvers.forEach((m, i) => {
    const ev = c.spirometry.pre.summary.evaluations[i];
    if (ev.fivc.status !== 'fail') return;
    n++;
    assert.ok(m.inspiratory.fivc - m.fvc > Math.max(0.1, 0.05 * m.fvc) - 1e-9);
    assert.equal(ev.fev1.acceptable, false); assert.equal(ev.fvc.acceptable, false);
  });
  assert.ok(n > 0, 'the sample holds such a maneuver');
});

test('the archetype is refused under earlier generators, which carry no loop and no flow reference', () => {
  assert.throws(() => buildCase({ v: 5, seed: 1, archetype: 'central-airway' }, ds), /generator version 6/);
  const c = buildCase({ v: 5, seed: 1, archetype: 'normal' }, ds);
  assert.equal(c.report.loop, undefined);
  assert.equal(interpret(c.report, resolveReference).key.loop, undefined);
});

test('PEF reference: hand calculation from Hankinson 1999 Tables 4 and 5, and no value above 80 years', () => {
  const at = (sex, age, heightCm) => pefReference({ sex, age, heightCm });
  const near = (x, p, l) => { assert.ok(Math.abs(x.predicted - p) < 0.01, `${x.predicted}`); assert.ok(Math.abs(x.lln - l) < 0.01, `${x.lln}`); };
  near(at('M', 30, 177), 10.18, 7.89);
  near(at('F', 70, 163), 5.67, 3.95);
  assert.ok(!at('M', 81, 177)?.predicted);
});

test('FEF25-75 and PEF are printed for reading and never enter the key', () => {
  const c = sample('obstruction', 1)[0], a = interpret(c.report, resolveReference);
  assert.ok(Number.isFinite(a.flows.fef2575.z));
  assert.ok(!('fef2575' in a.measures) && !('pef' in a.measures));
  const changed = structuredClone(c.report);
  changed.flows = Object.fromEntries(Object.entries(changed.flows).map(([k, v]) => [k, typeof v === 'number' ? v * 0.3 : v]));
  assert.deepEqual(interpret(changed, resolveReference).key, a.key);
});

test('after a slow start the glottis closes after the blast has begun, and the first second counts from time zero', () => {
  let n = 0;
  for (const archetype of ['normal', 'obstruction', 'mixed']) for (const c of sample(archetype, 30, { technique: 'poor' })) for (const m of c.spirometry.pre.maneuvers) {
    if (!m.faults.includes('slow-start') || !m.faults.includes('glottic-closure')) continue;
    n++;
    assert.ok(m.closedAfterZero >= 0.5 && Math.abs(m.glottisClosedAt - m.t0 - m.closedAfterZero) < 1e-9, `closed ${m.closedAfterZero} s after time zero`);
    assert.ok(m.fvc > 2 * m.bev, `FVC ${m.fvc} against a BEV of ${m.bev}`);
  }
  assert.ok(n >= 5, `${n} blows`);
});

test('a slow start lowers peak flow about as much as in recorded slow blows where these exist (research/nhanes-slow-starts)', () => {
  const loss = { mild: [], severe: [] };
  for (const archetype of ['obstruction', 'mixed', 'bd-discordant']) for (const c of sample(archetype, 40, { technique: 'fair' })) {
    const ms = c.spirometry.pre.maneuvers.filter((m) => !m.faults.includes('cough') && !m.faults.includes('glottic-closure'));
    const mean = (x, k) => x.reduce((s, m) => s + m[k], 0) / x.length;
    const slow = ms.filter((m) => m.bev > Math.max(0.1, 0.05 * m.fvc)), prompt = ms.filter((m) => !slow.includes(m));
    if (!slow.length || prompt.length < 2) continue;
    loss[mean(prompt, 'fev1') / mean(prompt, 'fvc') < 0.5 ? 'severe' : 'mild'].push(1 - mean(slow, 'pef') / mean(prompt, 'pef'));
  }
  const of = (k) => `${k}: ${loss[k].length} sessions, median loss ${quantile(loss[k], 0.5)}`;
  assert.ok(loss.mild.length >= 8 && quantile(loss.mild, 0.5) > 0.2 && quantile(loss.mild, 0.5) < 0.42, of('mild'));
  assert.ok(loss.severe.length >= 8 && quantile(loss.severe, 0.5) < 0.55, of('severe'));
});
