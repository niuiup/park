import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function exportProject(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download JSON', exact: true }).click();
  return JSON.parse(await readFile((await (await pending).path())!, 'utf8'));
}

test('places a landscape item from the keyboard', async ({ page }) => {
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Site', exact: true }).click();
  const map = page.getByTestId('site-plan-map');
  const placementSurface = map.locator('rect[role="button"]');
  await placementSurface.focus();
  await page.keyboard.press('Enter');
  await expect(map.locator('g[role="button"]')).toHaveCount(1);
});

test('places and saves a landscape item and keeps plot dimensions when a resize would cut it off', async ({ page }) => {
  await page.goto('/editor');
  await page.getByRole('button', { name: 'Site', exact: true }).click();
  const map = page.getByTestId('site-plan-map');
  const bounds = await map.boundingBox();
  expect(bounds).not.toBeNull();
  await map.click({ position: { x: bounds!.width / 2, y: bounds!.height / 2 } });
  await expect(map.locator('g[role="button"]')).toHaveCount(1);
  await map.locator('g[role="button"]').click();
  await page.getByRole('button', { name: 'Rotate 15°', exact: true }).click();

  const width = page.getByTestId('site-width');
  await width.fill('300');
  await width.press('Tab');
  await expect(page.getByRole('alert')).toContainText('cross the plot boundary');

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = await exportProject(page);
  expect(saved.sitePlan).toMatchObject({
    width: 2_000,
    depth: 1_500,
    items: [{ kind: 'tree', position: { x: 0, y: 0 }, rotation: 15 }],
  });
  await page.reload();
  await page.getByRole('button', { name: 'Site', exact: true }).click();
  await expect(page.getByTestId('site-plan-map').locator('g[role="button"]')).toHaveCount(1);
  expect((await exportProject(page)).sitePlan).toEqual(saved.sitePlan);
});
