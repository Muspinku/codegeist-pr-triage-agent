# PR Triage Agent — Codegeist 2026

Tech leads triaging 20+ pull requests a week do not need another AI
opinion — they need a verdict they can defend. PR Triage Agent is an
Atlassian Forge app (Jira + Rovo) that scores every pull request against
its Jira issue with a **deterministic engine**: same evidence, same
score, in the issue panel, in Rovo chat and over MCP. No LLM in the
scoring path, no GitHub token required.

## What works today

- **Jira issue panel ("PR Triage")** — verdict (Ready to review /
  Review with care / Needs work before review / Blocked — high risk),
  risk score 0–100, the full factor breakdown behind it, a suggested
  reviewer with the reason, blockers, next actions and issue context.
  Enter a PR's lines/files changed to re-score instantly; a PR already
  linked to the issue is detected automatically.
- **Deterministic engine** (`pr-triage-agent/src/engine/triage.js`) —
  eight capped factors summing to 100: open blockers 20, PR evidence
  20, open subtasks 12, priority pressure 12, workflow readiness 10,
  staleness/due date 10, ownership 8, linked open work 8. Missing
  evidence is scored as missing, never invented. Every result carries
  an evidence id (`TRI-…`) that is identical for identical evidence.
- **Rovo agent** with a `get-issue-context` GET action (more triage
  actions landing in the sprint), plus a global page explaining the
  scoring model so a fresh install never looks empty.

## Develop

```bash
cd pr-triage-agent
npm test                                   # engine unit tests (node --test)
forge lint
forge deploy --non-interactive -e development
forge deploy --non-interactive -e production
forge install --non-interactive --upgrade --site <site>.atlassian.net --product jira --environment production
```

Privacy: [PRIVACY.md](PRIVACY.md) · Terms: [TERMS.md](TERMS.md)
