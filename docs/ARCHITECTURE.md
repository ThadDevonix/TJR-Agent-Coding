# Architecture and decisions

```mermaid
flowchart LR
  UI[React control center] --> API[Loopback Fastify API]
  API --> DB[(SQLite WAL)]
  API --> Q[Dependency scheduler]
  Q --> P[Provider adapter]
  P --> C[Codex exec JSONL / ChatGPT login]
  C --> E[Normalized event bus]
  E --> DB
  E --> SSE[SSE replay]
  SSE --> UI
  API --> FS[Scoped filesystem / Git]
```

Modular monolith. One local user; no remote or multi-user deployment. SQLite via Node's built-in experimental node:sqlite avoids native compilation (Xcode was initially unavailable). Fastify validates inputs with Zod. React and Monaco provide inspection; React Flow renders dependencies. Plain CSS avoids another build dependency. Persisted ordered events are the source of truth; monitoring never calls AI.

Codex CLI adapter chosen for a small testable execution surface. Official documentation checked: https://learn.chatgpt.com/docs/non-interactive-mode and https://learn.chatgpt.com/docs/app-server on 2026-12-16. Installed exec help verified --json, --sandbox, --ignore-user-config, --output-schema and resume subcommand. CLI sessions emit thread IDs and usage when available. Resume is deferred because the installed resume command does not expose the same sandbox options; a new run carries bounded previous task output instead. App Server is the planned adapter for interactive tool approvals and account rate-limit information.

Execution starts read-only, asks for per-run approval before workspace writes, and always uses Codex sandbox. No full-auto, bypass, trust flag, shell interpolation, or API fallback. User config is ignored to avoid inherited remote MCP integrations; credentials are still managed exclusively by Codex. CLI tool escalation is unavailable: failures requiring approval are surfaced rather than auto-approved. Sandbox read permissions are not a strict per-project confidentiality boundary: stronger isolation needs OS containers. Do not run hostile repositories on a sensitive host.

Master planning uses a JSON schema with tasks and dependencies. Roles are selected by the actual model; manual role selection bypasses planning. DAGs are validated and capped. Dependency output is handed off as structured data, capped to 12 KB per dependency. A project-exclusive lock serializes all tasks within a project (including read-only tasks); distinct projects can run concurrently. This conservative policy prevents overlapping writer conflicts until worktree merge/review support exists. Maximum concurrency defaults to 3; retries default to 2 but remain user-triggered after failures to prevent quota retry loops. Plans and memory are untrusted context and never override execution policy.

## Dependency security maintenance

The initial dependency audit identified advisories in static serving, Monaco's DOMPurify dependency and the test runner. Updated to @fastify/static 11, Monaco 0.58 and Vitest 5.1.2 after checking Node 22 and Fastify 5 compatibility. DOMPurify is explicitly overridden to ^3.5.1 because Monaco pins an affected older version. The complete final npm audit reports zero known advisories. Keep the override until Monaco adopts a patched release, and run the audit again when updating dependencies.

## Simple work modes and scoped authorization

The main UI exposes read-only analysis and development modes. Development approval explicitly grants workspace-write to a snapshot of enabled specialist IDs for that run; Master planning is always read-only. Grants are persisted with approval time and included in the approval audit event. Disabled agents remain disabled, new roles created after approval do not inherit grants, and retries clear grants before asking for fresh approval. Legacy API approval without grantWorkspaceWrite retains the existing agent-default intersection. Read-only runs reject write grants. No global agent permission configuration is mutated and sandbox settings remain enforced.
