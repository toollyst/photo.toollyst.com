import { addLayer, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { rested } from '../masks/mask';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { own, SIZE } from './pen-finger';

/* Shapes drawn with a finger, for the tablet's and the phone's tests (docs/build/items/N-15.md). */

export function shapesByFinger() {
  for (const [path, theme, brush, shapes, star] of [
    ['/', 'light', 'Brush', 'Shapes', 'Star'],
    ['/ko', 'dark', '브러시', '도형', '별'],
  ] as const) {
    test(`a finger picks a star and draws it, ${path} ${theme}`, async ({
      page,
    }, info) => {
      await page.emulateMedia({ colorScheme: theme });
      await start(page, path);
      await blank(page, ...SIZE, '#101010');
      await expect(ui(page).stage).toBeVisible();
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const finger = await hand(page);
      const { drag, on } = finger;
      const { editor } = ui(page);
      await on(
        editor.getByRole('button', { name: brush, exact: true }).first(),
      );
      if ((page.viewportSize()?.width ?? 0) < 640) {
        await on(editor.getByRole('button', { name: /^(Tool|도구): / }));
        await on(page.getByRole('menuitem', { name: shapes, exact: true }));
      } else {
        await on(own(page).getByRole('button', { name: shapes, exact: true }));
      }
      await settle(page);
      await on(editor.locator('[data-shape="star"]'));
      await expect(editor.getByRole('button', { name: star })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await drag([
        [200, 120],
        [400, 300],
      ]);
      await rested(page);
      const [{ kind, values }] = await retouched(page);
      expect([kind, values.shape]).toEqual(['shape', 'star']);
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);
      await expectFingerSized({ kinds: editor.locator('[data-shape]') });
      await page.screenshot({
        path: `test-results/shapes-${info.project.name}-${theme}.png`,
      });
    });
  }
  test('a finger rounds a rectangle by the points in its corners', async ({
    page,
  }) => {
    await start(page);
    await blank(page, ...SIZE, '#101010');
    await expect(ui(page).stage).toBeVisible();
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    });
    await rested(page);
    const corners = page.locator('[data-corner]');
    await expect(corners).toHaveCount(4);
    // Each has a finger's room to itself, and leaves the box's own corners theirs.
    const taken = await corners.evaluateAll((all) => {
      const box = document
        .querySelector('[aria-roledescription="movable box"]')
        ?.getBoundingClientRect();
      const at = (x: number, y: number) =>
        document
          .elementFromPoint(x, y)
          ?.closest('[data-grip]')
          ?.querySelector('[data-corner]') ?? null;
      return {
        own: all.every((each) => {
          const { x, y, width, height } = each.getBoundingClientRect();
          const [cx, cy] = [x + width / 2, y + height / 2];
          return [
            [0, 0],
            [-20, 0],
            [20, 0],
            [0, -20],
            [0, 20],
          ].every(([dx, dy]) => at(cx + dx, cy + dy) === each);
        }),
        boxes: box
          ? [
              at(box.left, box.top),
              at(box.right, box.top),
              at(box.left, box.bottom),
              at(box.right, box.bottom),
            ].filter(Boolean).length
          : -1,
      };
    });
    expect(taken).toEqual({ own: true, boxes: 0 });
    const { touch, lift } = await hand(page);
    const box = await corners.first().boundingBox();
    if (!box) throw new Error('no corner');
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touch('touchStart', [from]);
    for (const by of [10, 20, 30]) {
      await touch('touchMove', [{ x: from.x + by, y: from.y + by }]);
    }
    await lift([{ x: from.x + 30, y: from.y + 30 }]);
    await rested(page);
    const [{ values }] = await retouched(page);
    expect(values.corners ?? 'same').toBe('same');
    expect(Number(values.radius)).toBeGreaterThan(5);
  });
}
