import { exported } from '../engine/agent';
import { expect, openWithPicker, test, ui } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { idle, openAgain, openKept } from '../selection/area-work';
import { THINGS_SIZE } from '../selection/find';
import { bentDrawn, takeReshape, takeWay } from './reshape';
import { press, retouched, setLine, stroke } from './retouch';

/*
 * What a hand moved, later (docs/build/items/S-31.md): the work opened
 * again, and its project file, are the same to the byte.
 */

const SIZE = THINGS_SIZE;

test.describe('on a disk', () => {
  test.use({ diskProfile: true });

  test('pushed, pinned and laid on planes, the work opened again and its project file are the same to the byte', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openKept(page);
    const drag = (points: readonly XY[]) =>
      stroke(page, SIZE, points, { steps: 10 });
    await takeReshape(page);
    await setLine(page, 'Brush size', 40);
    await takeWay(page, 'freeze');
    await drag([
      [200, 100],
      [240, 100],
    ]);
    await takeWay(page, 'push');
    await setLine(page, 'Brush size', 120);
    await drag([
      [200, 150],
      [220, 120],
    ]);
    // As large as a coarse field is for, and then as small as a fine one is.
    await setLine(page, 'Brush size', 300);
    await drag([
      [420, 200],
      [450, 230],
    ]);
    await setLine(page, 'Brush size', 3);
    await drag([
      [100, 300],
      [110, 300],
    ]);
    await bentDrawn(page);
    await takeReshape(page, 'pins');
    await press(page, SIZE, [80, 80]);
    await press(page, SIZE, [500, 300]);
    await drag([
      [500, 300],
      [520, 280],
    ]);
    await bentDrawn(page);
    await takeReshape(page, 'planes');
    await drag([
      [60, 60],
      [300, 340],
    ]);
    await ui(page).column.locator('[data-planes-phase="move"]').click();
    await drag([
      [300, 60],
      [320, 50],
    ]);
    await bentDrawn(page);
    const kinds = async () => (await retouched(page)).map(({ kind }) => kind);
    await expect
      .poll(async () => (await kinds()).sort())
      .toEqual(['liquify', 'perspective-warp', 'puppet']);
    const order = await kinds();
    await idle(page);
    const { bytes } = await exported(page);
    const project = await exported(page, { format: 'project' });

    await openAgain(page);
    await idle(page);
    expect(await kinds()).toEqual(order);
    expect(Buffer.compare((await exported(page)).bytes, bytes)).toBe(0);

    await page.goto('/');
    await openWithPicker(page, [
      {
        name: 'moved.toollyst',
        mimeType: 'application/octet-stream',
        buffer: project.bytes,
      },
    ]);
    await expect(ui(page).editor.locator('[data-photo-shown]')).toBeVisible();
    await idle(page);
    expect(await kinds()).toEqual(order);
    expect(Buffer.compare((await exported(page)).bytes, bytes)).toBe(0);
  });
});
