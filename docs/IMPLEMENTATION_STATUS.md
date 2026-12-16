# Implementation status — 2026-12-16

The repository began with a one-line README. This delivery is a working initial MVP. It does **not** complete all six roadmap phases or every acceptance criterion. No demo runtime exists; test fixtures are confined to automated tests.

| Feature                                                                | Implementation           | Verification                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| React desktop workspace, dark/light themes, responsive layout          | Implemented              | Production build and Chromium browser test passed                                                                                                      |
| Resizable inspector and bottom panel; persistent sizes                 | Partially implemented    | Code reviewed; sidebar resize and full panel collapse planned                                                                                          |
| SQLite projects, settings, registry, runs, ordered events              | Implemented              | Persistence and restart/replay unit test passed                                                                                                        |
| Create/open/rename/archive projects; separate context                  | Implemented              | Create tested through real API/UI; open/rename/archive not individually browser-tested                                                                 |
| Project memory editing, 17 initial roles and custom agents             | Implemented              | Registry seeded in tests; editing/custom form not individually browser-tested                                                                          |
| No mandatory API key; disconnected UI                                  | Implemented              | CLI status and real ChatGPT-authenticated execution verified; missing-engine UI not separately E2E tested                                              |
| CLI adapter, JSONL streaming, process execution, real usage            | Implemented              | Real engine write/test task and read-only Master + QA tasks passed                                                                                     |
| Automatic dynamic role selection and DAG validation                    | Implemented              | Real Master generated QA plan; cycle/duplicate/unknown role rejection unit-tested                                                                      |
| Sequential dependencies and structured handoffs                        | Implemented              | Integration tests and real Master-to-QA handoff passed                                                                                                 |
| Parallel execution across independent projects                         | Implemented              | Global concurrency bound integration-tested; OS parallel real-engine run not separately tested                                                         |
| Same-project concurrent work                                           | Planned                  | Tasks serialized by project lock until worktree conflict management exists                                                                             |
| Eight workflow prompt templates                                        | Partially implemented    | New project/feature/bug/refactor/review/security/performance/deployment preparation; graph editor and template-specific automated review loops planned |
| Task queue pause/resume, cancellation, bounded manual retries, timeout | Implemented              | Queue/cancellation/retry integration-tested; OS termination and timeout not separately E2E tested                                                      |
| Event history, SSE replay/reconnection, duplicate protection           | Implemented              | Persisted ordering tested; browser consumed real events; forced network reconnect/backpressure not separately tested                                   |
| Agent cards, status and actual completed-task counts                   | Implemented              | Real execution displayed in browser; no fabricated progress percentages                                                                                |
| Activity/command/output/error/session inspection                       | Implemented              | Real events and successful command exit codes verified                                                                                                 |
| Source explorer and local Monaco, search/folding/line numbers          | Implemented              | Real file opened through UI; source editing deliberately deferred                                                                                      |
| Git status, branch, tracked diff and commit history endpoints          | Partially implemented    | **Not Verified** in the UI: Git was initially blocked by Xcode license; CLI access is now restored                                                     |
| Diff review/approve/reject, side-by-side diff                          | Planned                  | No per-change approval claim; execution approval is separate                                                                                           |
| Workflow dependency graph                                              | Partially implemented    | Built; interactive graph not separately E2E tested; critical path/filter/fullscreen planned                                                            |
| Recorded replay with steps, play/pause and speed                       | Implemented              | Stored history replay API verified not to call AI; playback controls not separately browser-tested                                                     |
| Structured test results and coverage                                   | Planned                  | Actual test command/output displayed; no inferred pass totals or coverage                                                                              |
| Human execution approval and rejection                                 | Implemented              | Both approved real execution and rejected browser flow passed                                                                                          |
| Per-command approvals and risky-action interception                    | Planned                  | CLI adapter cannot intercept individual tools; sandbox enforced and limitations documented                                                             |
| Priority/reassignment/add instructions to active tasks                 | Planned                  | Existing role configuration and new-run instructions available                                                                                         |
| Context caps, task-scoped instructions and handoffs                    | Implemented              | Core runtime exercised; no whole-repository prompt injection by Studio                                                                                 |
| Eco/Balanced/Deep mode                                                 | Partially implemented    | Preference persisted; monitoring never calls AI; additional explanations not implemented                                                               |
| Per-task usage events                                                  | Implemented when emitted | Actual Codex token counters recorded; aggregate budgets, quota/remaining limits not available                                                          |
| Automatic quota fallback                                               | Deliberately absent      | No paid provider integrated; failed runs require explicit retry                                                                                        |
| Runtime pause / true session resume                                    | Planned                  | Queue pause supported; sessions recorded but adapter starts fresh executions                                                                           |
| GitHub clone/commit/PR/worktree/rollback inside application            | Planned                  | Delivery PR via external connector is separate from application features                                                                               |
| Application preview / development server management                    | Planned                  | No fake preview or port/process status                                                                                                                 |
| Alternative adapters (Ollama, LM Studio, Claude, Gemini)               | Planned                  | Provider interface supports future implementations                                                                                                     |
| Path traversal/symlink escape/Origin/Host/CSRF defenses                | Implemented              | Unit and integration tests passed; OS read isolation caveat below                                                                                      |
| Packaging, Windows, Linux                                              | Planned / Not Verified   | Source runs locally on macOS Node 22; no native package delivered                                                                                      |

## Verification evidence

- `npm run build`: TypeScript and Vite production build passed. Monaco is lazy-loaded from local assets; the main JavaScript bundle is approximately 451 KB (144 KB gzip). The editor chunk remains large.
- `npm test`: 10 core unit/integration tests passed; test-only provider results are never claimed as real-engine evidence.
- Chromium default E2E: created a separate project, submitted a task, rejected execution, inspected history, and opened the actual AGENTS.md source.
- Real engine UI E2E: run `b954d41e-a7be-4055-b635-cea72a8db888`, specialist Backend Developer, created sum.mjs and sum.test.mjs in a new sample workspace; actual `node --test sum.test.mjs` output reported **2 passed, 0 failed**, exit code 0. 24 persisted events, real session ID and token usage.
- Real automatic UI E2E: run `97954a3b-db2f-43cd-9c98-e5f34208c3d3`, Master → QA, two completed tasks, one real structured handoff, actual `node --version` output `v22.23.2`, 33 persisted events and real usage.
- These sample workspaces, events and session references remain under local `.studio/`, excluded from source control. They are genuine execution records, not seeded demo data. Test IDs will differ on subsequent runs.

- Final `npm audit --json`: **0 known vulnerabilities**, including development dependencies. Static serving, Monaco/DOMPurify and Vitest were updated to patched releases.
- Isolated real-engine browser regression: **3 tests passed** (real specialist feature/test, real Master handoff, and approval/history/Monaco source flow). A prior combined run failed due to shared test-state selectors; separate test databases and project-scoped approval selectors corrected the harness.

- After dependency updates, the final default browser run passed the approval/history test and verified an actual rendered Monaco editor and file contents; **1 passed, 2 opt-in real-engine tests skipped**. The two real-engine scenarios above were already verified before the dependency maintenance. Monaco worker imports were adapted to the patched package exports.

## Security boundary

The application filesystem viewer prevents cross-project path traversal and symlink escapes. Canonical project roots are revalidated before execution. Codex sandbox settings are never disabled, and per-agent permission ceilings are intersected with the approved run permission. User Codex config is ignored; API-key environment variables are removed; the adapter requires CLI-reported ChatGPT login.

The Codex sandbox is **not strict per-project read isolation**. Prompt instructions are not OS enforcement. Granular dangerous-command approval is also not implemented with this CLI adapter. These are material gaps against the full specification: use trusted projects on a personal machine, not hostile repositories or multi-user hosting. A future App Server adapter plus stronger filesystem/container isolation is required for that threat model. Log redaction covers common patterns, not arbitrary secrets.

## Delivery and blocked checks

Git was initially blocked by the unaccepted Xcode license. On the user-requested recheck, Apple Git 2.54.0 works and the local feature branch `feat/agent-studio-mvp` was created for the implementation commit. GitHub metadata reported push/admin permission, but an earlier connector branch-creation attempt returned **403 Resource not accessible by integration**. No remote branch or PR has been created. No main push, merge, production deployment or force push is performed.

To verify the Git UI now that CLI access is restored: open a disposable Git repository, modify a tracked file, inspect Diff and branch/status, and confirm the displayed diff matches `git diff HEAD`. Then test new/open/rename/archive, custom agent editing, replay controls and theme/layout persistence manually. Windows/Linux require their own filesystem, process cancellation and CLI sandbox tests.

### Image references in task prompts

Implemented PNG/JPEG/WebP selection and drag/drop, previews and removal (3 images, 5 MB each). Images persist with runs and reach every task through Provider; Codex receives temporary files via --image, removed after execution. MIME signatures are checked before execution. Build and existing tests passed; real image-to-UI execution and browser interaction have not been verified. Other document formats are not supported.
