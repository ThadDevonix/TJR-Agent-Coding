import { test, expect } from '@playwright/test';
import { defaultAgents } from '../../packages/shared/src/agents';
const state = {
  projects: [{ id: 'p', name: 'Remembered', path: '/tmp/remembered', archived: false }],
  agents: defaultAgents,
  runs: [],
  settings: {},
};
test('keeps the selected project and unsent prompt across a reload', async ({ page }) => {
  await page.route('**/api/state', (route) => route.fulfill({ json: state }));
  await page.route('**/api/projects/open', (route) =>
    route.fulfill({ json: { cancelled: false, project: state.projects[0] } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Select project', exact: true }).click();
  await expect(page.locator('.target-ready strong')).toHaveText('Remembered');
  await page.getByLabel('Task prompt').fill('ร่างคำสั่งที่ยังไม่ได้ส่ง');
  await page.reload();
  await expect(page.locator('.target-ready strong')).toHaveText('Remembered');
  await expect(page.getByLabel('Task prompt')).toHaveValue('ร่างคำสั่งที่ยังไม่ได้ส่ง');
});
test('shows a persistent banner while the server is unreachable and clears it after', async ({
  page,
}) => {
  await page.route('**/api/state', (route) => route.fulfill({ json: state }));
  await page.goto('/');
  await expect(page.locator('.server-offline')).toHaveCount(0);
  let down = true;
  await page.route('**/api/**', (route) => (down ? route.abort() : route.fallback()));
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  await expect(page.locator('.server-offline')).toBeVisible({ timeout: 12000 });
  await expect(page.locator('.server-offline')).toContainText('เชื่อมต่อ server ไม่ได้');
  down = false;
  await expect(page.locator('.server-offline')).toHaveCount(0, { timeout: 15000 });
});
test('keeps a newly opened project selected before the project list refreshes', async ({
  page,
}) => {
  const fresh = { id: 'new', name: 'Just opened', path: '/tmp/just-opened', archived: false };
  let projects = state.projects;
  await page.route('**/api/state', (route) => route.fulfill({ json: { ...state, projects } }));
  await page.route('**/api/projects/open', async (route) => {
    await route.fulfill({ json: { cancelled: false, project: fresh } });
    // The server only lists the project on a later refresh.
    setTimeout(() => (projects = [...state.projects, fresh]), 500);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Select project', exact: true }).click();
  await expect(page.locator('.target-ready strong')).toHaveText('Just opened');
});
