import { test, expect } from '@playwright/test';
import { defaultAgents } from '../../packages/shared/src/agents';
// Direct runs (no Master plan) must light the link to the working agent too.
for (const mode of ['automatic', 'manual'] as const)
  test(`renders all agents and lights the link to the working node (${mode})`, async ({ page }) => {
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
              mode,
              tasks: [
                ...(mode === 'automatic'
                  ? [
                      {
                        id: 'm',
                        agentId: 'master',
                        status: 'completed',
                        title: 'Plan',
                        dependencies: [],
                        output: '{}',
                      },
                    ]
                  : []),
                {
                  id: 't',
                  agentId: 'frontend',
                  startedAt: new Date(Date.now() - 65000).toISOString(),
                  status: 'working',
                  title: 'Search button',
                  dependencies: mode === 'automatic' ? ['m'] : [],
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
    await expect(page.locator('.working-timer')).toContainText('01:');
    const initialTime = await page.locator('.working-timer').textContent();
    await expect(page.locator('.working-timer')).not.toHaveText(initialTime!);
    await expect(page.locator('.network-working')).toContainText('Frontend');
    await expect(page.locator('.master-bubble')).toHaveCount(mode === 'automatic' ? 1 : 0);
    if (mode === 'automatic') {
      await expect(page.locator('.master-bubble')).toContainText('Frontend');
      await page.getByRole('button', { name: 'ปิดข้อความนี้ แล้วแสดงข้อความถัดไป' }).click();
      await expect(page.locator('.master-bubble')).toHaveCount(0);
    }
    const node = page.locator('.network-working');
    await expect(node).toBeVisible();
    const bounds = await node.boundingBox();
    expect(bounds!.width).toBeGreaterThan(20);
    await expect(page.locator('.network-link-active')).toHaveCount(1);
    await expect(page.locator('.master-dispatch')).toHaveCount(1);
    // Only the link into the working agent waves; idle links stay still.
    await expect(page.locator('.network-link-active animate')).toHaveCount(7);
    await expect(page.locator('.network-link:not(.network-link-active) animate')).toHaveCount(0);
    await expect(page.locator('.network-master img')).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('.network-master img')
          .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
      )
      .toBe(true);
    await page.screenshot({ path: `/tmp/tjr-network-verified-${mode}.png` });
  });
