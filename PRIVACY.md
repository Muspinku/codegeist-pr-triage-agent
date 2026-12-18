# Privacy Policy — PR Triage Agent

**Developer:** Andi Lala (Muspinku)
**Contact:** bangfaruqofficial@gmail.com
**Last updated:** 18 December 2026

## What this app does

PR Triage Agent is a Forge app for Jira. It reads Jira issue data (summary, status, priority, assignee, reporter, labels, components, subtasks, issue links, dates) through Atlassian's APIs, acting as the user who invoked it, and computes a deterministic triage score shown in a Jira issue panel, through a Rovo agent, and as MCP tools. The only write the app ever performs is the optional one-click demo seed on its global page: when a user clicks "Create demo project", the app creates a clearly labelled demo project and demo issues (label `pr-triage-demo`) in that user's own Jira site. It never modifies existing issues.

## What data the app collects and stores

**Nothing.** The app:

- does **not** store, copy, or retain any personal data or issue data in its own systems;
- does **not** use Forge storage, a database, or any cache that keeps data longer than the current session;
- does **not** send data to any third-party service — there is no external API, no analytics, no tracking, and no large language model involved;
- processes issue data only in memory, for the duration of a single request, inside Atlassian's Forge runtime.

Install permissions map to that behaviour exactly: `read:jira-work` for triage scoring, and `write:jira-work` + `manage:jira-configuration` solely so the optional demo seed can create its labelled demo project and issues when you click the button. Nothing is written at any other time.

All Jira data stays within Atlassian's infrastructure, under the Atlassian account and permissions of the user who installed the app.

## Changes

If this policy changes, the updated version will be published here. Questions can be sent to bangfaruqofficial@gmail.com.
