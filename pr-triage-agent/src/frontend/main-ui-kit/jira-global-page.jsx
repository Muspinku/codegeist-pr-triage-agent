// Global page: explains the product and how to use it, so a fresh install
// never looks empty or broken. The real work happens in the issue panel
// and in Rovo chat; this page is the map.
import React from 'react';
import ForgeReconciler, { Heading, SectionMessage, Stack, Strong, Text } from '@forge/react';

const FACTORS = [
  ['Open blockers', '20', 'Work that cannot land until another issue finishes.'],
  ['Pull-request evidence', '20', 'PR size and checks — missing evidence is scored as missing, never invented.'],
  ['Open subtasks', '12', 'Unfinished scope hiding inside the issue.'],
  ['Priority pressure', '12', 'A wrong approval costs more on high-priority work.'],
  ['Workflow readiness', '10', 'To Do work is not ready for review, whatever the PR says.'],
  ['Staleness / due date', '10', 'Old or overdue work drifts from main and from reality.'],
  ['Ownership', '8', 'No assignee means nobody answers review comments.'],
  ['Linked open work', '8', 'Overlapping changes in linked issues.'],
];

const App = () => (
  <Stack space="space.200">
    <Heading size="large">PR Triage Agent</Heading>
    <Text>
      Tech leads triaging 20+ pull requests a week do not need another AI
      opinion — they need a verdict they can defend. PR Triage scores every
      PR against its Jira issue with a deterministic engine: same evidence,
      same score, in the issue panel, in Rovo chat and over MCP.
    </Text>
    <SectionMessage appearance="information" title="Start here">
      <Text>
        Open any Jira issue and look at the PR Triage panel for its verdict,
        risk breakdown, suggested reviewer and next actions. Or ask Rovo:
        “Triage open PRs for PROJ-123” or “Who should review this PR?”
      </Text>
    </SectionMessage>
    <Heading size="medium">How the risk score works (0–100)</Heading>
    <Stack space="space.100">
      {FACTORS.map(([label, max, detail]) => (
        <Text key={label}>
          <Strong>{`${label} (max ${max})`}</Strong>
          {` — ${detail}`}
        </Text>
      ))}
    </Stack>
    <Text>
      Verdicts: under 30 Ready to review · 30–54 Review with care ·
      55–74 Needs work before review · 75+ Blocked — high risk.
      No GitHub token is required: link the PR to the issue, or type its
      size into the panel and re-score instantly.
    </Text>
  </Stack>
);

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
