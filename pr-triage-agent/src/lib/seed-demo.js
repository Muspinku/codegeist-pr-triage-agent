// One-click demo seed for a fresh install.
//
// A judge who installs this app on an empty Jira site must see real triage
// in under a minute, with no GitHub token and no manual setup. One click on
// the global page creates (or reuses) a small demo project whose issues are
// deliberately shaped to show different verdicts: one blocked high-priority
// bug with open subtasks, one ready small task, and one stale unassigned
// migration. The seed is idempotent — issues carry the `pr-triage-demo`
// label and a second click reuses them instead of duplicating — and every
// step degrades gracefully (a missing priority or subtask type becomes a
// warning, never a dead end).
import api, { route } from '@forge/api';
import { rethrowIfNeedsAuthentication } from './auth-error.js';

export const DEMO_LABEL = 'pr-triage-demo';
const PROJECT_NAME = 'PR Triage Demo';
const PROJECT_KEYS = ['PRT', 'PRTD', 'PRTRIAGE'];

// The demo story. Summaries are the identity used to recognise already
// seeded issues on a repeat click, so keep them stable.
export const DEMO_PLAN = [
  {
    role: 'blocker',
    summary: 'Payments API contract freeze for checkout v2',
    issueType: 'Task',
    priority: 'High',
    description:
      'The payments team is freezing the checkout v2 contract. Until this lands, the retry fix cannot be reviewed against a stable API.',
  },
  {
    role: 'blocked',
    summary: 'Fix checkout retry double-charge',
    issueType: 'Bug',
    priority: 'Highest',
    assignToMe: true,
    dueInDays: 3,
    transitionTo: /in progress/i,
    subtasks: ['Reproduce double-charge in staging', 'Add idempotency key to retry call'],
    description:
      'Retrying a timed-out checkout can charge the customer twice. Open this issue and read the PR Triage panel: it is blocked, highest priority, and its subtasks are still open.',
  },
  {
    role: 'ready',
    summary: 'Add retry banner copy to checkout',
    issueType: 'Task',
    priority: 'Low',
    assignToMe: true,
    transitionTo: /in review|review/i,
    description:
      'Small, owned, unblocked copy change. Open the PR Triage panel, enter a small PR size (for example 80 lines / 3 files) and watch the verdict become Ready to review.',
  },
  {
    role: 'stale',
    summary: 'Migrate legacy webhook handler',
    issueType: 'Task',
    priority: 'Highest',
    dueInDays: -14,
    description:
      'Nobody owns this and the due date has passed. PR Triage scores missing ownership and staleness instead of pretending the work is fine.',
  },
];

function adf(text) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}

function dueDate(days) {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

async function jira(method, path, body) {
  // asApp, not asUser: user consent for write/manage scopes loops on
  // some sites (Allow access -> Accept -> prompt again, proven live
  // 19 Dec 2026, NEEDS_AUTHENTICATION_ERR in production logs after
  // consent recorded). The admin already granted these scopes at
  // install; the seed only creates the labelled, idempotent demo the
  // user explicitly clicked for.
  const response = await api.asApp().requestJira(path, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (err) {
    data = null;
  }
  if (response.status === 401) {
    // No valid user grant for the seed's scopes. Surface it as the
    // consent signal so the resolver re-throws and Forge prompts
    // "Allow access" instead of the seed dying on a generic message.
    const err = new Error('Authentication Required');
    err.name = 'NEEDS_AUTHENTICATION_ERR';
    throw err;
  }
  return { status: response.status, ok: response.ok, data };
}

async function findSeededIssues() {
  const jql = `labels = "${DEMO_LABEL}" ORDER BY created ASC`;
  const res = await jira(
    'GET',
    route`/rest/api/3/search/jql?jql=${jql}&fields=summary,status&maxResults=50`
  );
  if (!res.ok || !res.data) return [];
  const issues = res.data.issues || [];
  return issues.map((issue) => ({
    key: issue.key,
    summary: (issue.fields && issue.fields.summary) || '',
    status:
      (issue.fields && issue.fields.status && issue.fields.status.name) || 'unknown',
  }));
}

async function getProject(key) {
  const res = await jira('GET', route`/rest/api/3/project/${key}`);
  return res.ok ? res.data : null;
}

async function createProject(key, leadAccountId) {
  const attempts = [
    {
      projectTypeKey: 'software',
      projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-agility-kanban',
    },
    { projectTypeKey: 'software' },
    {
      projectTypeKey: 'business',
      projectTemplateKey:
        'com.atlassian.jira-core-project-templates:jira-core-simplified-task-tracking',
    },
  ];
  let lastError = 'unknown error';
  for (const attempt of attempts) {
    const res = await jira('POST', route`/rest/api/3/project`, {
      key,
      name: PROJECT_NAME,
      description:
        'Demo data for PR Triage Agent. Safe to delete. Issues are labelled pr-triage-demo.',
      leadAccountId,
      assigneeType: 'PROJECT_LEAD',
      ...attempt,
    });
    if (res.ok) return res.data;
    lastError = `Jira returned ${res.status} creating project ${key}.`;
    // A taken key will fail every template; let the caller try the next key.
    if (res.status === 400 && /key/i.test(JSON.stringify(res.data || {}))) break;
  }
  throw new Error(lastError);
}

async function ensureProject(leadAccountId, warnings) {
  for (const key of PROJECT_KEYS) {
    const existing = await getProject(key);
    if (existing) {
      if (existing.name === PROJECT_NAME) return key;
      warnings.push(`Project key ${key} is taken by another project; trying the next key.`);
      continue;
    }
    try {
      await createProject(key, leadAccountId);
      return key;
    } catch (err) {
      rethrowIfNeedsAuthentication(err);
      // Key taken by a project this user cannot see, or no project-create
      // permission: try the next demo key before giving up.
      warnings.push(`Could not create demo project ${key} (${err.message}); trying the next key.`);
    }
  }
  throw new Error(
    'Could not create the demo project. Creating a project needs Jira admin ' +
      'permission on this site. If you are not an admin, ask an admin to click ' +
      '"Create demo project" once — or create any Jira project yourself, add an ' +
      'issue, and open its PR Triage panel instead.'
  );
}

async function createIssue(projectKey, plan, myAccountId, warnings) {
  const fields = {
    project: { key: projectKey },
    summary: plan.summary,
    issuetype: { name: plan.issueType },
    labels: [DEMO_LABEL],
    description: adf(plan.description),
  };
  if (plan.assignToMe && myAccountId) fields.assignee = { accountId: myAccountId };
  if (plan.dueInDays != null) fields.duedate = dueDate(plan.dueInDays);
  if (plan.priority) fields.priority = { name: plan.priority };

  let res = await jira('POST', route`/rest/api/3/issue`, { fields });
  if (!res.ok && plan.priority) {
    // Some sites rename priorities; the demo still works without one.
    delete fields.priority;
    res = await jira('POST', route`/rest/api/3/issue`, { fields });
    if (res.ok) warnings.push(`Priority "${plan.priority}" is not available on this site; seeded without it.`);
  }
  if (!res.ok || !res.data || !res.data.key) {
    throw new Error(`Jira returned ${res.status} creating "${plan.summary}".`);
  }
  return res.data.key;
}

async function addSubtasks(parentKey, summaries, warnings) {
  for (const summary of summaries || []) {
    const res = await jira('POST', route`/rest/api/3/issue`, {
      fields: {
        project: { key: parentKey.split('-')[0] },
        parent: { key: parentKey },
        summary,
        issuetype: { name: 'Subtask' },
        labels: [DEMO_LABEL],
      },
    });
    if (!res.ok) {
      warnings.push(`Subtask "${summary}" could not be created on this site (Jira ${res.status}).`);
    }
  }
}

async function transition(issueKey, pattern, warnings) {
  if (!pattern) return;
  const res = await jira('GET', route`/rest/api/3/issue/${issueKey}/transitions`);
  const options = (res.data && res.data.transitions) || [];
  const match = options.find((t) => pattern.test((t.to && t.to.name) || t.name || ''));
  if (!match) {
    warnings.push(`${issueKey} has no matching workflow transition; left in its current status.`);
    return;
  }
  const done = await jira('POST', route`/rest/api/3/issue/${issueKey}/transitions`, {
    transition: { id: match.id },
  });
  if (!done.ok) warnings.push(`Could not move ${issueKey} in the workflow (Jira ${done.status}).`);
}

async function linkBlockedBy(blockedKey, blockerKey, warnings) {
  // In Jira's link model the blocker is the inward issue and the blocked
  // work is the outward issue for the "Blocks" link type; viewed from the
  // blocked issue this reads "is blocked by <blocker>".
  const res = await jira('POST', route`/rest/api/3/issueLink`, {
    type: { name: 'Blocks' },
    inwardIssue: { key: blockerKey },
    outwardIssue: { key: blockedKey },
  });
  if (!res.ok) {
    warnings.push(`Could not link ${blockedKey} as blocked by ${blockerKey} (Jira ${res.status}).`);
  }
}

// Repair pass for a repeat click: if the first seed partially failed (link,
// subtask or transition), a later click finishes the story instead of
// reporting success over a silently broken demo.
async function repairIssue(plan, issueKey, existingStatus, warnings) {
  if (plan.subtasks && plan.subtasks.length > 0) {
    const res = await jira(
      'GET',
      route`/rest/api/3/issue/${issueKey}?fields=subtasks`
    );
    const have = new Set(
      (((res.data || {}).fields || {}).subtasks || []).map(
        (sub) => (sub.fields && sub.fields.summary) || ''
      )
    );
    const missing = plan.subtasks.filter((summary) => !have.has(summary));
    if (missing.length > 0) await addSubtasks(issueKey, missing, warnings);
  }
  if (plan.transitionTo && !plan.transitionTo.test(existingStatus || '')) {
    await transition(issueKey, plan.transitionTo, warnings);
  }
}

async function ensureBlockedLink(blockedKey, blockerKey, warnings) {
  const res = await jira(
    'GET',
    route`/rest/api/3/issue/${blockedKey}?fields=issuelinks`
  );
  const links = ((res.data || {}).fields || {}).issuelinks || [];
  const already = links.some(
    (link) =>
      (link.inwardIssue && link.inwardIssue.key === blockerKey) ||
      (link.outwardIssue && link.outwardIssue.key === blockerKey)
  );
  if (!already) await linkBlockedBy(blockedKey, blockerKey, warnings);
}

export async function seedDemo(callerAccountId) {
  const warnings = [];
  const existing = await findSeededIssues();
  const bySummary = new Map(existing.map((i) => [i.summary, i]));
  const seededRoles = DEMO_PLAN.filter((p) => bySummary.has(p.summary));

  // Caller identity comes from the resolver context, not an asUser
  // call — that is the consent path that loops.
  const myAccountId = callerAccountId || null;

  let projectKey = null;
  if (seededRoles.length > 0) {
    projectKey = bySummary.get(seededRoles[0].summary).key.split('-')[0];
  } else {
    if (!myAccountId) {
      throw new Error('Could not read your Jira account, so the demo project has no lead.');
    }
    projectKey = await ensureProject(myAccountId, warnings);
  }

  const keys = {};
  let created = 0;
  for (const plan of DEMO_PLAN) {
    const found = bySummary.get(plan.summary);
    if (found) {
      keys[plan.role] = found.key;
      await repairIssue(plan, found.key, found.status, warnings);
      continue;
    }
    keys[plan.role] = await createIssue(projectKey, plan, myAccountId, warnings);
    created += 1;
    await addSubtasks(keys[plan.role], plan.subtasks, warnings);
    await transition(keys[plan.role], plan.transitionTo, warnings);
  }

  // Ensure the blocked-by link exists exactly once, whether this click
  // created the issues or a previous partial seed left it missing.
  if (keys.blocked && keys.blocker) {
    await ensureBlockedLink(keys.blocked, keys.blocker, warnings);
  }

  return {
    projectKey,
    projectName: PROJECT_NAME,
    created,
    reused: seededRoles.length,
    issues: DEMO_PLAN.map((plan) => ({
      role: plan.role,
      key: keys[plan.role],
      summary: plan.summary,
    })),
    warnings,
    tryNext: [
      `Open ${keys.blocked} and read the PR Triage panel — blocked, highest priority, open subtasks.`,
      `Open ${keys.ready}, enter PR size 80 lines / 3 files, and re-score.`,
      `Ask Rovo: "Triage ${keys.blocked}" or "Who should review ${keys.ready}?"`,
    ],
  };
}
