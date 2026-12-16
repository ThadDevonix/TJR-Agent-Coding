import { test, expect } from '@playwright/test';
import type { Project } from '../../packages/shared/src/types';
test('real backend project, approval, source browsing and history without model execution', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your development workspace' })).toBeVisible();
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  const name = 'E2E workspace ' + Date.now();
  await page.getByLabel('Project name').fill(name);
  await page.getByRole('button', { name: 'Add project', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.target-ready strong')).toHaveText(name);
  const projectSection = page.getByRole('region', { name: 'โปรเจกต์ของคุณ' });
  await expect(projectSection.getByLabel('Task prompt')).toBeVisible();
  const commandBox = await projectSection.getByLabel('Task prompt').boundingBox();
  const statsBox = await page.locator('.stats').boundingBox();
  expect(commandBox!.y + commandBox!.height).toBeLessThan(statsBox!.y);
  await expect(page.getByRole('radio', { name: 'อ่านโค้ดก่อน', exact: true })).toBeChecked();
  await expect(page.getByLabel('Workflow template')).not.toBeVisible();
  await expect(page.getByLabel('Agent selection')).not.toBeVisible();
  await page
    .getByLabel('Task prompt')
    .fill('Inspect AGENTS.md and report the project rules. Do not change any files.');
  await page.getByRole('button', { name: 'เริ่มงาน', exact: true }).click();
  const approval = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name, exact: true }) });
  await expect(approval.getByRole('button', { name: 'อนุมัติและเริ่มงาน' })).toBeVisible();
  await approval.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(approval).toHaveCount(0);
  await page.getByRole('button', { name: 'History', exact: true }).first().click();
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await page.getByRole('button', { name: 'Files', exact: true }).click();
  await page.getByRole('button', { name: 'AGENTS.md', exact: true }).click();
  await expect(page.getByText('READ ONLY', { exact: true })).toBeVisible();
  await expect(page.locator('.monaco-editor').first()).toBeVisible();
  await expect(page.locator('.view-lines')).toContainText('Project rules');
});

test('one folder-selection action opens the project directly, including cancellation', async ({
  page,
  request,
}) => {
  const projects: Project[] = [];
  for (const name of ['First project ' + Date.now(), 'Second project ' + Date.now()])
    projects.push(
      await (
        await request.post('/api/projects', {
          headers: { 'X-Studio-Request': '1' },
          data: { name, create: true },
        })
      ).json(),
    );
  let selected = 0;
  let cancel = false;
  // Only the OS dialog response is substituted. Real run creation uses the backend.
  await page.route('**/api/projects/open', (route) =>
    route.fulfill({
      json: cancel ? { cancelled: true } : { cancelled: false, project: projects[selected] },
    }),
  );
  await page.goto('/');
  const picker = page.getByRole('region', { name: 'โปรเจกต์ของคุณ' });
  await expect(page.getByRole('button', { name: 'เริ่มงาน', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Select project', exact: true }).click();
  await expect(picker.locator('.target-ready strong')).toHaveText(projects[0].name);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  selected = 1;
  await page.getByRole('button', { name: 'Select project', exact: true }).click();
  await expect(picker.locator('code')).toHaveText(projects[1].path);
  await expect(page.locator('.command-target')).toContainText(projects[1].name);
  cancel = true;
  await page.getByRole('button', { name: 'Select project', exact: true }).click();
  await expect(picker.locator('code')).toHaveText(projects[1].path);
  await page.getByLabel('Task prompt').fill('Inspect this selected folder.');
  await page.getByRole('button', { name: 'เริ่มงาน', exact: true }).click();
  const approval = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: projects[1].name, exact: true }) });
  await expect(approval).toContainText(projects[1].path);
  await approval.getByRole('button', { name: 'Reject', exact: true }).click();
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Select project', exact: true })).toBeVisible();
  const box = await picker.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
});
