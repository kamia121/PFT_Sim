import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadDatasets } from '../src/reference/load.js';
import { createReference } from '../src/reference/gli.js';
import { interpret } from '../src/interpret/interpret.js';
import { ARCHETYPES, parseDescriptor } from '../src/core/descriptor.js';
import { decodeCase } from '../src/core/code.js';
import { SCENARIO_IDS, getScenario } from '../src/scenarios/library.js';
import { planBatch, CASE_TYPES, BatchPlanError, MAX_BATCH } from '../src/batch/plan.js';
import { PATTERN_LABELS, ISSUE_LABELS, ISSUE_GROUPS } from '../src/batch/labels.js';
import { batchFiles, caseToken, stackedDocs, UNNAMED_PAGE_RULE, KEY_COLUMNS } from '../src/batch/export.js';
import { makeZip, crc32 } from '../src/batch/zip.js';
import { assembleReport } from '../src/report-page/assemble.js';
import { loadSheetModules } from '../src/report-page/modules.js';

const datasets = await loadDatasets();
const resolve = createReference(datasets).resolveReference;
const ref = { datasets, resolve };
const ALL_TYPES = CASE_TYPES.map((t) => t.id);

test('every archetype and every scenario has a batch label, and the issue groups hold each scenario once', () => {
  for (const a of ARCHETYPES) assert.ok(PATTERN_LABELS[a], `archetype ${a} has no label`);
  for (const id of SCENARIO_IDS) assert.ok(ISSUE_LABELS[id], `scenario ${id} has no label`);
  assert.deepEqual(Object.keys(ISSUE_LABELS).sort(), [...SCENARIO_IDS].sort());
  assert.deepEqual(ISSUE_GROUPS.flatMap((g) => g.ids).sort(), [...SCENARIO_IDS].sort());
  for (const t of CASE_TYPES) for (const a of t.archetypes) assert.ok(ARCHETYPES.includes(a), `${t.id} draws from unknown archetype ${a}`);
});

test('a batch is a pure function of its options', () => {
  const opts = { n: 6, seed: 123456, types: ['prism', 'nonspecific', 'obstruction'], issues: ['qs-early-termination', 'prep-binder'], extraNotes: 1 };
  const a = planBatch(opts, ref).cases.map((c) => c.descriptor);
  const b = planBatch(opts, ref).cases.map((c) => c.descriptor);
  assert.deepEqual(a, b);
  const c = planBatch({ ...opts, seed: 123457 }, ref).cases.map((x) => x.descriptor);
  assert.notDeepEqual(a, c);
});

test('PRISm and nonspecific cases carry those key patterns, on the tests that define them', () => {
  for (const equation of ['GLIglobal', 'GLI2012']) {
    const { cases } = planBatch({ n: 10, seed: 42, types: ['prism', 'nonspecific'], equation }, ref);
    assert.equal(cases.length, 10);
    assert.equal(cases.filter((c) => c.type === 'prism').length, 5);
    assert.equal(cases.filter((c) => c.type === 'nonspecific').length, 5);
    for (const c of cases) {
      assert.equal(interpret(c.caseData.report, resolve, equation).pattern, c.type, `case ${c.index} under ${equation}`);
      assert.equal(c.descriptor.panel, c.type === 'prism' ? 'spirometry' : 'full');
    }
  }
});

test('every key-pattern type is accepted only with its pattern', () => {
  const { cases } = planBatch({ n: 10, seed: 9, types: ALL_TYPES.filter((t) => CASE_TYPES.find((x) => x.id === t).keyPattern) }, ref);
  for (const c of cases) assert.equal(interpret(c.caseData.report, resolve, 'GLIglobal').pattern, CASE_TYPES.find((t) => t.id === c.type).keyPattern);
});

test('each selected issue appears once before any repeats, and only on a case it applies to', () => {
  const issues = ['qs-early-termination', 'dlco-valsalva', 'prep-binder', 'body-obesity'];
  const { cases } = planBatch({ n: 8, seed: 77, types: ALL_TYPES, issues }, ref);
  assert.deepEqual([...new Set(cases.slice(0, 4).map((c) => c.issue))].sort(), [...issues].sort());
  assert.deepEqual(cases.slice(4).map((c) => c.issue), cases.slice(0, 4).map((c) => c.issue));
  for (const c of cases) {
    assert.ok(c.descriptor.scenarioIds.includes(c.issue));
    assert.ok(c.caseData.scenario.ids.includes(c.issue));
    assert.ok(getScenario(c.issue).applies(c.descriptor, null), `${c.issue} does not apply to case ${c.index}`);
  }
});

test('further notes add random scenarios on top of the chosen issue', () => {
  const { cases } = planBatch({ n: 4, seed: 5, types: ['obstruction'], issues: ['qs-slow-start'], extraNotes: 2 }, ref);
  for (const c of cases) assert.ok(c.caseData.scenario.ids.length >= 3, `case ${c.index} holds ${c.caseData.scenario.ids.join(',')}`);
  const plain = planBatch({ n: 3, seed: 5, types: ['normal'] }, ref).cases;
  for (const c of plain) assert.equal(c.descriptor.scenarioLevel, undefined);
});

test('every issue can be placed when every case type is allowed', () => {
  for (const id of SCENARIO_IDS) assert.doesNotThrow(() => planBatch({ n: 1, seed: 11, types: ALL_TYPES, issues: [id] }, ref), id);
});

test('an issue that cannot occur with the selected types, and invalid options, are refused with a message', () => {
  // The obesity note applies only to the obesity archetype, which the PRISm type never draws.
  assert.throws(() => planBatch({ n: 1, seed: 1, types: ['prism'], issues: ['body-obesity-note'] }, ref), BatchPlanError);
  assert.throws(() => planBatch({ n: 0, seed: 1, types: ['prism'] }, ref), BatchPlanError);
  assert.throws(() => planBatch({ n: MAX_BATCH + 1, seed: 1, types: ['prism'] }, ref), BatchPlanError);
  assert.throws(() => planBatch({ n: 2, seed: 1, types: [] }, ref), BatchPlanError);
  assert.throws(() => planBatch({ n: 2, seed: -1, types: ['prism'] }, ref), BatchPlanError);
  assert.throws(() => planBatch({ n: 2, seed: 1, types: ['prism'], issues: ['no-such-issue'] }, ref), BatchPlanError);
});

test('the case code of a batch case reproduces its descriptor', () => {
  const { cases } = planBatch({ n: 3, seed: 3, types: ['prism'], issues: ['qs-early-termination'] }, ref);
  for (const c of cases) assert.deepEqual(parseDescriptor(decodeCase(caseToken(c.descriptor))), c.descriptor);
});

test('CRC-32 matches zlib, and the archive is a readable ZIP', () => {
  const bytes = new TextEncoder().encode('Simulated report ünïcode');
  assert.equal(crc32(bytes), zlib.crc32(bytes));
  const zip = makeZip([{ name: 'a.txt', data: 'one' }, { name: 'dir/b.csv', data: 'x,y\r\n1,2\r\n' }], { date: new Date(2026, 0, 2, 3, 4, 6) });
  const v = new DataView(zip.buffer);
  const end = zip.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  assert.equal(v.getUint16(end + 10, true), 2);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  assert.throws(() => makeZip([{ name: '../x', data: '' }]), RangeError);
  assert.throws(() => makeZip([{ name: 'a', data: '' }, { name: 'a', data: '' }]), RangeError);
  const check = spawnSync('unzip', ['-v'], { encoding: 'utf8' });
  if (check.status !== 0) return; // unzip is not installed: the structural checks above stand
  const dir = mkdtempSync(join(tmpdir(), 'pft-zip-'));
  try {
    writeFileSync(join(dir, 't.zip'), zip);
    const r = spawnSync('unzip', ['-t', join(dir, 't.zip')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(spawnSync('unzip', ['-p', join(dir, 't.zip'), 'dir/b.csv'], { encoding: 'utf8' }).stdout, 'x,y\r\n1,2\r\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the batch files hold a student report and values per case, the links, and the key only when asked for', () => {
  const { cases } = planBatch({ n: 3, seed: 21, types: ['prism', 'nonspecific'], issues: ['qs-early-termination'] }, ref);
  const css = readFileSync(new URL('../src/report/report.css', import.meta.url), 'utf8');
  const args = { planned: cases, resolve, equation: 'GLIglobal', css, baseUrl: 'https://example.org/site/batch.html' };
  const withKey = batchFiles({ ...args, includeKey: true });
  assert.deepEqual(withKey.map((f) => f.name), ['case-01-report.html', 'case-01-values.csv', 'case-02-report.html', 'case-02-values.csv', 'case-03-report.html', 'case-03-values.csv', 'case-links.csv', 'instructor-answer-key.csv', 'README.txt']);
  const key = withKey.find((f) => f.name === 'instructor-answer-key.csv').data;
  assert.ok(key.includes(KEY_COLUMNS[0]));
  assert.ok(key.includes('PRISm (TLC needed)'));
  // One header and three cases; a statement holds line breaks inside quoted cells, so rows are counted by their leading case number.
  assert.equal(key.split('\r\n').filter((l) => /^[123],/.test(l)).length, 3);
  const links = withKey.find((f) => f.name === 'case-links.csv').data;
  assert.ok(links.includes('https://example.org/site/report.html?c='));
  assert.ok(links.includes('copy=instructor'));
  const noKey = batchFiles({ ...args, includeKey: false });
  assert.ok(!noKey.some((f) => /key/.test(f.name)));
  assert.ok(!noKey.find((f) => f.name === 'case-links.csv').data.includes('copy=instructor'));
  for (const f of noKey.filter((x) => x.name.endsWith('-report.html'))) {
    assert.ok(f.data.startsWith('<!doctype html>'));
    assert.ok(!/Impression:/.test(f.data), `${f.name} carries the interpretation statement`);
  }
  const zip = makeZip(withKey);
  assert.equal(new DataView(zip.buffer).getUint16(zip.length - 22 + 10, true), withKey.length);
});

test('stacked printed reports share no element id and keep their own footer pages', async () => {
  const sheets = await loadSheetModules();
  const { cases } = planBatch({ n: 2, seed: 8, types: ['prism', 'nonspecific'] }, ref);
  const html = stackedDocs(cases.map((c) => assembleReport({ caseData: c.caseData, resolve, sheets, copy: 'instructor' }).html));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length);
  for (const i of [1, 2]) {
    assert.ok(html.includes(`@page cont${i}`) && html.includes(`@page apx${i}`));
    assert.ok(html.includes(`.bt-doc-${i} .rp-box.flow.cont{page:cont${i}}`));
  }
  assert.ok(!/@page cont[{\s@]/.test(html), 'an unrenamed @page cont rule remains');
  // One unnamed page rule, before every named one, so that no later unnamed rule overrides a named page's margins.
  assert.equal(html.match(/@page\s*\{/g).length, 1);
  assert.ok(html.startsWith(`<style>${UNNAMED_PAGE_RULE}</style>`));
});
