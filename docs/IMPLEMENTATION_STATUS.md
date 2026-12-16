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

The application filesystem viewer prevents cross-project path traversal and symlink escapes. Canonical project roots are revalidated before execution. Codex sandbox settings are never disabled, and per-agent defaults restrict writes unless the human explicitly approves a run-scoped write grant. Read-only runs and Master planning always stay read-only. Grants are audited, snapshot enabled specialists, and are cleared before retry. Agent defaults are not permanently changed. User Codex config is ignored; API-key environment variables are removed; the adapter requires CLI-reported ChatGPT login.

The Codex sandbox is **not strict per-project read isolation**. Prompt instructions are not OS enforcement. Granular dangerous-command approval is also not implemented with this CLI adapter. These are material gaps against the full specification: use trusted projects on a personal machine, not hostile repositories or multi-user hosting. A future App Server adapter plus stronger filesystem/container isolation is required for that threat model. Log redaction covers common patterns, not arbitrary secrets.

## Delivery and blocked checks

Git was initially blocked by the unaccepted Xcode license. On the user-requested recheck, Apple Git 2.54.0 works and the local feature branch `feat/agent-studio-mvp` was created for the implementation commit. GitHub metadata reported push/admin permission, but an earlier connector branch-creation attempt returned **403 Resource not accessible by integration**. No remote branch or PR has been created. No main push, merge, production deployment or force push is performed.

To verify the Git UI now that CLI access is restored: open a disposable Git repository, modify a tracked file, inspect Diff and branch/status, and confirm the displayed diff matches `git diff HEAD`. Then test new/open/rename/archive, custom agent editing, replay controls and theme/layout persistence manually. Windows/Linux require their own filesystem, process cancellation and CLI sandbox tests.

## Project selector usability update

Moved target selection above dashboard statistics with a visible Thai heading, large labeled selector, canonical workspace path, and an existing-project shortcut. The command center repeats the selected project. Removed automatic first-project selection on a fresh page. Browser tests verified switching between two real workspaces, submitting a run to the selected project, preselecting the existing-directory dialog, and a 390px mobile layout. Build and all 10 unit/integration tests passed; default browser suite: 2 passed, 2 opt-in engine tests skipped. No AI calls were needed for this UI change.

The project picker now uses a searchable list instead of the native name/path dropdown. Names use deterministic Thai-locale alphabetical and numeric sorting, with paths as secondary text and a checkmark for the current selection. Search matches names and folders; no-result guidance is explicit. The browser test verifies sorting despite reverse creation order, search/no results, workspace switching and actual run targeting. Build passed; default E2E: 2 passed, 2 opt-in engine cases skipped (no AI calls).

## macOS folder chooser

Existing-project setup now has a “เลือกโฟลเดอร์…” button backed by macOS AppleScript `choose folder`. It fills the selected canonical directory and suggests its folder name before the user adds the project. The protected POST endpoint validates the result, handles cancellation and bounds the native process runtime; no shell or user-supplied script is used. Other platforms retain manual path entry. Build and 11 unit/integration tests passed. Native dialog interaction is **Not Verified** automatically: integration tests inject a chooser result and browser tests intercept the response to verify form behavior without opening a system dialog. Manual check: Open existing project → Choose folder → select a disposable project directory → verify name/path, then test Cancel.

## Current project-opening flow (supersedes the picker iterations above)

Dashboard now has one “เลือกโปรเจกต์” action: choose a directory in macOS and it is immediately opened, without a project list or Add project confirmation. A canonical directory is registered once; selecting it again reuses its name, memory and history, restoring an archived project when explicitly reopened. Cancellation leaves the current selection unchanged. Existing workspace boundary checks still apply. New project creation/manual entry remain separate for users who need them. Build passed, 12 unit/integration tests passed, default browser tests: 2 passed, 2 opt-in engine tests skipped. Native OS interaction still requires manual verification; automated tests inject the chooser and verify the actual registration/reuse API separately from the UI flow.

## Adjacent project and instruction controls

Moved the existing command form into the project section, immediately below the selected name/path and above dashboard statistics and agent cards. Added a Thai prompt heading and example. No execution policy changes. Build passed; default browser suite: 2 passed, 2 opt-in engine tests skipped. The browser test checks the prompt is inside the project section and appears above the statistics, while existing tests still verify correct run targeting and mobile layout.

## Current simplified work modes

The command center now exposes “อ่านโค้ดก่อน” (default) and “เริ่มพัฒนา”, with Workflow and manual Agent selection collapsed under “ตั้งค่าขั้นสูง”. “เริ่มงาน” creates a pending run; “อนุมัติและเริ่มงาน” is the single authorization point. For development, approval explicitly stores a write grant for currently enabled specialists in that project run. Global Agent defaults are unchanged; planning stays read-only, read-only runs reject grants, and retries clear grants and require fresh approval. Legacy API approval without the grant flag preserves the prior default-permission behavior. The Agent Builder label is now Default permission rather than a hard ceiling.

Verification: production build and formatting checks passed; 13 unit/integration tests passed, including approval gating, dynamic plan permissions, unchanged Agent configuration, legacy API behavior, read-only rejection and retry grant reset. All 4 Chromium E2E tests passed, including real sandboxed Codex file creation/test execution with default-read-only agents and a real read-only Master→QA handoff. The real-engine test no longer edits Agent configuration to enable writes. Native macOS folder-dialog interaction remains separately Not Verified as documented above.

### Image references in task prompts

Implemented PNG/JPEG/WebP selection and drag/drop, previews and removal (3 images, 5 MB each). Images persist with runs and reach every task through Provider; Codex receives temporary files via --image, removed after execution. MIME signatures are checked before execution. Build and existing tests passed; real image-to-UI execution and browser interaction have not been verified. Other document formats are not supported.

### Inline task feedback

Dashboard keeps users next to their prompt after submission and shows the selected/latest project run, approval action, task states, errors and actual outputs. Uses existing event-driven state refresh; no simulated progress. Browser interaction is not yet verified.

### Simplified dashboard request flow

Dashboard now contains project selection, an image attachment icon, prompt, read/do choices, task details and a separate answer area. Removed dashboard statistics and technical panels from this view. Final answers use actual specialist outputs, excluding Master planning JSON; provider instructions request concise answers in the user language. No extra summarization call or fabricated completion. Browser verification remains pending.

Dashboard sizing reduced: centered 980px maximum width, 76px minimum prompt height, tighter spacing and bounded output panels. Visual browser verification remains pending.

Command area uses two equal columns: prompt and answer on the left, Agent status/details on the right, stacking below 850px. Empty states appear before the first run. Browser layout verification remains pending.

### Live Agent activity panel

Right panel now shows working Agent names and actual SSE command, output, tool, file and task events, capped at 80 entries with follow-to-bottom scrolling (pauses when scrolled up). Activity pulse only runs while the run is working and respects reduced motion. No generated code animation or simulated progress. CLI output can arrive only when the engine emits it; token streaming is not implemented. Browser/live-engine verification remains pending.

Live log follow behavior now keys off the latest event sequence rather than retained event count, updates before paint, and follows by default with an explicit pause/resume control. Removed nested scrolling of individual log entries and the enclosing panel. Browser verification remains pending.

Working status uses a prominent Thai badge with three looping animated dots, only while a run is working. Reduced motion displays static dots. Visual verification remains pending.

Agent panel styling adds a workspace header, actual completed/total task count, active Agent cards, activity timeline with Thai event labels, and collapsible task outputs. Colors use existing light/dark theme variables. Visual browser verification remains pending.

Agent panel visual simplification supersedes the previous styling: removed extra workspace header, count and event badges; uses simple colored status framing, neutral cards and existing activity feed. No timeline decoration. Browser visual verification remains pending.

### Direct routing for read-only questions

Read-only automatic requests select one enabled specialist with local keyword rules (Thai/English) and skip Master planning. UI/page questions route to Frontend, with rules for security, tests, databases, backend, architecture and review; unmatched requests fall back to an enabled specialist. Explicit agent selection stays authoritative. Write requests retain Master planning. This is heuristic routing, not semantic classification; no latency benchmark or real-engine verification yet.

### Direct small implementation tasks

Short UI requests mentioning buttons, colors, fonts or spacing can route directly to enabled Frontend without Master. Explicit selections remain authoritative; unknown or cross-service/database/auth/deployment requests keep planning. Routing is conservative keyword matching, not semantic scope detection. All implementation executions receive instructions to check changed behavior, run applicable existing checks, and report actual results/unverified items. These are runtime instructions, not a mechanically enforced test-pass gate. Real-engine verification and latency measurements remain pending.

### Agent network view

Right panel shows all configured Agents around Master, with actual working nodes glowing and animated links. Hub lines show team topology; task dependency links derive from run dependencies. Completed/failed/idle states derive from tasks, with no simulated activity. Live log reduced to 150px below the graph; task details collapsed. Reduced motion disables animation. Browser and real-engine visual verification remain pending.

Agent graph blank-render fix: replaced the network React Flow instance with a responsive SVG and HTML node labels, avoiding viewport initialization. Production build passed. A Chromium test with explicitly mocked run state verified 17 Agent nodes, one visible working Frontend node, and one active link; screenshot inspected. This verifies rendering, not real-engine execution.

Master node now uses a larger robot icon. Glowing directional dashed links from Master animate only for working specialists with actual Master task dependencies in automatic runs; direct specialist runs do not falsely show Master dispatch. Reduced motion keeps links static.

Master avatar updated to a larger full-body humanoid SVG with head, torso, arms and legs; left prompt heading, mode cards and start button compacted. Existing dispatch animation retained.
