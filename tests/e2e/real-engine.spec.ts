import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test('real Codex creates and tests a feature through the UI', async ({ page, request }) => {
  test.skip(process.env.STUDIO_REAL_ENGINE_TEST !== '1', 'Opt-in: consumes ChatGPT Codex usage');
  test.setTimeout(180000);
  const engine = await (await request.get('/api/engine')).json();
  expect(engine.authenticated).toBe(true);
  const state = await (await request.get('/api/state')).json();
  const backend = state.agents.find((a: any) => a.id === 'backend');
  expect(backend.permission).toBe('read-only');
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'New project', exact: true }).click();
    const name = 'Real Codex smoke ' + Date.now();
    await page.getByLabel('Project name').fill(name);
    await page.getByRole('button', { name: 'Add project', exact: true }).click();
    await expect(page.locator('.target-ready strong')).toHaveText(name);
    await page.getByText('ตั้งค่าขั้นสูง', { exact: true }).click();
    await page.getByLabel('Agent selection').selectOption('backend');
    await page.getByRole('radio', { name: 'เริ่มพัฒนา', exact: true }).check();
    await page
      .getByLabel('Task prompt')
      .fill(
        'Create sum.mjs exporting sum(a,b) as a named export, and sum.test.mjs using node:test and node:assert/strict with two tests: sum(2,3) equals 5 and sum(-2,2) equals 0. Run node --test sum.test.mjs. Do not install anything. Report actual results.',
      );
    await page.getByRole('button', { name: 'เริ่มงาน', exact: true }).click();
    await page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })
      .getByRole('button', { name: 'อนุมัติและเริ่มงาน' })
      .click();
    await expect
      .poll(
        async () => {
          const s = await (await request.get('/api/state')).json();
          return s.runs.find(
            (r: any) => r.projectId === s.projects.find((p: any) => p.name === name)?.id,
          )?.status;
        },
        { timeout: 150000, intervals: [1000, 2000] },
      )
      .toMatch(/completed|failed/);
    const saved = await (await request.get('/api/state')).json();
    const project = saved.projects.find((p: any) => p.name === name);
    const run = saved.runs.find((r: any) => r.projectId === project.id);
    expect(run.status, JSON.stringify(run.tasks)).toBe('completed');
    expect(await readFile(project.path + '/sum.mjs', 'utf8')).toContain('sum');
    const events = await (await request.get('/api/events?runId=' + run.id)).json();
    expect(
      events.events.some(
        (e: any) =>
          e.type === 'command.completed' &&
          e.payload.exitCode === 0 &&
          String(e.payload.output).includes('pass'),
      ),
    ).toBe(true);
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await page.getByLabel('Select run').selectOption(run.id);
    await expect(page.getByText('Task completed', { exact: true })).toBeVisible();
    await page.screenshot({ path: '.studio/screenshots/real-execution.png', fullPage: true });
  } finally {
    const after = await (await request.get('/api/state')).json();
    expect(after.agents.find((a: any) => a.id === 'backend').permission).toBe(backend.permission);
  }
});
test('real Master plans a specialist task and passes a structured handoff', async ({
  page,
  request,
}) => {
  test.skip(process.env.STUDIO_REAL_ENGINE_TEST !== '1', 'Opt-in: consumes ChatGPT Codex usage');
  test.setTimeout(180000);
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  const name = 'Real Master smoke ' + Date.now();
  await page.getByLabel('Project name').fill(name);
  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  await expect(page.locator('.target-ready strong')).toHaveText(name);
  await page
    .getByLabel('Task prompt')
    .fill(
      'Use exactly one QA Engineer task to inspect AGENTS.md, run node --version, and report the actual Node version and project rules. Read-only; do not change any files.',
    );
  await page.getByRole('button', { name: 'เริ่มงาน', exact: true }).click();
  await page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
    .getByRole('button', { name: 'อนุมัติและเริ่มงาน' })
    .click();
  await expect
    .poll(
      async () => {
        const s = await (await request.get('/api/state')).json();
        return s.runs.find(
          (r: any) => r.projectId === s.projects.find((p: any) => p.name === name)?.id,
        )?.status;
      },
      { timeout: 150000, intervals: [1000, 2000] },
    )
    .toMatch(/completed|failed/);
  const saved = await (await request.get('/api/state')).json();
  const project = saved.projects.find((p: any) => p.name === name);
  const run = saved.runs.find((r: any) => r.projectId === project.id);
  expect(run.status, JSON.stringify(run.tasks)).toBe('completed');
  expect(run.tasks.length).toBeGreaterThanOrEqual(2);
  expect(run.tasks[0].agentId).toBe('master');
  const events = await (await request.get('/api/events?runId=' + run.id)).json();
  expect(
    events.events.some((e: any) => e.type === 'agent.message' && e.payload.from === 'master'),
  ).toBe(true);
  expect(
    events.events.some((e: any) => e.type === 'command.completed' && e.payload.exitCode === 0),
  ).toBe(true);
});
