import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createReference, GROUP_TO_GLI2012 } from '../src/reference/gli.js';

const load = (name) => JSON.parse(fs.readFileSync(new URL(`../src/reference/data/${name}`, import.meta.url), 'utf8'));
const reference = createReference({ GLI2012: load('gli2012.json'), GLI2012fef: load('gli2012_fef.json') });
const [head, ...lines] = fs.readFileSync(new URL('./vectors/rspiro-flow-vectors.csv', import.meta.url), 'utf8').trim().split('\n').map((l) => l.replaceAll('"', '').split(','));
const rows = lines.map((v) => Object.fromEntries(head.map((h, i) => [h, v[i]])));
const groups = Object.fromEntries(Object.entries(GROUP_TO_GLI2012).map(([name, code]) => [code, name]));

/** Largest differences from rspiro over the rows kept: predicted and lower limit as fractions, z in z units. */
function worst(param, measure, keep = () => true) {
  const w = { pred: 0, lln: 0, z: 0 };
  for (const r of rows.filter((x) => x.param === param && keep(x))) {
    const pred = Number(r.pred), lln = Number(r.lln);
    const got = reference.resolveReference(measure, { age: Number(r.age), sex: r.gender === '1' ? 'M' : 'F', heightCm: Number(r.height_cm), group: groups[r.ethnicity], measured: 0.8 * pred }, 'GLI2012');
    w.pred = Math.max(w.pred, Math.abs(got.predicted / pred - 1));
    w.lln = Math.max(w.lln, Math.abs(got.lln / lln - 1));
    if (r.z80 !== 'NA') w.z = Math.max(w.z, Math.abs(got.z - Number(r.z80)));
  }
  return w;
}
function within(got, limit) { for (const k of Object.keys(limit)) assert.ok(got[k] <= limit[k], `${k}: ${got[k]} exceeds the recorded ${limit[k]}`); }

// The limits below are the differences observed on 2026-12-28, rounded up. Any increase fails.
test('FEF25-75 in women agrees with rspiro to the rounding of the workbook coefficients', () => {
  within(worst('FEF2575', 'fef2575', (r) => r.gender === '2'), { pred: 5e-4, lln: 7e-4, z: 2e-3 });
});

// In men rspiro's M and S splines differ from the published workbook, whose S table agrees with the workbook's own polynomial. The
// workbook is kept. The predicted value stays well inside the 2% ceiling set by the project physician; the lower limit does not after 70 years.
test('FEF25-75 in men agrees with rspiro within the recorded difference between the two spline tables', () => {
  const men = (r) => r.gender === '1';
  within(worst('FEF2575', 'fef2575', men), { pred: 4e-3, lln: 6e-2, z: 2.8e-2 });
  within(worst('FEF2575', 'fef2575', (r) => men(r) && Number(r.age) <= 70), { pred: 4e-3, lln: 1.5e-2, z: 2.8e-2 });
});

// rspiro applies the equation for girls up to 20 years; Hankinson 1999, Table 5, changes to the adult equation at 18.
const between18And20 = (r) => r.gender === '2' && Number(r.age) >= 18 && Number(r.age) < 20;
test('PEF equals rspiro wherever both use the same published equation', () => {
  within(worst('PEF', 'pef', (r) => !between18And20(r)), { pred: 1e-12, lln: 1e-12 });
});
test('PEF in women changes to the adult equation at 18 years, as printed in Hankinson 1999, Table 5', () => {
  for (const age of [18, 19.9]) {
    const got = reference.resolveReference('pef', { age, sex: 'F', heightCm: 170, group: 'White' }, 'GLI2012');
    assert.ok(Math.abs(got.predicted - (0.9267 + 0.06929 * age - 0.001031 * age * age + 0.00018623 * 170 * 170)) < 1e-12);
  }
});
