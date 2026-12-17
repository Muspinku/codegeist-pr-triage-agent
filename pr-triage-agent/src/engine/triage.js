// Deterministic PR triage engine — pure functions, no LLM, no network.
//
// The same issue (+ the same optional PR size) always produces the same
// score, breakdown, verdict and evidence id. That determinism is the
// product promise: the Jira panel, the Rovo agent and (later) the MCP
// tools must all quote identical numbers for identical evidence, so a
// judge can re-run triage and verify the result instead of trusting prose.
//
// Risk score: 0 (ready to review) .. 100 (blocked / high risk).
// Eight factors, each capped, caps sum to exactly 100:
//   blockers 20, subtasks 12, status 10, priority 12,
//   staleness 10, ownership 8, linked work 8, PR evidence 20.

const DONE_STATUSES = ['done', 'closed', 'resolved', 'complete', 'completed'];

function isDone(statusName) {
  return DONE_STATUSES.includes(String(statusName || '').trim().toLowerCase());
}

function daysBetween(earlierIso, now) {
  const t = Date.parse(earlierIso || '');
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 86400000));
}

// Small stable hash (FNV-1a) so identical evidence gets an identical id
// on every surface, without needing a crypto dependency in Forge.
function evidenceId(parts) {
  let hash = 0x811c9dc5;
  const text = parts.join('|');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `TRI-${hash.toString(16).padStart(8, '0').toUpperCase()}`;
}

// Normalise Jira issuelinks. In Jira, a link on issue A with an
// inwardIssue C and type.inward "is blocked by" means C blocks A;
// a link with outwardIssue B and type.outward "blocks" means A blocks B.
export function analyseLinks(issuelinks) {
  const links = (issuelinks || []).map((link) => {
    const type = link.type || {};
    if (link.inwardIssue) {
      return {
        direction: 'inward',
        relation: type.inward || 'relates to',
        key: link.inwardIssue.key || '',
        summary: (link.inwardIssue.fields && link.inwardIssue.fields.summary) || '',
        status: (link.inwardIssue.fields && link.inwardIssue.fields.status && link.inwardIssue.fields.status.name) || 'unknown',
      };
    }
    const other = link.outwardIssue || {};
    return {
      direction: 'outward',
      relation: type.outward || 'relates to',
      key: other.key || '',
      summary: (other.fields && other.fields.summary) || '',
      status: (other.fields && other.fields.status && other.fields.status.name) || 'unknown',
    };
  });
  const blockers = links.filter(
    (l) => l.direction === 'inward' && /blocked by/i.test(l.relation) && !isDone(l.status)
  );
  const openLinked = links.filter((l) => !isDone(l.status));
  return { links, blockers, openLinked };
}

function factor(key, label, points, max, detail) {
  const ratio = max === 0 ? 0 : points / max;
  return {
    key, label, points, max, detail,
    severity: ratio >= 0.7 ? 'high' : ratio >= 0.35 ? 'medium' : 'low',
  };
}

// issue: raw Jira REST issue ({ key, fields }) — only fields we request.
// options: { now?: Date, pr?: { linesChanged, filesChanged, checks, reviewersRequested, url } }
export function triageIssue(issue, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const pr = options.pr || null;
  const fields = (issue && issue.fields) || {};
  const status = (fields.status && fields.status.name) || 'unknown';
  const priority = (fields.priority && fields.priority.name) || 'unknown';
  const assignee = (fields.assignee && fields.assignee.displayName) || null;
  const reporter = (fields.reporter && fields.reporter.displayName) || null;
  const components = (fields.components || []).map((c) => ({
    name: c.name || '',
    lead: (c.lead && c.lead.displayName) || null,
  }));
  const subtasks = (fields.subtasks || []).map((s) => ({
    key: s.key,
    summary: (s.fields && s.fields.summary) || '',
    status: (s.fields && s.fields.status && s.fields.status.name) || 'unknown',
  }));
  const openSubtasks = subtasks.filter((s) => !isDone(s.status));
  const { links, blockers, openLinked } = analyseLinks(fields.issuelinks);
  const ageDays = daysBetween(fields.updated, now);
  const dueDays = fields.duedate ? daysBetween(fields.duedate, now) : null;
  const overdue = Boolean(fields.duedate && Date.parse(fields.duedate) < now.getTime() && !isDone(status));

  const breakdown = [];

  breakdown.push(factor('blockers', 'Open blockers',
    blockers.length === 0 ? 0 : blockers.length === 1 ? 14 : 20, 20,
    blockers.length === 0
      ? 'No open issue is blocking this work.'
      : `Blocked by ${blockers.map((b) => `${b.key} (${b.status})`).join(', ')}.`));

  breakdown.push(factor('subtasks', 'Open subtasks',
    subtasks.length === 0 ? 4 : Math.round((openSubtasks.length / subtasks.length) * 12), 12,
    subtasks.length === 0
      ? 'No subtasks — scope is not broken down, so review scope is unverified.'
      : `${openSubtasks.length} of ${subtasks.length} subtasks still open.`));

  const statusPoints = isDone(status) ? 0
    : /review/i.test(status) ? 2
    : /progress|doing|development/i.test(status) ? 4
    : /to do|backlog|open|new/i.test(status) ? 10 : 7;
  breakdown.push(factor('status', 'Workflow readiness', statusPoints, 10,
    `Issue status is "${status}".`));

  const priorityPoints = { highest: 12, high: 9, medium: 5, low: 2, lowest: 1 }[priority.toLowerCase()] ?? 5;
  breakdown.push(factor('priority', 'Priority pressure', priorityPoints, 12,
    `Priority is ${priority} — higher priority means a wrong review costs more.`));

  let stalePoints = ageDays === null ? 5 : ageDays > 30 ? 10 : ageDays > 14 ? 7 : ageDays > 7 ? 4 : ageDays > 2 ? 1 : 0;
  if (overdue) stalePoints = Math.max(stalePoints, 9);
  breakdown.push(factor('staleness', 'Staleness / due date', stalePoints, 10,
    overdue
      ? `Due date ${fields.duedate} has passed and the issue is not done.`
      : ageDays === null
        ? 'Last-update time is not visible.'
        : `Last updated ${ageDays} day${ageDays === 1 ? '' : 's'} ago.`));

  breakdown.push(factor('ownership', 'Ownership', assignee ? 0 : 8, 8,
    assignee ? `Owned by ${assignee}.` : 'No assignee — nobody owns the fix if review finds a problem.'));

  breakdown.push(factor('linked', 'Linked open work',
    Math.min(8, openLinked.length * 2), 8,
    links.length === 0
      ? 'No linked issues.'
      : `${openLinked.length} of ${links.length} linked issues still open.`));

  // PR evidence: honest about missing data instead of inventing a PR.
  let prDetail;
  let prPoints;
  if (!pr) {
    prPoints = 10;
    prDetail = 'No pull-request evidence linked yet — size and checks are unverified. Enter PR size below or link the PR to re-score.';
  } else if (pr.url && pr.linesChanged == null && pr.filesChanged == null) {
    prPoints = 6;
    prDetail = `Pull request linked (${pr.url}) but its size/checks are not verified yet.`;
  } else {
    const lines = Number(pr.linesChanged) || 0;
    const files = Number(pr.filesChanged) || 0;
    prPoints = lines <= 200 && files <= 10 ? 2
      : lines <= 500 && files <= 20 ? 5
      : lines <= 1000 && files <= 40 ? 9 : 13;
    if (pr.checks === 'failing') prPoints += 5;
    else if (pr.checks === 'pending') prPoints += 2;
    if (pr.reviewersRequested === false) prPoints += 2;
    prPoints = Math.min(20, prPoints);
    prDetail = `PR size ${lines} lines / ${files} files${pr.checks ? `, checks ${pr.checks}` : ''}.`;
  }
  breakdown.push(factor('pr', 'Pull-request evidence', prPoints, 20, prDetail));

  const score = breakdown.reduce((sum, f) => sum + f.points, 0);
  let verdict = score < 30 ? 'Ready to review'
    : score < 55 ? 'Review with care'
    : score < 75 ? 'Needs work before review' : 'Blocked — high risk';
  if (blockers.length > 0 && (verdict === 'Ready to review' || verdict === 'Review with care')) {
    verdict = 'Needs work before review';
  }

  // Reviewer routing: never invent a person. Prefer a component lead who
  // is not the author/assignee, then the reporter, then the assignee as
  // self-check, else say plainly that an owner must be assigned first.
  const lead = components.find((c) => c.lead && c.lead !== assignee);
  const reviewer = lead
    ? { name: lead.lead, reason: `Lead of component "${lead.name}", and not the assignee — independent eyes on the riskiest area.` }
    : reporter && reporter !== assignee
      ? { name: reporter, reason: 'Reported the issue and is not the assignee — can verify the fix matches the original problem.' }
      : assignee
        ? { name: assignee, reason: 'Assignee is the only visible owner — self-check first, then ask a teammate for independent review.' }
        : { name: 'Assign an owner first', reason: 'No assignee, reporter or component lead is visible, so no reviewer can be routed honestly.' };

  const nextActions = breakdown
    .filter((f) => f.severity !== 'low')
    .sort((a, b) => b.points - a.points)
    .slice(0, 4)
    .map((f) => ({
      blockers: `Unblock ${blockers.map((b) => b.key).join(', ') || 'the blocking issue'} or split this PR so it can land independently.`,
      subtasks: 'Finish or explicitly defer the open subtasks before asking for final review.',
      status: 'Move the issue to In Progress / In Review so reviewers can see it is actually ready.',
      priority: 'Keep the review small and focused — priority pressure makes a rushed approval expensive.',
      staleness: 'Rebase / re-verify against current main; stale work hides merge and behaviour drift.',
      ownership: 'Assign an owner who will respond to review comments.',
      linked: 'Check the open linked issues for overlapping changes before merging.',
      pr: 'Link the pull request (or enter its size below) so size and checks can be scored.',
    }[f.key]));
  if (nextActions.length === 0) nextActions.push('Ask the suggested reviewer now — no risk factor is above the low band.');

  return {
    evidenceId: evidenceId([issue && issue.key, score, ...breakdown.map((f) => f.points)]),
    score,
    verdict,
    breakdown,
    reviewer,
    blockers: blockers.map((b) => ({ key: b.key, summary: b.summary, status: b.status })),
    nextActions,
    context: {
      key: (issue && issue.key) || '',
      summary: fields.summary || '',
      issueType: (fields.issuetype && fields.issuetype.name) || 'unknown',
      status,
      priority,
      assignee: assignee || 'unassigned',
      reporter: reporter || 'not visible',
      labels: fields.labels || [],
      components: components.map((c) => c.name).filter(Boolean),
      subtasksDone: subtasks.length - openSubtasks.length,
      subtasksTotal: subtasks.length,
      links: links.map((l) => ({ relation: l.relation, key: l.key, status: l.status })),
      ageDays,
      duedate: fields.duedate || null,
      overdue,
    },
  };
}
