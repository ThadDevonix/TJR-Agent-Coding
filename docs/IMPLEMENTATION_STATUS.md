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
| Per-task usage events                                                  | Implemented when emitted | Actual Codex token counters recorded. AI usage tab shows a summed token total (input/cached/output) per run or project from engine-reported values only (unit-tested; not yet browser-verified). Dashboard live heading shows the run token total and, for Codex, remaining account quota % (5-hour and weekly windows) read only from the `rate_limits` field of that thread's own rollout file under `~/.codex/sessions` after each successful turn (unit-tested; reader verified against a real local rollout; not yet verified end-to-end in the browser). Remaining tokens are not shown because neither engine reports a token allowance. Claude remaining % comes from the `unifiedWindows` utilization in Claude CLI `rate_limit_event` (field shape confirmed against a real CLI 2.1.351 run; unit-tested; not yet verified end-to-end in the browser). Per-provider token split and budgets not available                                                          |
| Automatic quota fallback                                               | Deliberately absent      | No paid provider integrated; failed runs require explicit retry                                                                                        |
| Runtime pause / true session resume                                    | Planned                  | Queue pause supported; sessions recorded but adapter starts fresh executions                                                                           |
| GitHub clone/commit/PR/worktree/rollback inside application            | Planned                  | Delivery PR via external connector is separate from application features                                                                               |
| Application preview / development server management                    | Planned                  | No fake preview or port/process status                                                                                                                 |
| Claude Code CLI adapter, per-run engine selection (GPT / Claude)       | Implemented              | Unit/integration tests; real Claude read-only (structured output) and sandboxed write+Bash probes passed; full UI run with Claude not yet verified     |
| Alternative adapters (Ollama, LM Studio, Gemini)                       | Planned                  | Provider interface supports future implementations                                                                                                     |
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

Master node now uses a larger robot icon. Links render as curved fiber-optic cables; light travels from Master (and from agents that completed a handoff) into every agent whose task is actually working, in both automatic and direct runs. Only links into a working agent sway in a gentle wave; idle links stay still (SVG animate on the curve; measured moving in Chromium). Browser-tested with mocked automatic and direct run state. The OS reduced-motion setting disables both the wave and the travelling light.

Master avatar updated to a larger full-body humanoid SVG with head, torso, arms and legs; left prompt heading, mode cards and start button compacted. Existing dispatch animation retained.

### Claude engine and engine picker

A colored dropdown in the "พิมพ์คำสั่งให้ Agent" header (Claude orange, GPT black and white) selects GPT (Codex) or Claude per run (remembered per browser). The run stores its engine; execution uses only that engine and fails with a clear error if unavailable — no silent fallback. `ClaudeProvider` runs `claude -p --output-format stream-json` with user/project settings and MCP servers ignored and `ANTHROPIC_API_KEY` removed so the user's Claude login is used. Read-only runs get only Read/Grep/Glob with `dontAsk`; write runs get Read/Grep/Glob/Edit/Write/Bash with `acceptEdits` and Claude Code's OS sandbox enabled (`allowUnsandboxedCommands: false`). Planning uses `--json-schema`. Images are passed as temp files the agent opens with Read. An agent's configured model applies only to its own engine. Verified: build, 20 unit/integration tests, and a direct real-engine probe (haiku) that read a file into structured output and created a file plus ran `ls` inside the sandbox. Not verified: a complete Master-planned run through the UI with Claude, cancellation/timeout against the real Claude process, and image reading by Claude.

### Quick questions, small-task routing, team preview and QA review

- Read-only questions routed to one agent now use a short prompt (no implementation/test policy, minimal file reads, brief answer). Optional "ตอบเร็วด้วยรุ่นเล็ก" uses Claude `haiku`; Codex has no small model unless `CODEX_LIGHT_MODEL` is set, so the option is disabled for GPT. Verified: integration test, and a real Claude Haiku run through the full API/orchestrator answered "ชื่อแอพชื่ออะไร" from `package.json` in ~6 s with one agent and two file tools.
- Small UI requests (button, input, search, page, icon, text, layout…) route directly to Frontend; "ทุกหน้า", API, database and other broad words still go to Master. Keyword matching, unit-tested.
- Before approval the run card shows which agents will run, the number of AI calls, and the engine. Not browser-tested with a real pending run.
- Opt-in "ให้ QA ตรวจซ้ำ" (default off) appends one QA task after all code-changing tasks, including after a Master plan that lacks QA. Integration-tested for the direct path (Frontend → QA); the Master-plan path and real-engine QA review are not verified.

### End-to-end browser test status

`tests/e2e/workspace.spec.ts` (2 tests) fails on this branch. It expects a region named "โปรเจกต์ของคุณ" and a `.stats` element that neither the current UI nor the committed UI at `d12b13f` renders (checked in source; the committed UI was not re-run). The tests are out of date relative to the UI; they have not been updated yet. `agent-network.spec.ts` (2 tests) passes; `real-engine.spec.ts` is opt-in and was skipped.

### Server crash fix (2026-12-17)

A Claude run on a real project crashed the server: redaction ran on serialized JSON, and a route file containing `authForgotPassword: "/(auth)/…"` matched the password pattern, which stripped a JSON escape and made `JSON.parse` throw inside the engine event handler. Fixes: redaction now walks structured values (`redactValue`) for both events and stored documents; recording an event can no longer throw out of the orchestrator; and engine process groups are terminated when the server process exits, because the detached engine previously kept editing the workspace for ~3 minutes after the crash. Verified: regression unit test with the crashing input, and a simulated crash with a fake engine binary that stopped writing immediately. Not verified: SIGKILL of the server (exit handlers cannot run) still leaves the engine running.

### Reload persistence and server-offline banner

The selected project and the unsent prompt draft are remembered per browser (localStorage) and restored after a reload; a remembered project that no longer exists is cleared. A red sticky banner appears when the server has been unreachable (event stream down or state requests failing) for 3 seconds and disappears once it reconnects; network failures no longer repeat as error messages every poll. Verified with Playwright using mocked API state and aborted API requests; not tested against a real server crash in the browser.

### Decision roles in runtime prompts

Planning, read-only answers and implementation prompts now explicitly treat the user as product decision maker and Master as coordinator. Opinion questions request a direct recommendation with reasons, without invented Master approval; implementation remains subject to existing permission and execution policy. Model compliance is not guaranteed; real-engine behavior has not been verified.

### Follow-up conversation context

Executions now receive up to four earlier runs from the same project, including requests, task status and bounded specialist outputs/errors; Master planning JSON is excluded. Current policy/request takes precedence over untrusted history. Previous images are names only and may need reattachment. This is bounded project history, not full session resume; parallel runs and older/truncated context may need clarification. Real-model follow-up behavior remains unverified.

### Optional LAN access

User-requested start:lan mode opts into non-loopback binding, serves built UI and prints private IPv4 URLs. Requires ephemeral generated Basic authentication for every route including SSE, retains exact Host/Origin and mutation-header checks. Normal start/dev remain loopback. HTTP is unencrypted and intended only for trusted private Wi-Fi, with no port forwarding. Phone/native Wi-Fi verification remains pending.

Codex ENOENT failures now explain missing executable/server PATH or missing working directory, with CODEX_BIN/full-path and restart guidance. No automatic installation or credential access.

### Feature planning and mandatory QA

Direct write routing is now limited to cosmetic text/color/font/spacing edits. New functionality such as search goes through planning by default, which is instructed to cover requirements, design, implementation and testing. Non-cosmetic write requests automatically enable independent QA regardless of the optional UI flag and reject creation if QA is disabled; existing QA task dependency insertion handles review ordering. Manual specialist selections remain respected but feature QA is still required. Classification is heuristic and QA task completion is not a machine-enforced test-pass verdict.

Feature work now requires enabled Reviewer and adds a review task when absent. Security is also required/added for keyword-matched API/auth/user-data/payment/upload/network work. Reviewer/Security run read-only even under a write grant. Existing planner review tasks are retained. This is heuristic coverage, not a guaranteed security verdict. Real-model review behavior remains unverified.

Working badge shows elapsed wall time since the earliest task startedAt, updated every second while mounted. Restores from server timestamps after refresh and includes time between tasks/retries; not CPU time or a completion estimate.

Master portrait replaced with hand-built SVG side-profile AI face inspired by the supplied reference: clipped wire mesh, light points, temple circuits and cyan glow. Stylized vector interpretation rather than an exact image reproduction.

Restore fallback: if browser selection is absent/invalid (e.g. different LAN origin), select the latest server run with an active project, or the only active project. Drafts remain browser-origin-local; this does not recover missing/deleted server databases.

Moved the working status badge and elapsed timer beside the pause/follow control above the live log; toolbar wraps on narrow screens.

Moved pending-run approval beside the blue create/start button (right side). Approval uses type=button and appears only for the visible pending run; disabled while a request is in progress. Existing permission/grant semantics unchanged.

Run status card moved to the upper right of the Agent panel with bounded scrollable text; graph spans below the compact header. Pending plan info and answer area also have bounded internal scrolling. Browser visual verification pending.

Master portrait now uses the user-provided MTJR.png directly as a bundled static asset, replacing the approximate SVG. Existing working glow and dispatch animations remain.

After successful run creation, an animated light trail points from Start toward Approval and briefly highlights Approval. No automatic approval or focus/click movement; reduced motion disables animation.

Working nodes now have gentle glow breathing and an orbit ring; working Master adds slight float/tilt, face light breathing and a scanning light overlay. Effects are restricted to actual working task states and disabled with reduced motion. Visual motion review remains pending.

Master moves partway toward currently working specialists with actual Master task dependencies, with a factual assignment caption. Concurrent recipients rotate every 4.5 seconds; direct specialist runs do not imply Master involvement. This visualizes assignments, not invented dialogue. Reduced motion keeps Master stationary.

Master now has a separate gentle monitoring effect while the run is working and its own task is not active. This does not mark Master as executing or invent a model call. Actual Master execution keeps its stronger effects; all motion stops with the run and respects reduced motion.

2D Master interaction uses mirrored face orientation toward active recipients, gentle nod motion and existing assignment light links. Newly observed completed specialist tasks in automatic runs briefly display actual output excerpts and a return light. Historical completions on initial load do not replay. No generated dialogue or additional model calls; reduced motion disables movement.

### Authorized local mobile tooling

Runtime implementation and QA instructions allow project-scoped local Xcode simulator and Android SDK/Gradle tests using installed tools, with workspace-local iOS outputs, no signing/credentials/install/wipe actions, and explicit sandbox blocker reporting. Host checks found Xcode, available iOS simulators (listing required approved host access), Android Studio, Android SDK emulator/platform-tools and bundled Java 17. No mobile app build, emulator UI test or physical-device execution verified. This is instruction-level authorization; sandbox access is unchanged and no dedicated mobile execution bridge exists.

### External PONIX mobile build verification (2026-12-17)

Verified against the user-selected `ponix-plus-dev/mobile-app-new-design`: TypeScript passed; Android JavaScript bundle export passed under Node 22 (not an APK or emulator UI test). Jest: 188 suites passed/1 failed, 1457 tests passed/1 failed; CouponInlineEntry could not find the expected coupon text and reported missing i18next test context. For iOS, generated native files in an isolated /tmp copy, prepared 139 Pods and built PONIXPlus with Xcode 27.2 for generic iOS Simulator, Debug, code signing disabled: BUILD SUCCEEDED. Original application source was not edited. No simulator app launch, interaction tests or physical-device tests were performed. This host verification does not prove Studio sandbox access to the same tools.

### Explicit native mobile testing broker

Studio now has a separate Mobile Testing panel and approval API. Engine sandboxes and approval flags are unchanged. Every native operation is prepared and displayed, then explicitly approved: list devices, boot an existing iOS Simulator, launch an already installed app, capture a real PNG, or build an existing native project (iOS workspace/scheme or Android Gradle wrapper). No arbitrary shell command endpoint; Android physical-device serials are excluded. Build approval explicitly runs repository build scripts on the host, which are untrusted; this is a separate privileged operation, not an Agent sandbox escalation. Commands are serialized, time-bounded, cancellable, and revalidate canonical workspace paths at approval. Screenshot routes inherit Studio authentication/Host checks. Bounded redacted logs, status and artifact references persist; interrupted jobs are marked unverified after restart. Latest native tool results are included as untrusted project context for subsequent Agent runs; command success is not a QA pass.

Verified actual installed iOS device inventory through the new prepare→approve→execute API path: 57 simulators returned. Automated tests cover separate approval, replay rejection, fixed commands, screenshot bytes, failure honesty, physical-device rejection, path escape, workspace revalidation and cancellation. Test adapter data is not real device evidence. No six-size UI journey or automatic screenshot comparison is implemented. The panel captures the currently displayed device screen; launching requires an installed app. Expo native prebuild/Pods setup, installation of build artifacts, Android AVD startup, physical devices and arbitrary UI automation remain outside this first broker. Existing PONIX source still has no native folders; its earlier isolated build does not change that. Browser and device screenshot verification results are recorded separately below.

Agent executions may propose typed mobile operations using bounded structured request blocks. The orchestrator fixes project scope to the current run and prepares approval requests only; model text never directly executes native commands. Pending native requests auto-open the panel. This is an explicit operation queue, not full interactive Engine approval/resume, and an Agent task finishing does not complete a pending native test. Native results become available to a subsequent Agent request. Chromium verified prepare/approve/failure display; real inventory smoke verified the new API path, while actual screenshot/6-size app QA remains unverified.

Actual capture verification: new Studio native prepare→approve→capture→artifact route captured an iPhone 17 Simulator PNG, 1206 × 2622 pixels, 3,571,677 bytes. This was the currently displayed Simulator screen, not a PONIX UI assertion. On this installed simctl, '-' unexpectedly wrote a literal filename despite help text; capture now targets private staging storage and reads validated PNG bytes. The accidental generated '-' PNG in the PONIX project was removed. Captured images can be explicitly attached to the next Agent prompt (up to the existing 5 MB/image limit); no automatic visual pass verdict is produced.

Final broker validation: Studio production build passed; 32 unit/integration tests passed, including Agent proposal→separate native approval. Real Android inventory completed through the broker with zero running emulators. Chromium mobile-panel tests cover prepare/approval/failure honesty and explicitly attaching a captured PNG to the next prompt. These do not certify PONIX UI flows or six-size coverage.

Codex lookup now respects explicit CODEX_BIN, then executable PATH entries, then the newest installed macOS VS Code Codex extension binary. Only executable paths and directory names are inspected, with canonical paths; no credentials are read and no software is installed. Existing servers must reload this change.

### Current PONIX iOS startup check

After the user generated native files in the real PONIX project, built its PONIXPlus.xcworkspace/scheme for arm64 iOS Simulator with signing disabled: BUILD SUCCEEDED. Installed on an existing iPhone 17 (iOS 27.2), started loopback Metro at port 8083 without loading .env files, and launched with Expo's supported --initialUrl argument. A real screenshot showed the PONIX onboarding page behind a pending OS open-URL confirmation. Runtime logs reported SecureStore missing-entitlement errors, so authentication/storage behavior is not verified. No full flow or six-size UI test was performed. Installed @expo/ui 58.2.0 vs declared ~58.1.2 and worklets 0.13.3 vs declared 0.13.0 were confirmed; neither prevented this native build, and dependencies were not changed. Simulator GUI automation was unavailable through the current UI tool; no confirmation click was fabricated.

iOS native launch now supports an optional validated loopback Metro port using Expo --initialUrl and --terminate-running-process, avoiding URL-based launch confirmations. Preview/approval still applies to the exact native command. Metro and the installed development app must already exist; no automatic removal of arbitrary OS/security prompts.

Verified direct Expo launch on the current iPhone 17 Simulator: restarted the test device once to clear the old URL-confirmation dialog, then launched with --initialUrl pointing to loopback Metro and Expo's per-process __expo_disable_auto_launch=1 option. A real screenshot showed PONIX onboarding without the open-URL dialog or automatic developer help overlay. This suppresses a developer help menu, not security approvals. Existing SecureStore entitlement/runtime warnings remain unresolved; full UI/authentication coverage is not claimed.

Mobile approval UI hardening: requests now time out after 15 seconds without retrying mutations; mutation results update the job immediately instead of keeping all controls disabled through a second list request. Busy text and a prominent blue approval button explain request progress; timeout warns that the server may already have accepted a command. User-specific root cause is not confirmed from a screenshot.

Live diagnosis found an actual native build working while device listing awaited approval. The panel now explains native serialization and labels pending approvals as waiting for the running command; cancellation of the running job remains available. No active user build was stopped.

## Master ↔ Agent speech bubble (2026-12-18)

In automatic runs a speech bubble above Master shows recorded Master → Agent assignments (task instructions, at `startedAt`) and Agent → Master replies (task output or error, at `endedAt`), oldest first. Each message stays until the user closes it; closing shows the next one, with a position counter and "skip all". Built only from persisted task data (`masterConversation`, unit-tested). Verified in Chromium via Playwright with mocked run state (`tests/e2e/agent-network.spec.ts` plus manual screenshots); not yet verified against a live engine run. Replaces the previous timed handoff/reply captions.

## Feature focus (2026-12-18)

Master planning returns `focus` (feature + areas) with its plan; the planning prompt includes the project's current focus and tells Master to treat requests that don't name another feature as follow-ups within it. Focus is saved on the run and project, passed to every later agent prompt as CURRENT FEATURE FOCUS, and shown above the command box as "กำลังคุยเรื่อง" with a clear button (PATCH `focus: null`). Plans without focus are still accepted. Unit-tested; chip and clearing verified in Chromium with mocked state; not yet verified with a live engine planning run. Out-of-scope stop rule and post-plan approval are not implemented yet.

## Plan scope (2026-12-18)

Master's plan schema now also requires `scope` (understanding, include, exclude, outsideImpacts) in the user's language; the generated JSON schema keeps every field required with no additional properties. Scope is stored on the run, emitted as `scope.defined`, passed to every later agent as AGREED SCOPE, and shown on the Dashboard as a "Master เข้าใจว่า" card with จะแก้ / จะไม่แตะ / กระทบฟีเจอร์อื่น (highlighted in amber when non-empty). The scope is informational only: nothing yet stops an agent from editing outside it. Unit-tested; card verified in Chromium with mocked state; not yet verified with a live engine plan.
