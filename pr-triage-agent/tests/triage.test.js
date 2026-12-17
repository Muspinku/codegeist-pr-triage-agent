import { test } from 'node:test';
import assert from 'node:assert/strict';
import { triageIssue, analyseLinks } from '../src/engine/triage.js';

const NOW = new Date('2026-12-17T20:00:00Z');

function issue(overrides = {}) {
  return {
    key: 'PROJ-123',
    fields: {
      summary: 'Fix checkout retry',
      status: { name: 'In Review' },
      priority: { name: 'Medium' },
      assignee: { displayName: 'Ana' },
      reporter: { displayName: 'Ben' },
      issuetype: { name: 'Bug' },
      labels: ['checkout'],
      components: [{ name: 'Payments', lead: { displayName: 'Citra' } }],
      subtasks: [
        { key: 'PROJ-124', fields: { summary: 'a', status: { name: 'Done' } } },
        { key: 'PROJ-125', fields: { summary: 'b', status: { name: 'Done' } } },
      ],
      issuelinks: [],
      updated: '2026-12-17T10:00:00Z',
      ...overrides,
    },
  };
}

test('caps sum to 100 and score is the breakdown sum', () => {
  const r = triageIssue(issue(), { now: NOW });
  assert.equal(r.breakdown.reduce((s, f) => s + f.max, 0), 100);
  assert.equal(r.score, r.breakdown.reduce((s, f) => s + f.points, 0));
  assert.ok(r.score >= 0 && r.score <= 100);
});

test('deterministic: identical evidence, identical score and evidence id', () => {
  const a = triageIssue(issue(), { now: NOW });
  const b = triageIssue(issue(), { now: NOW });
  assert.deepEqual(a, b);
});

test('healthy issue with a small passing PR is ready to review', () => {
  const r = triageIssue(issue(), {
    now: NOW,
    pr: { linesChanged: 120, filesChanged: 4, checks: 'passing', reviewersRequested: true },
  });
  assert.equal(r.verdict, 'Ready to review');
  assert.equal(r.reviewer.name, 'Citra'); // component lead, not assignee
});

test('open blocker raises verdict even when everything else is clean', () => {
  const blocked = issue({
    issuelinks: [{
      type: { inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { key: 'PROJ-99', fields: { summary: 'API', status: { name: 'In Progress' } } },
    }],
  });
  const r = triageIssue(blocked, {
    now: NOW,
    pr: { linesChanged: 50, filesChanged: 2, checks: 'passing', reviewersRequested: true },
  });
  assert.deepEqual(r.blockers.map((b) => b.key), ['PROJ-99']);
  assert.equal(r.verdict, 'Needs work before review');
});

test('done blocker and outward blocks link are not blockers', () => {
  const { blockers } = analyseLinks([
    { type: { inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { key: 'A-1', fields: { status: { name: 'Done' } } } },
    { type: { inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: { key: 'A-2', fields: { status: { name: 'To Do' } } } },
  ]);
  assert.equal(blockers.length, 0);
});

test('missing PR evidence is scored honestly, never invented', () => {
  const r = triageIssue(issue(), { now: NOW });
  const pr = r.breakdown.find((f) => f.key === 'pr');
  assert.equal(pr.points, 10);
  assert.match(pr.detail, /unverified/);
});

test('large failing PR scores far above a small passing one', () => {
  const small = triageIssue(issue(), { now: NOW, pr: { linesChanged: 80, filesChanged: 3, checks: 'passing', reviewersRequested: true } });
  const large = triageIssue(issue(), { now: NOW, pr: { linesChanged: 4000, filesChanged: 90, checks: 'failing', reviewersRequested: false } });
  assert.ok(large.score - small.score >= 15, `${large.score} vs ${small.score}`);
});

test('unassigned, stale, overdue, highest priority is high risk', () => {
  const r = triageIssue(issue({
    assignee: null, reporter: null, components: [],
    status: { name: 'To Do' }, priority: { name: 'Highest' },
    updated: '2026-10-01T00:00:00Z', duedate: '2026-11-01',
    subtasks: [{ key: 'P-1', fields: { summary: 'x', status: { name: 'To Do' } } }],
  }), { now: NOW });
  assert.ok(r.score >= 55, `score ${r.score}`);
  assert.equal(r.reviewer.name, 'Assign an owner first');
  assert.equal(r.context.overdue, true);
});

test('empty / malformed issue never crashes', () => {
  for (const bad of [null, {}, { key: 'X-1', fields: null }]) {
    const r = triageIssue(bad, { now: NOW });
    assert.ok(r.score >= 0 && r.score <= 100);
    assert.ok(r.evidenceId.startsWith('TRI-'));
  }
});
