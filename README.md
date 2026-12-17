# TJR Agent Studio

A local-first AI coding control center for macOS. Manage projects and specialist agents, ask a Master Agent for a real task plan, approve execution, and inspect actual Codex commands, changes, handoffs and history. Uses your existing **ChatGPT-authenticated Codex CLI**. No OpenAI API key, billing integration, paid fallback, fake agents or simulated runtime.

This is an initial working MVP, not the entire six-phase roadmap. See [implementation status](docs/IMPLEMENTATION_STATUS.md), [architecture](docs/ARCHITECTURE.md), and [plan](docs/PLAN.md).

## Requirements and macOS installation

- Node.js **22.13+** (tested with 22.23.2), npm, a modern browser.
- Codex CLI available on `PATH`, and a ChatGPT account entitled to Codex. The app can open without either.
- Git and accepted Xcode Command Line Tools license for Git inspection. If Git reports a license error, review and accept the license yourself in Terminal before using Git features.
- Tested CLI: `0.178.0-alpha.5`. The adapter detects installed version and authentication; older CLI versions without `--ignore-user-config` will report execution errors. Upgrade Codex rather than bypassing its safeguards.

```sh
npm ci
codex login
npm run dev
```

Open **http://127.0.0.1:5173**. Backend: `http://127.0.0.1:4317`. Both services bind only to loopback.

For a built frontend:

```sh
npm run build
npm start
```

Then open **http://127.0.0.1:4317**. No frontend CDN or remote Monaco loader is required. Monaco is bundled locally. SQLite uses Node's experimental built-in `node:sqlite`; its experimental warning is expected.

Configuration is read from process environment (the `.env.example` file is a reference, not automatically loaded): `PORT`, `CODEX_BIN`, `STUDIO_DATA_DIR`, `STUDIO_PROJECTS_DIR`. Default private data is `.studio/`, ignored by Git. Keep this folder private; it contains project context, outputs and execution logs. No credentials are stored by Studio.

## Create or open a project

1. On macOS, click **เลือกโปรเจกต์** in Dashboard and choose your project folder in the native dialog. It opens immediately—no separate Add project step. Choosing a previously opened folder restores the same project and history.
2. The selected name and path appear in Dashboard, and the command center repeats the name. Cancel keeps your previous selection.
3. To start an empty project instead, use **New project**. New workspaces get an AGENTS.md; existing folders are never seeded or overwritten automatically. Manual path entry remains available through New project for other platforms.
4. Rename/archive projects under Projects, and edit project memory in Settings. Never store secrets there.

Projects must be separate directories. Nested/overlapping workspaces are rejected. Opening your filesystem root or home directory is rejected.

## Run agents

1. Check the engine in Settings. If disconnected, run `codex login` in your terminal and check again. Studio never extracts or displays the authentication token.
2. Enter a Thai or English task in “พิมพ์คำสั่งให้ Agent”, directly below the selected project folder in Dashboard.
3. Choose **อ่านโค้ดก่อน** to analyze without edits (default), or **เริ่มพัฒนา** to implement changes.
4. Team selection is automatic. Optional Workflow templates and manual specialist selection are inside **ตั้งค่าขั้นสูง**. You do not need to edit Agent permissions for normal development.
5. Click **เริ่มงาน**, review the project, instruction and mode in Approval Center, then click **อนุมัติและเริ่มงาน** or reject. Development approval explicitly grants workspace writes to enabled specialists for this run only; permanent Agent defaults are unchanged. Master planning stays read-only. A retry needs a fresh approval and write grant.

6. Inspect task cards, the plan, actual command outputs, available usage, and structured handoffs. Click a task for its inspector. Files opens read-only Monaco; Diff reads Git directly.
7. Pause the queue in Task Queue (does not pause already running processes). Cancel a run in its inspector. Failed tasks can request a bounded retry and require fresh approval. Review partial changes first.

Example isolated project task:

> Create sum.mjs exporting sum(a,b) and sum.test.mjs using node:test. Test 2+3 and -2+2. Run node --test sum.test.mjs. Do not install dependencies.

A run with automatic selection first executes the Master in a read-only sandbox. Its validated plan becomes real specialist tasks. Dependency output is passed as bounded structured handoffs. One task per project runs at a time, with up to three tasks across distinct projects by default. There are no hidden AI monitoring calls. Failures do not automatically retry or switch providers.

## Add custom agents

Open **Agent Builder**, click **+**, edit the role/instructions/model/default permission/runtime/retries, then save. The registry is data-driven and starts with 17 roles. Live definitions live in SQLite; `agents/*.md` documents the initial roles. Tools are currently controlled by the Codex sandbox; arbitrary per-tool configuration and alternative providers are not implemented. Provider interface: `packages/providers/src/index.ts`.

## GitHub and Git

Clone your repository with your usual trusted Git tooling, then open its local root in Studio. Git status, branch, tracked diff against HEAD and recent commit data are read from Git directly. Untracked files are listed in status but are not part of Git diff. No automatic commits, pushes, merges or deployments occur. In-app clone, worktrees, commits, PRs and rollback remain planned.

## History, replay and efficiency

Select a run and use the bottom **Replay** panel to step through persisted events, play/pause and change speed. Replay executes no tools and makes no AI requests. Use History to return to a past run. Monitoring uses the same stored runtime data in every inspection mode. Eco/Balanced/Deep currently record a preference; extra AI explanations are not implemented or automatically requested.

Project memory and dependency summaries are capped. Full execution events stay out of subsequent prompts. Usage shows only engine-provided token counters; quota and remaining limits are **Not available**. True CLI session resume is deferred; a retry is a fresh run of the same task. Interrupted tasks are marked failed on restart and require review and approval to retry.

## Validation

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Default E2E tests exercise the actual API, browser, project creation, rejected approvals, file opening and history **without calling AI**. Unit/integration scheduler tests use a test-only deterministic adapter; it is never exposed as a production engine.

Opt in to a real sandboxed Codex UI test (consumes your ChatGPT Codex entitlement):

```sh
STUDIO_REAL_ENGINE_TEST=1 npm run test:e2e
```

The real test creates a separate sample workspace, explicitly approves a write task, checks actual files and successful test-command events, verifies the specialist's permanent default permission remains unchanged. Each E2E invocation gets a separate database under `.studio/e2e/`; test workspaces and runs remain there for inspection. Never point this test at a valuable existing project.

## Troubleshooting

- **Codex not found:** install the official CLI and ensure it is on the server's PATH, or set `CODEX_BIN` to its absolute executable path. An IDE's bundled CLI can be selected this way.
- **Logged in with API key:** this adapter deliberately requires `Logged in using ChatGPT`. Authenticate Codex with your ChatGPT account. It removes API-key environment variables from subprocesses and has no fallback provider.
- **CLI asks for permissions / execution fails:** interactive CLI escalation is not supported. Review the error. The app does not bypass sandbox or grant trust to repository MCP servers.
- **Usage limit:** the actual engine error is persisted. Wait for your allowance to reset and request a retry. No paid provider is selected automatically.
- **Git unavailable:** verify `git --version`, Xcode license, and that you opened the repository root. The rest of Studio works independently of Git.
- **Ports busy:** stop the conflicting process. Development expects ports 5173 and 4317. If you change backend `PORT`, update Vite's proxy too.
- **Sandboxed development harness denies loopback/IPC:** run locally in Terminal. Do not disable the agent sandbox to fix a development harness restriction.
- **Existing source file omitted:** hidden files, credential-like filenames, build directories, symlinks, binary files and files larger than 1 MB are deliberately excluded from the source viewer. Refresh Files after an execution.

## Security and limitations

This is a single-user localhost application, not a remote service. The API checks Host/Origin and a custom mutation header. There is no remote authentication; never expose the ports or use a public tunnel. Filesystem APIs use canonical workspace paths, reject traversal/sensitive paths and symlink escapes, and read only bounded text. Git runs with argument arrays, disabled hooks/fsmonitor and no shell. Log redaction is best-effort for common secret patterns; arbitrary secrets in source/output cannot be guaranteed to be detected.

Codex's workspace sandbox limits writes, but **is not a strict per-project read isolation boundary**. Prompt policy is not an OS security boundary. Use trusted local repositories; hostile projects require stronger container isolation, which is not implemented. Studio ignores user Codex config to avoid inheriting external MCP integrations; hooks/project trust are never automatically enabled. Fine-grained tool interception and per-command human approval require a future App Server adapter. Per-run approval does not provide command-level approval; the CLI sandbox remains the enforcement layer.

Not yet implemented: live app preview/dev-server management, source editing, side-by-side diff, worktree merges, structured coverage reporting, direct GitHub operations, quota budgets, alternative engines, OS packaging, true runtime pause/resume, granular priority/reassignment, and automated fix/review loops. Windows and Linux are **Not Verified**. See the status document for verification evidence and remaining work.

## LAN access

Run `npm run build`, then `npm run start:lan`. Open the printed LAN URL (port 4317) on a phone on the same Wi-Fi. Sign in as `studio` using the temporary password printed in that terminal; it changes on every server restart and is not saved. This grants the same controls as the desktop, including approved Agent execution. Use trusted private Wi-Fi: HTTP is unencrypted. Do not expose or port-forward to the Internet. The regular start/dev commands remain loopback only. LAN mode serves the built UI, so rebuild after UI edits. Browser project selection is separate per device; native folder dialogs still appear on the host computer.

### Native mobile tools in Studio

Open **ทดสอบมือถือ · Simulator / Emulator** under the command area. Prepare **ดูอุปกรณ์**, review the exact command and approve it. Then select an existing iOS Simulator UUID or running Android `emulator-...` serial to launch an installed app or capture its current screen. Each operation needs its own approval. Build requires an existing iOS `.xcworkspace` and scheme inside the selected project, or `android/gradlew` with installed offline dependencies; Expo prebuild/Pods preparation is not automatic. Host build scripts run outside the model sandbox only after explicit approval. The original Engine sandbox remains enabled. Screenshots prove capture, not successful UI assertions or six-size coverage. Logs and captures remain private Studio data. Native tool permissions can still be denied by the OS; the error will be shown as a failed operation, not a successful test.
