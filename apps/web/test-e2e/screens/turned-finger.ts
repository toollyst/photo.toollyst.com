import { newCanvas, start } from '../engine/agent';
import { expect, settle, test } from '../fixtures';
import { steps } from './add-sheet';
import { seenAt } from './turned';

/** Two fingers turned against each other on the photo turn the view; a pinch leaves it as it is. */
export function turnedByFingers(where: string, path: string) {
  test(`two fingers turn the view, and a pinch doesn’t, ${where}`, async ({
    page,
  }) => {
    await start(page, path);
    await newCanvas(page, 1200, 800);
    await settle(page);
    const client = await page.context().newCDPSession(page);
    const [middle] = await seenAt(page, [[0.5, 0.5]]);
    const fingers = (type: string, far: number, degrees: number) => {
      const [x, y] = [
        Math.cos((degrees * Math.PI) / 180) * far,
        Math.sin((degrees * Math.PI) / 180) * far,
      ];
      return client.send('Input.dispatchTouchEvent', {
        type: type as 'touchMove',
        touchPoints: [
          { x: middle.x - x, y: middle.y - y, id: 0 },
          { x: middle.x + x, y: middle.y + y, id: 1 },
        ],
      });
    };
    const lift = () =>
      client.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    const bar = page.locator('[data-turn-bar]');
    await fingers('touchStart', 60, 0);
    for (const at of [3, 6, 9]) await fingers('touchMove', 60 + at * 4, at);
    await lift();
    await expect(bar).toHaveCount(0);

    await fingers('touchStart', 80, 0);
    for (const at of [10, 20, 30, 42]) await fingers('touchMove', 80, at);
    await lift();
    await expect(bar.getByRole('textbox')).toHaveValue('30');
    expect(await steps(page)).toEqual([]);
    const upright = bar.getByRole('button').last();
    const box = await upright.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    await upright.tap();
    await expect(bar).toHaveCount(0);
  });
}
