// Global page: the map and the one-click demo seed, so a fresh install on
// an empty site never looks broken. The real work happens in the issue
// panel, in Rovo chat and over MCP; this page gets a judge there in under
// a minute, with no GitHub token.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, Inline, Link, SectionMessage, Spinner, Stack, Strong, Text,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';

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

const ROLE_LABEL = {
  blocker: 'The blocker',
  blocked: 'Blocked bug — open its PR Triage panel first',
  ready: 'Ready task — re-score it with a small PR size',
  stale: 'Stale, unowned, overdue',
};

const App = () => {
  const [seedState, setSeedState] = useState({ status: 'idle', seed: null, error: null });
  const [siteUrl, setSiteUrl] = useState('');

  useEffect(() => {
    view.getContext()
      .then((context) => setSiteUrl(context.siteUrl || ''))
      .catch(() => setSiteUrl(''));
  }, []);

  const seed = async () => {
    setSeedState({ status: 'loading', seed: null, error: null });
    try {
      const result = await invoke('seedDemo', {});
      if (result && result.error) {
        setSeedState({ status: 'error', seed: null, error: result.error });
      } else {
        setSeedState({ status: 'done', seed: result.seed, error: null });
      }
    } catch (err) {
      setSeedState({
        status: 'error',
        seed: null,
        error: 'Could not reach the demo seed. Check you are a site admin, then try again — or open any issue and use the PR Triage panel.',
      });
    }
  };

  const s = seedState.seed;

  return (
    <Stack space="space.200">
      <Heading size="large">PR Triage Agent</Heading>
      <Text>
        Tech leads triaging 20+ pull requests a week do not need another AI
        opinion — they need a verdict they can defend. PR Triage scores every
        PR against its Jira issue with a deterministic engine: same evidence,
        same score, in the issue panel, in Rovo chat and over MCP.
      </Text>

      <Heading size="medium">Try it in one minute</Heading>
      <Text>
        New site, no issues yet? Create the demo project with one click. It
        seeds four labelled issues (pr-triage-demo) shaped to show different
        verdicts — a blocked highest-priority bug, a ready small task, and
        stale unowned work. Safe to delete afterwards; clicking again reuses
        the same issues instead of duplicating them. No GitHub token needed.
        That seed is why the app asks for write and project-creation
        permission at install: triage itself is read-only, and the seed only
        ever creates its own labelled demo project — it never modifies your
        existing issues.
      </Text>
      <Inline space="space.100" alignBlock="center">
        <Button
          appearance="primary"
          onClick={seed}
          isDisabled={seedState.status === 'loading'}
        >
          Create demo project
        </Button>
        {seedState.status === 'loading' && (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text>Creating demo project and issues…</Text>
          </Inline>
        )}
      </Inline>

      {seedState.status === 'error' && (
        <SectionMessage appearance="error" title="Demo seed did not finish">
          <Text>{seedState.error}</Text>
        </SectionMessage>
      )}

      {seedState.status === 'done' && s && (
        <Stack space="space.150">
          <SectionMessage appearance="success" title={`Demo ready — project ${s.projectKey}`}>
            <Text>
              {s.created > 0
                ? `Created ${s.created} demo issue${s.created === 1 ? '' : 's'}${s.reused ? ` and reused ${s.reused}` : ''}.`
                : 'Demo issues already existed, so nothing was duplicated.'}
            </Text>
          </SectionMessage>
          <Stack space="space.050">
            {s.issues.map((issue) => (
              <Text key={issue.key}>
                {siteUrl ? (
                  <Link href={`${siteUrl}/browse/${issue.key}`}>{issue.key}</Link>
                ) : (
                  <Strong>{issue.key}</Strong>
                )}
                {` — ${issue.summary} (${ROLE_LABEL[issue.role] || issue.role})`}
              </Text>
            ))}
          </Stack>
          <Heading size="small">What to try next</Heading>
          <Stack space="space.050">
            {s.tryNext.map((step, i) => (
              <Text key={i}>{`${i + 1}. ${step}`}</Text>
            ))}
          </Stack>
          {s.warnings && s.warnings.length > 0 && (
            <SectionMessage appearance="warning" title="Seeded with notes">
              <Stack space="space.050">
                {s.warnings.map((warning, i) => (
                  <Text key={i}>{warning}</Text>
                ))}
              </Stack>
            </SectionMessage>
          )}
        </Stack>
      )}

      <SectionMessage appearance="information" title="Already have issues?">
        <Text>
          Open any Jira issue and look at the PR Triage panel for its verdict,
          risk breakdown, suggested reviewer and next actions. Or ask Rovo:
          “Triage PROJ-123”, “Who should review PROJ-123?”, “What is blocking
          PROJ-123?” The same four actions are exposed as MCP tools, and every
          surface quotes the identical score and evidence id.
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
        An open blocker caps the verdict at Needs work before review.
        No GitHub token is required: link the PR to the issue, or type its
        size into the panel and re-score instantly.
      </Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
