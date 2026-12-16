# Implementation plan

1. Foundation: React/TypeScript workspace, Fastify loopback backend, SQLite persistence, 17 editable role definitions, projects and settings.
2. Runtime: provider interface; installed Codex CLI JSONL adapter; ChatGPT authentication detection; persisted SSE with replay; cancellation and bounded queue.
3. Collaboration: Master structured planning, validated DAG, dependencies and actual structured handoffs; exclusive project writer lock; bounded parallelism across projects; retries and recovery.
4. Inspection: live events, real command outputs, Monaco source and Git diff, workflow graph and recorded event replay.
5. Control: explicit execution approval, read-only default, queue pause, failure visibility, actual usage, project memory, origin/path security.
6. Verification and delivery: unit/integration/E2E tests, genuine engine smoke test if environment permits, startup and security documentation.

Prefer an honest usable vertical slice over pretending all six roadmap phases are complete. No mock/demo runtime mode.

## Environment discovered 2026-12-16

- Node 22.23.2, npm 10.9.8, Codex CLI 0.178.0-alpha.5; ChatGPT login reported by CLI.
- Repository initially contains only README.md.
- Git blocked by unaccepted Xcode license. Feature branch creation attempted and blocked. Do not accept license on user's behalf.
