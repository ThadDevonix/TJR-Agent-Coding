import { test, expect } from '@playwright/test';
import { defaultAgents } from '../../packages/shared/src/agents';
test('mobile tools require explicit approval and show command failures', async ({ page }) => {
  const jobs: any[] = [];
  let executions = 0;
  await page.route('**/api/state', (route) =>
    route.fulfill({
      json: {
        projects: [{ id: 'p', name: 'Mobile', path: '/tmp/mobile', archived: false }],
        agents: defaultAgents,
        runs: [],
        settings: {},
      },
    }),
  );
  await page.route('**/api/mobile-tests**', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ json: jobs });
    if (req.url().endsWith('/approval')) {
      executions++;
      jobs[0].status = 'failed';
      jobs[0].output = 'Simulator unavailable';
      return route.fulfill({ json: jobs[0] });
    }
    jobs.push({
      id: 'j',
      request: req.postDataJSON(),
      command: '/usr/bin/xcrun',
      args: ['simctl', 'list', 'devices', 'available', '--json'],
      status: 'waiting_approval',
      output: '',
      createdAt: new Date().toISOString(),
    });
    return route.fulfill({ json: jobs[0] });
  });
  await page.goto('/');
  await page.getByText('ทดสอบมือถือ · Simulator / Emulator', { exact: true }).click();
  await page.getByRole('button', { name: 'เตรียมคำสั่งทดสอบ', exact: true }).click();
  await expect(page.locator('.mobile-job')).toContainText('/usr/bin/xcrun');
  expect(executions).toBe(0);
  await page.getByRole('button', { name: 'อนุมัติรันทดสอบบนเครื่อง', exact: true }).click();
  await expect(page.locator('.mobile-job')).toContainText('Simulator unavailable');
  await expect(page.locator('.mobile-job img')).toHaveCount(0);
  expect(executions).toBe(1);
});

test('a captured PNG can be explicitly attached to the next Agent prompt', async ({ page }) => {
  await page.route('**/api/state', (route) =>
    route.fulfill({
      json: {
        projects: [{ id: 'p', name: 'Mobile', path: '/tmp/mobile', archived: false }],
        agents: defaultAgents,
        runs: [],
        settings: {},
      },
    }),
  );
  await page.route('**/api/mobile-tests**', (route) =>
    route.fulfill({
      json: [
        {
          id: 'shot',
          request: { projectId: 'p', platform: 'ios', action: 'screenshot', device: 'simulator' },
          command: '/usr/bin/xcrun',
          args: [],
          status: 'completed',
          screenshot: true,
          output: 'Screenshot captured',
          createdAt: new Date().toISOString(),
        },
      ],
    }),
  );
  await page.route('**/api/mobile-tests/shot/screenshot', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );
  await page.goto('/');
  await page.getByText('ทดสอบมือถือ · Simulator / Emulator', { exact: true }).click();
  await page.getByRole('button', { name: 'แนบภาพนี้ให้ Agent', exact: true }).click();
  await expect(page.locator('.image-attachments img')).toHaveCount(1);
  await expect(page.locator('.image-attachments img')).toHaveAttribute('alt', 'ios-shot.png');
});
