import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { areaStage, photoBox } from '../selection/area-draw';
import { hand, pick } from '../selection/area-finger';
import {
  openOptions,
  openThings,
  paintedOn,
  paintedThere,
} from '../selection/find';
import { edgeThere, maskOf, selectedNow } from '../selection/selection';
import { THINGS } from '../things';

/*
 * The brushes that select under a finger, for the tablet's and the phone's
 * tests (docs/build/items/S-25.md): a stroke that adds, one that takes away
 * by its button, the brush seen beside the finger, and its options.
 */

export function brushedByFinger() {
  const open = async (page: Parameters<typeof openThings>[0]) => {
    await openThings(page);
    // Said over the foot of the page, where the tools are.
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await settle(page);
  };
  const near = (box: readonly number[], by = 3) =>
    box.map((value) => ({
      asymmetricMatch: (other: number) => Math.abs(other - value) <= by,
    }));

  test('a finger rubs a thing in and, by the button, another out; the photo stays where it is', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page);
    const finger = await hand(page);
    const { drag, on, lift, spot } = finger;
    const place = await photoBox(page);
    await pick(page, finger, 'Quick selection');
    expect(await photoBox(page)).toEqual(place);
    await expect
      .poll(() =>
        areaStage(page).evaluate(
          (stage) => (stage as HTMLElement).style.cursor,
        ),
      )
      .not.toBe('progress');
    await drag(
      [
        [420, 270],
        [460, 290],
      ],
      { up: false },
    );
    // Seen while it is painted, the brush beside the finger.
    await paintedThere(page);
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(460, 290)]);
    await edgeThere(page);
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
    expect((await maskOf(page))?.box).toEqual(near(THINGS.ball.part, 2));
    await drag([
      [470, 90],
      [510, 110],
    ]);
    await edgeThere(page);
    expect((await maskOf(page))?.box).toEqual(near([380, 60, 160, 280], 2));
    await on(ui(page).editor.locator('[data-rub="take"]').first());
    await drag([
      [470, 90],
      [510, 110],
    ]);
    await edgeThere(page);
    expect((await maskOf(page))?.box).toEqual(near(THINGS.ball.part, 2));
    expect(await photoBox(page)).toEqual(place);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    await expectFingerSized({
      rub: ui(page).editor.locator('[data-rub]'),
    });
  });

  test('the object tool paints over a thing, and the options are in reach', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await open(page);
    const finger = await hand(page);
    const { drag, on } = finger;
    const { column } = ui(page);
    await pick(page, finger, 'Object');
    await openOptions(page);
    await on(column.getByRole('button', { name: 'Paint', exact: true }));
    await expect(
      column.getByRole('button', { name: 'Paint', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await settle(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await expectFingerSized({
      drag: column.locator('[data-slot="toggle-group-item"]'),
      rub: column.locator('[data-rub]'),
    });
    // The sheet lies under the photo: a finger paints all the same.
    await drag([
      [130, 190],
      [170, 220],
    ]);
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toMatch(/^object/);
    await edgeThere(page);
    expect((await maskOf(page))?.box).toEqual(near(THINGS.shirt.part));
  });
}
