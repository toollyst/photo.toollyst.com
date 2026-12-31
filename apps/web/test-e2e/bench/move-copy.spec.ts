import { stubEraseModel, test, ui } from '../fixtures';
import { at100 } from '../masks/refined';
import { drawn, setLine } from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import { doWork } from '../selection/area-work';
import { edgeThere, selectArea } from '../selection/selection';
import { moves } from './moves';
import { openWall } from './wall';

/*
 * How closely what is moved follows the hand on a photo of 24 MP
 * (docs/build/items/S-29.md): the window's own work for each move of it,
 * lifted off the photo and taken up again, its light its own and that of
 * where it goes. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/move-copy --project=bench
 */

test.beforeEach(() => test.setTimeout(600_000));

const SIZE: XY = [6000, 4000];
const MIDDLE: XY = [2600, 1900];

for (const wide of [720, 1500]) {
  for (const zoomed of [false, true]) {
    test(`${wide} px of 24 MP${zoomed ? ', at 100 %' : ''}`, async ({
      page,
    }) => {
      await stubEraseModel(page);
      await openWall(page, SIZE);
      await selectArea(page, {
        kind: 'ellipse',
        xy: [
          (MIDDLE[0] - wide / 2) / SIZE[0],
          (MIDDLE[1] - wide / 2) / SIZE[1],
          wide / SIZE[0],
          wide / SIZE[1],
        ],
      });
      await edgeThere(page);
      await doWork(page, 'move');
      if (zoomed) await at100(page);
      const box = page.locator('[data-lift]').getByRole('button');
      await box.waitFor();
      const from = async (): Promise<XY> => {
        const at = await box.boundingBox();
        if (!at) throw new Error('no box');
        const stage = await ui(page).stage.boundingBox();
        // Near its middle, where that is on the screen.
        const x = Math.min(at.x + at.width / 2, (stage?.width ?? 960) - 80);
        return [x, Math.max(120, Math.min(640, at.y + at.height / 2))];
      };
      const way = (i: number): XY => [
        150 * Math.sin(i / 9),
        60 * Math.sin(i / 5),
      ];
      const told: string[] = [];
      for (const [match, fringe] of [
        [0, 0],
        [0, 100],
        [100, 0],
        [100, 100],
      ]) {
        await setLine(page, 'Match light', match);
        await setLine(page, 'Color fringe', fringe);
        const { half, most, worst } = await moves(page, await from(), way);
        await page.keyboard.press('Escape');
        await page.mouse.up();
        told.push(
          `off the photo, light ${match}, fringe ${fringe}: ${half.toFixed(1)} / ${most.toFixed(1)}, the worst ${worst.toFixed(1)}`,
        );
      }
      const at = await from();
      await page.mouse.move(...at);
      await page.mouse.down();
      await page.mouse.move(at[0] + 40, at[1] - 60, { steps: 3 });
      await page.mouse.up();
      await page.waitForTimeout(1500);
      await drawn(page);
      await page.waitForTimeout(4000);
      const { half, most } = await moves(page, await from(), way);
      await page.mouse.up();
      told.push(`taken up again: ${half.toFixed(1)} / ${most.toFixed(1)}`);
      console.log(
        `\n  ${wide} px${zoomed ? ' at 100 %' : ''}, ms of the window a move, half and 95 %:\n    ${told.join('\n    ')}`,
      );
    });
  }
}
