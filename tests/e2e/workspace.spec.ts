import { test, expect } from '@playwright/test';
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
  await expect(page.getByLabel('Select project')).not.toHaveValue('');
  await page
    .getByLabel('Task prompt')
    .fill('Inspect AGENTS.md and report the project rules. Do not change any files.');
  await page.getByRole('button', { name: 'Create run', exact: true }).click();
  const approval = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name, exact: true }) });
  await expect(approval.getByRole('button', { name: 'Approve execution' })).toBeVisible();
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
