import { test, expect } from '@playwright/test';
import { defaultAgents } from '../../packages/shared/src/agents';
test('renders all agents and highlights only the working node', async ({ page }) => {
  await page.route('**/api/state', (route) =>
    route.fulfill({
      json: {
        projects: [{ id: 'p', name: 'Test', path: '/tmp/test', archived: false }],
        agents: defaultAgents,
        runs: [
          {
            id: 'r',
            projectId: 'p',
            prompt: 'ทำปุ่มค้นหา',
            status: 'working',
            createdAt: new Date().toISOString(),
            permission: 'read-only',
            mode: 'automatic',
            tasks: [
              {
                id: 'm',
                agentId: 'master',
                status: 'completed',
                title: 'Plan',
                dependencies: [],
                output: '{}',
              },
              {
                id: 't',
                agentId: 'frontend',
                status: 'working',
                title: 'Search button',
                dependencies: ['m'],
                output: '',
              },
            ],
          },
        ],
        settings: {},
      },
    }),
  );
  await page.goto('/');
  // A project is selected through the existing chooser API.
  await page.route('**/api/projects/open', (route) =>
    route.fulfill({
      json: { cancelled: false, project: { id: 'p', name: 'Test', path: '/tmp/test' } },
    }),
  );
  await page.getByRole('button', { name: 'Select project', exact: true }).click();
  await expect(page.locator('.network-agent')).toHaveCount(defaultAgents.length);
  await expect(page.locator('.network-working')).toHaveCount(1);
  await expect(page.locator('.network-working')).toContainText('Frontend');
  const node = page.locator('.network-working');
  await expect(node).toBeVisible();
  const bounds = await node.boundingBox();
  expect(bounds!.width).toBeGreaterThan(20);
  await expect(page.locator('.network-link-active')).toHaveCount(1);
  await expect(page.locator('.master-dispatch')).toHaveCount(1);
  await expect(page.locator('.network-master svg')).toBeVisible();
  await page.screenshot({ path: '/tmp/tjr-network-verified.png' });
});
