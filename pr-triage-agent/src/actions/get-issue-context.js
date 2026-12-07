// get-issue-context — the hello-world GET action for the PR Triage Agent.
//
// What it does: given a Jira issue key, it fetches that issue (summary, status,
// assignee, priority, linked issues, subtasks) through the Jira REST API and
// returns a small, structured summary. No LLM is involved: the result is
// deterministic — the same issue key always returns the same summary.
//
// Why it exists: this is the first "hand" of the Rovo agent. The agent's job is
// to triage a pull request against its Jira issue, and it cannot do that
// without first reading the issue. Everything the agent later does (risk
// scoring, reviewer routing, blocker listing) builds on this read.
//
// Auth: api.asUser() — the call runs with the permissions of the user who
// invoked the agent, so the agent only ever sees issues that user can see.
// Required scope (see manifest.yml): read:jira-work.

import api, { route } from '@forge/api';

// Pick out just the fields the agent needs. Returning the whole issue payload
// would waste tokens and leak fields the agent never uses.
function summariseIssue(issue) {
  const fields = issue.fields || {};
  return {
    key: issue.key,
    summary: fields.summary || '',
    status: (fields.status && fields.status.name) || 'unknown',
    priority: (fields.priority && fields.priority.name) || 'unknown',
    assignee: (fields.assignee && fields.assignee.displayName) || 'unassigned',
    // Linked issues (blocks / relates to / etc.) — only key + type + status.
    links: (fields.issuelinks || []).map((link) => {
      const other = link.outwardIssue || link.inwardIssue || {};
      return {
        type: (link.type && (link.type.outward || link.type.inward)) || 'relates to',
        key: other.key || '',
        status: (other.fields && other.fields.status && other.fields.status.name) || 'unknown',
      };
    }),
    // Subtasks — only key + summary + status.
    subtasks: (fields.subtasks || []).map((sub) => ({
      key: sub.key,
      summary: (sub.fields && sub.fields.summary) || '',
      status: (sub.fields && sub.fields.status && sub.fields.status.name) || 'unknown',
    })),
  };
}

export async function handler(event) {
  // Action functions receive their input parameters in the event object.
  // Accept both the direct shape and a wrapped payload shape, so the action
  // keeps working whichever way the platform delivers the input.
  const issueKey = (event && (event.issueKey || (event.payload && event.payload.issueKey))) || '';
  if (!issueKey) {
    return { error: 'Missing required input: issueKey (for example PROJ-123).' };
  }

  try {
    const response = await api.asUser().requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,status,assignee,priority,issuelinks,subtasks`,
      { headers: { Accept: 'application/json' } }
    );

    if (response.status === 404) {
      return { error: `Issue not found: ${issueKey}. Check the key and that you can see the issue.` };
    }
    if (!response.ok) {
      return { error: `Jira request failed with status ${response.status} for issue ${issueKey}.` };
    }

    const issue = await response.json();
    return summariseIssue(issue);
  } catch (err) {
    // Never surface a stack trace to the agent — return a plain error string.
    return { error: `Could not read issue ${issueKey}: ${err && err.message ? err.message : 'unknown error'}.` };
  }
}
