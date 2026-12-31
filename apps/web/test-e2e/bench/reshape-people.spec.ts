import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { at100 } from '../masks/refined';
import { startWithPeople } from '../retouch/people';
import { idle, measured, open24 } from './bending';

/*
 * How closely a face and a body go with the hand that reshapes them, on
 * 24 MP, what is behind them staying (docs/build/items/S-32.md). The models
 * are stand-ins: how long they look isn't told here. Run by hand, alone on
 * the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/reshape-people --project=bench
 */

test.beforeEach(() => test.setTimeout(400_000));

const middleOf = async (page: Page, id: string): Promise<[number, number]> => {
  const box = await page.locator(`[data-handle="${id}"]`).boundingBox();
  if (!box) throw new Error(`no ${id}`);
  return [box.x + box.width / 2, box.y + box.height / 2];
};

for (const zoomed of [false, true]) {
  test(`a face, 24 MP, ${zoomed ? '100 %' : 'as it fits'}`, async ({
    page,
  }) => {
    await startWithPeople(page);
    await open24(page, true);
    if (zoomed) await at100(page);
    await page.keyboard.press('ControlOrMeta+Shift+x');
    await ui(page).column.locator('[data-group-tool="faces"]').click();
    await expect(page.locator('[data-handle]').first()).toBeAttached({
      timeout: 120_000,
    });
    await idle(page);
    // A hand takes as long to get there.
    await page.waitForTimeout(1500);
    // At 100 % the middle of the photo is seen: what of the face is there.
    const id = zoomed ? 'mouth-right' : 'cheek-right';
    const sway = zoomed ? 60 : 12;
    await measured(
      page,
      `S-32 a face by its ${id}, ${zoomed ? '100%' : 'fit'}`,
      await middleOf(page, id),
      (i) => [-sway * (1 - Math.cos(i / 12)), sway * 0.3 * Math.sin(i / 9)],
    );
  });
}

test('a body, 24 MP', async ({ page }) => {
  await startWithPeople(page);
  await open24(page, true);
  await page.keyboard.press('ControlOrMeta+Shift+x');
  await ui(page).column.locator('[data-group-tool="bodies"]').click();
  await expect(page.locator('[data-handle]').first()).toBeAttached({
    timeout: 120_000,
  });
  await idle(page);
  await page.waitForTimeout(1500);
  for (const [id, by] of [
    ['waist-right', (i: number) => [-5 * (1 - Math.cos(i / 12)), 0]],
    ['legs', (i: number) => [0, 9 * (1 - Math.cos(i / 12))]],
  ] as const) {
    await measured(
      page,
      `S-32 a body by its ${id}, fit`,
      await middleOf(page, id),
      by as (i: number) => [number, number],
    );
  }
});

test('the layers by themselves, 24 MP: how long each is drawn', async ({
  page,
}) => {
  await startWithPeople(page);
  await open24(page, true);
  for (const [tool, set, again] of [
    ['reshape_face', { width: -30, jawline: -30, eyeSize: 20 }, { chin: 10 }],
    ['reshape_body', { waist: -30, hips: -20 }, { thighs: -20 }],
  ] as const) {
    await call(page, tool, { photoId: null, set });
    await idle(page);
    // A second time: the model has looked, the person is told apart.
    const from = Date.now();
    await call(page, tool, { photoId: null, set: again });
    await idle(page);
    console.log(`S-32 ${tool} changed, in full: ${Date.now() - from} ms`);
  }
});
