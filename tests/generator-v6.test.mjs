/**
 * Generator version 6 (SPEC.md, "Generator v6"): the maximal-flow curve, the recorded inspiration, the central-airway archetype, the
 * loop contour, and the FEF25-75 and PEF references. The ranges are regression limits around the recorded numerical check; they are
 * not a clinical validation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ds, resolveReference, interpret, buildCase } from './helpers/rt-cases.mjs';
import { solveCurve6, volume6, flow6, peakFlow6, withCeiling, plateauTime } from '../src/core/curve6.js';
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
