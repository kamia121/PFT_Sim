import test from 'node:test';
import assert from 'node:assert/strict';
import { PUZZLERS, findPuzzler } from '../src/puzzlers/catalog.js';
import { definePuzzler, startPuzzler, puzzlerView, answerPuzzler, advancePuzzler } from '../src/puzzlers/session.js';
import { renderPuzzler } from '../src/puzzlers/view.js';

test('every authored case completes deterministically with immutable raw values and separate reasoning scores', () => {
  for (const c of PUZZLERS) {
    const original = structuredClone(c.measurements);
    let state = startPuzzler(c);
    for (let i = 0; i < c.stages.length; i++) {
      const view = puzzlerView(c, state);
      assert.equal(view.feedback, null);
      assert.equal(view.reveals.length, i + 1);
      assert.equal(view.question.accepted, undefined);
      assert.equal(view.question.why, undefined);
      const snapshot = JSON.stringify(view);
      for (const future of c.stages.slice(i + 1)) assert.ok(!snapshot.includes(future.reveal));
      const previous = structuredClone(state);
      state = answerPuzzler(c, state, c.stages[i].question.accepted[0]);
      assert.deepEqual(previous.answers.length, i);
      assert.deepEqual(puzzlerView(c, state).measurements, original);
      const fb = puzzlerView(c, state).feedback;
      assert.equal(fb.correct, fb.scored ? true : null);
      if (i < c.stages.length - 1) state = advancePuzzler(c, state);
    }
    const end = puzzlerView(c, state);
    assert.ok(end.complete);
    assert.ok(end.scores.metadata.total > 0 && end.scores.uncertainty.total > 0);
    const interpretationStages = c.stages.filter((s) => s.question.domain === 'interpretation').length;
    assert.equal(end.scores.interpretation.total + end.scores.interpretation.unscored, interpretationStages);
    assert.throws(() => advancePuzzler(c, state));
    assert.throws(() => { c.measurements[0].value = 0; });
  }
});

test('invalid transitions, unknown choices and cross-case state fail explicitly', () => {
  const [a, b] = PUZZLERS, start = startPuzzler(a);
  assert.throws(() => advancePuzzler(a, start));
  assert.throws(() => answerPuzzler(a, start, 'invented'));
  assert.throws(() => puzzlerView(b, start));
  assert.throws(() => findPuzzler('missing'));
  const wrong = a.stages[0].question.options.find(([id]) => !a.stages[0].question.accepted.includes(id))[0];
  const state = answerPuzzler(a, start, wrong);
  assert.equal(puzzlerView(a, state).feedback.correct, false);
  assert.throws(() => answerPuzzler(a, state, a.stages[0].question.accepted[0]));
  assert.deepEqual(startPuzzler(a), start, 'restart clears history deterministically');
  assert.throws(() => definePuzzler({ ...a, stages: [a.stages[0], a.stages[0]] }));
});

test('source-review gates prevent scoring disputed claims and reject invented source IDs/reference outputs', () => {
  const draft = structuredClone(PUZZLERS[0]);
  draft.stages[0].question.claims = ['model.unvalidated-claim'];
  const c = definePuzzler(draft);
  let state = answerPuzzler(c, startPuzzler(c), c.stages[0].question.accepted[0]);
  assert.equal(puzzlerView(c, state).feedback.scored, false);
  assert.equal(puzzlerView(c, state).feedback.correct, null);
  for (let i = 1; i < c.stages.length; i++) {
    state = advancePuzzler(c, state);
    state = answerPuzzler(c, state, c.stages[i].question.accepted[0]);
  }
  assert.equal(puzzlerView(c, state).scores.metadata.unscored, 1);
  draft.stages[0].question.claims = ['invented'];
  assert.throws(() => definePuzzler(draft));
  for (const key of ['predicted', 'lln', 'uln', 'z', 'pctPred', 'percentPredicted']) assert.throws(() => definePuzzler({ ...PUZZLERS[0], derived: { [key]: 1 } }));
});

test('rendering uses only released projection, escapes text and hides feedback until submission', () => {
  const c = PUZZLERS[0], state = startPuzzler(c);
  const html = renderPuzzler(puzzlerView(c, state));
  assert.ok(!html.includes(c.stages[1].reveal));
  assert.ok(!html.includes(c.stages[0].question.why));
  assert.ok(!html.includes('Sources and scope'));
  assert.match(html, /type="submit"/);
  const view = structuredClone(puzzlerView(c, state));
  view.title = '<script>bad()</script>';
  assert.ok(!renderPuzzler(view).includes('<script>'));
  const checked = renderPuzzler(puzzlerView(c, answerPuzzler(c, state, 'metadata')));
  assert.ok(checked.includes(c.stages[0].question.why));
  assert.ok(!checked.includes(c.stages[1].reveal));
  assert.match(checked, /disabled/);
});

/** Expected answer key per authored question: [case id, question id, accepted keys, scored]. A flipped key fails here. */
const KEYS = [
  ['same-breath-new-benchmark', 'check', ['metadata'], true],
  ['same-breath-new-benchmark', 'domains', ['same'], true],
  ['same-breath-new-benchmark', 'limits', ['context'], true],
  ['registration-field-changed', 'input', ['document'], true],
  ['registration-field-changed', 'sensitivity', ['sensitivity'], true],
  ['registration-field-changed', 'development', ['uncertain'], true],
  ['normal-fev1-low-ratio', 'ratio-check', ['ratio'], true],
  ['normal-fev1-low-ratio', 'grade', ['mild', 'ungraded'], false],
  ['normal-fev1-low-ratio', 'context', ['assess'], true],
  ['normal-fvc-low-tlc', 'volume-check', ['check'], true],
  ['normal-fvc-low-tlc', 'restriction', ['restriction'], true],
  ['normal-fvc-low-tlc', 'scope', ['context'], true],
];

test('every question key is pinned, each accepted key scores true and each wrong option scores false when scored', () => {
  const authored = PUZZLERS.flatMap((c) => c.stages.map((s) => [c.id, s.question.id]));
  assert.deepEqual(KEYS.map(([c, q]) => [c, q]), authored, 'the table covers every authored question, in order');
  for (const [caseId, questionId, accepted, scored] of KEYS) {
    const c = findPuzzler(caseId);
    const index = c.stages.findIndex((s) => s.question.id === questionId);
    const { options } = c.stages[index].question;
    assert.deepEqual([...c.stages[index].question.accepted], accepted, `${caseId}/${questionId}`);
    for (const [option] of options) {
      let state = startPuzzler(c);
      for (let i = 0; i < index; i++) state = advancePuzzler(c, answerPuzzler(c, state, c.stages[i].question.accepted[0]));
      const fb = puzzlerView(c, answerPuzzler(c, state, option)).feedback;
      assert.equal(fb.scored, scored, `${caseId}/${questionId} scored state`);
      assert.equal(fb.correct, scored ? accepted.includes(option) : null, `${caseId}/${questionId}/${option}`);
    }
  }
});

test('the normal-FEV1 severity question is unscored until the 2024 reply is independently confirmed, and its text does not assert the reply as settled', () => {
  const c = findPuzzler('normal-fev1-low-ratio');
  const q = c.stages.find((s) => s.question.id === 'grade').question;
  assert.deepEqual(q.claims, ['severity.obstruction-normal-fev1-grade']);
  assert.match(q.why, /not scored/);
  assert.match(q.why, /defines no severity band/);
});

test('titles and intros shown before an answer do not state a stage-1 answer', () => {
  for (const c of PUZZLERS) {
    const first = c.stages[0].question;
    for (const [id, label] of first.options) {
      if (!first.accepted.includes(id)) continue;
      assert.ok(!c.intro.toLowerCase().includes(label.toLowerCase()), `${c.id} intro repeats the key`);
      assert.ok(!c.title.toLowerCase().includes(label.toLowerCase()), `${c.id} title repeats the key`);
    }
    for (const hint of [/read the ratio/i, /investigate what changed/i, /are separate information/i, /should settle/i, /reassuring/i, /did not worsen/i, /not the breath/i]) {
      assert.ok(!hint.test(`${c.title} ${c.intro}`), `${c.id}: ${hint}`);
    }
  }
});
