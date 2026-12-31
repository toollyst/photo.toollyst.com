import type { Page } from '@playwright/test';
import { addLayer, call, exported } from '../engine/agent';
import { callTool, closingAsks, expect, settle, test, ui } from '../fixtures';
import {
  areaStage,
  blank,
  onScreen,
  take,
  undoOn,
  type XY,
} from '../selection/area-draw';
import {
  expectTitle,
  finder,
  hover,
  notePainted,
  openThings,
  paintedAsPicked,
  paintedOn,
  paintedThere,
  picks,
  press,
  readThere,
  THINGS_SIZE,
  takeFinder,
} from '../selection/find';
import {
  edgeThere,
  maskOf,
  selectArea,
  selectedNow,
} from '../selection/selection';
import { THINGS } from '../things';

/*
 * What is found by a hand, seen and changed (docs/build/items/S-21.md):
 * people, colors and depths; the values of what was picked last; the paint
 * before a press, which is what it picks; and the same as an agent has.
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const undo = (page: Page) => page.keyboard.press(`${MOD}+z`);
const column = (page: Page) => ui(page).column;
const person = (page: Page, who: number | 'all') =>
  column(page).locator(`[data-person="${who}"]`);
const part = (page: Page, name: string) =>
  column(page).locator(`[data-part="${name}"]`);

const at = ([x, y]: readonly [number, number]) => [
  (x + 0.5) / THINGS_SIZE[0],
  (y + 0.5) / THINGS_SIZE[1],
];

/** The digest of what an agent selects the same way, in place of what is selected. */
async function byAgent(page: Page, args: Record<string, unknown>) {
  await selectArea(page, args);
  return (await maskOf(page))?.digest;
}

test('people: by the list or on the photo, one or everyone, whole or in parts, as an agent has them', async ({
  page,
}) => {
  await openThings(page);
  await takeFinder(page, 'select-people');
  await expect(person(page, 1)).toBeVisible();
  // The people an agent is told of are the list's, by the same numbers.
  const scene = (await call(page, 'get_scene', {
    photoId: null,
    people: true,
  })) as { people: { person: number; box: Record<string, number> }[] };
  expect(scene.people.map(({ person }) => person)).toEqual([1, 2]);
  await expect(column(page).locator('[data-person]')).toHaveCount(3);
  const [width, height] = THINGS_SIZE;
  const expectPerson = (number: number, picked: number[] | null = null) => {
    const { box } = scene.people[number - 1];
    const sides = [
      box.x * width,
      box.y * height,
      box.width * width,
      box.height * height,
    ];
    for (const [i, side] of sides.entries()) {
      expect(
        Math.abs((picked?.[i] ?? 0) - side),
        `person ${number}: ${picked}, ${sides}`,
      ).toBeLessThanOrEqual(2);
    }
  };

  await person(page, 2).click();
  await expectTitle(page, 'Person');
  await edgeThere(page);
  const second = await maskOf(page);
  expectPerson(2, second?.box);
  const agents = { kind: 'people', people: { person: 2, parts: null } };
  expect(await byAgent(page, agents)).toBe(second?.digest);

  // On the photo, the first; then only the hair, then hair and lips.
  await press(page, [180, 330]);
  await expect(person(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await edgeThere(page);
  const first = await maskOf(page);
  expectPerson(1, first?.box);
  const digests = [first?.digest];
  for (const [name, parts] of [
    ['hair', ['hair']],
    ['lips', ['hair', 'lips']],
  ] as const) {
    await part(page, name).click();
    await edgeThere(page);
    const now = (await maskOf(page))?.digest;
    expect(digests).not.toContain(now);
    digests.push(now);
    // The same: no edit of it, so there is nothing to undo.
    expect(
      await byAgent(page, { kind: 'people', people: { person: 1, parts } }),
    ).toBe(now);
  }
  await expect(person(page, 1)).toHaveAttribute('aria-pressed', 'true');

  await person(page, 'all').click();
  await expect(person(page, 'all')).toHaveAttribute('aria-pressed', 'true');
  await edgeThere(page);
  const all = await maskOf(page);
  expect(all?.box?.[2]).toBeGreaterThan((second?.box?.[2] ?? 0) + 100);
});

test('nobody in the photo is said, in the list and by a press, and nothing is selected', async ({
  page,
}) => {
  await openThings(page, { faces: [] });
  await takeFinder(page, 'select-people');
  await readThere(page);
  await expect(column(page).getByRole('status')).toContainText(
    'No person was found.',
  );
  await expect(column(page).locator('[data-person]')).toHaveCount(0);
  await press(page, [180, 330]);
  await expect(page.getByText('No person was found there')).toBeVisible();
  expect(await selectedNow(page)).toBeUndefined();
  await expect(undoOn(page)).toBeDisabled();
});

test('a color: joined or everywhere, and the ready ones by a press', async ({
  page,
}) => {
  await openThings(page);
  await takeFinder(page, 'select-color');
  await readThere(page);
  // The person's red round the shirt, and the box of the same red elsewhere.
  await press(page, [80, 100]);
  await expectTitle(page, 'Color');
  const probe: [number, number][] = [[80, 100], THINGS.box.at, THINGS.shirt.at];
  await edgeThere(page);
  const joined = await maskOf(page, probe);
  expect(joined?.values).toEqual([255, 0, 0]);
  await column(page)
    .getByRole('switch', { name: 'Only what is joined' })
    .click();
  await edgeThere(page);
  const everywhere = await maskOf(page, probe);
  expect(everywhere?.values).toEqual([255, 255, 0]);
  expect(
    await byAgent(page, {
      kind: 'color',
      xy: at([80, 100]),
      tolerance: 32,
      contiguous: false,
    }),
  ).toBe(everywhere?.digest);

  await picks(page, () =>
    column(page).getByRole('button', { name: 'Blues' }).click(),
  );
  const blues = await maskOf(page, [THINGS.ball.at, THINGS.box.at]);
  expect(blues?.values).toEqual([255, 0]);
  // A family has no reach of its own; the highlights do.
  const reach = column(page).getByRole('group', {
    name: 'Reach of a ready color',
  });
  await expect(reach.locator('xpath=ancestor::*[@inert]')).toHaveCount(1);
  await picks(page, () =>
    column(page).getByRole('button', { name: 'Highlights' }).click(),
  );
  await expect(reach.locator('xpath=ancestor::*[@inert]')).toHaveCount(0);
  const highlights = await maskOf(page, [THINGS.nowhere, THINGS.ball.at]);
  expect(highlights?.values).toEqual([255, 0]);

  // One that isn't in the photo is said, and nothing changes.
  await column(page).getByRole('button', { name: 'Cyans' }).click();
  await expect(page.getByText('No such color is in the photo')).toBeVisible();
  expect((await maskOf(page))?.digest).toBe(highlights?.digest);
});

test('a depth: its handles select it, by a drag or the keys, a press on the photo puts it round what is there', async ({
  page,
}) => {
  const { runs } = await openThings(page);
  await takeFinder(page, 'depth-range');
  await readThere(page);
  const near = column(page).getByRole('slider', { name: 'Nearest' });
  const far = column(page).getByRole('slider', { name: 'Farthest' });
  await expect(far).toHaveAttribute('aria-valuenow', '20');
  // By a key: what it is then is selected.
  await far.focus();
  await page.keyboard.press('ArrowRight');
  await expectTitle(page, 'Depth');
  await edgeThere(page);
  const first = await maskOf(page);
  expect(
    await byAgent(page, { kind: 'depth', xy: [0, 21], tolerance: 10 }),
  ).toBe(first?.digest);
  // It goes on: more keys are one undo, and no other selection.
  await far.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await edgeThere(page);
  await expect(far).toHaveAttribute('aria-valuenow', '41');
  expect((await maskOf(page))?.all).toBeGreaterThan(first?.all ?? 0);
  await undo(page);
  expect((await maskOf(page))?.digest).toBe(first?.digest);

  // Dragged, it is painted as it goes, and set when let go of.
  const grip = await far.boundingBox();
  if (!grip) throw new Error('no handle');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 60, grip.y + 5, { steps: 6 });
  await paintedThere(page);
  const shown = Number(await far.getAttribute('aria-valuenow'));
  expect(shown).toBeGreaterThan(30);
  const { data } = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'ask',
  );
  expect((data.area as { shapes: string }).shapes).toContain('0–21');
  await notePainted(page);
  await page.mouse.up();
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  await edgeThere(page);
  expect(await paintedAsPicked(page)).toBeGreaterThan(0.95);
  // As an agent reads it.
  expect((await selectedNow(page))?.shapes).toContain(`0–${shown}`);

  // Pressed near the top of the photo, the far end: as wide as it is.
  await picks(page, () => press(page, [300, 40]));
  const [low, high] = [
    Number(await near.getAttribute('aria-valuenow')),
    Number(await far.getAttribute('aria-valuenow')),
  ];
  expect(high - low).toBe(shown);
  const here = await maskOf(page, [[300, 40]]);
  expect(here?.values).toEqual([255]);
  expect(runs.depth).toBe(1);
});

test('a value changed is of what was picked last alone, and what the next press and its paint go by', async ({
  page,
}) => {
  await openThings(page);
  // Two reds a little apart: 32 tells them apart, 60 does not.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#f03c3c',
    strokeWidth: 0,
    placement: { x: 0.5, y: 0.7, width: 0.1, height: 0.2, rotation: 0 },
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c81e1e',
    strokeWidth: 0,
    placement: { x: 0.6, y: 0.7, width: 0.1, height: 0.2, rotation: 0 },
  });
  await take(page, 'm');
  await finder(page, 'sky').click();
  await expectTitle(page, 'Sky');
  await selectArea(page, { kind: 'sky' });
  await call(page, 'selection', {
    photoId: null,
    action: 'feather',
    ids: null,
    amount: 1,
    color: null,
    refine: null,
  });
  await takeFinder(page, 'select-color');
  await readThere(page);
  await page.locator('[data-change="add"]').click();
  const [left, right]: XY[] = [
    [330, 320],
    [390, 320],
  ];
  await picks(page, () => press(page, left));
  const shapes = async () => (await selectedNow(page))?.shapes ?? '';
  expect(await shapes()).toContain('tolerance 32');
  expect((await maskOf(page, [right]))?.values).toEqual([0]);
  const tolerance = column(page).getByRole('spinbutton', {
    name: 'Tolerance',
    exact: true,
  });
  await tolerance.fill('60');
  await tolerance.press('Enter');
  await expect.poll(shapes).toContain('tolerance 60');
  await edgeThere(page);
  // It alone changed: the sky is there, and as soft.
  const now = await selectedNow(page);
  expect(now?.shapes).toMatch(/^earlier selection, color/);
  expect((await maskOf(page, [right, [20, 20]]))?.values).toEqual([255, 255]);
  await undo(page);
  expect(await shapes()).toContain('tolerance 32');
  await page.keyboard.press(`Shift+${MOD}+z`);

  // The next one goes by it, and so does its paint.
  await page.locator('[data-change="replace"]').click();
  await page.keyboard.press(`${MOD}+d`);
  await hover(page, right);
  await paintedThere(page);
  await notePainted(page);
  await press(page, right);
  await edgeThere(page);
  expect(await shapes()).toContain('tolerance 60');
  expect((await maskOf(page, [left, right]))?.values).toEqual([255, 255]);
  expect(await paintedAsPicked(page)).toBeGreaterThan(0.95);
});

test('an agent’s depth is changed by hand, and the agent reads what it is then', async ({
  page,
}) => {
  await openThings(page);
  await selectArea(page, { kind: 'depth', xy: [10, 40], tolerance: 5 });
  await takeFinder(page, 'depth-range');
  const near = column(page).getByRole('slider', { name: 'Nearest' });
  await expect(near).toHaveAttribute('aria-valuenow', '10');
  await near.focus();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await selectedNow(page))?.shapes)
    .toContain('11–40');
});

test('what is painted is what is picked: a thing, a person, their hair, a color; then the paint is gone', async ({
  page,
}) => {
  await openThings(page);
  const places: [
    'select-object' | 'select-people' | 'select-color',
    XY,
    boolean,
  ][] = [
    ['select-object', THINGS.ball.at, false],
    ['select-object', THINGS.shirt.at, false],
    ['select-people', [180, 330], false],
    ['select-people', [180, 100], true],
    ['select-color', THINGS.shirt.at, false],
    ['select-color', THINGS.nowhere, false],
  ];
  for (const [tool, place, hair] of places) {
    await takeFinder(page, tool);
    await readThere(page);
    if (hair) await part(page, 'hair').click();
    await hover(page, [20, 380]);
    await hover(page, place);
    await paintedThere(page);
    expect(await notePainted(page), `${tool} ${place}`).toBeGreaterThan(100);
    await press(page, place);
    await edgeThere(page);
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
    expect(await paintedAsPicked(page), `${tool} ${place}`).toBeGreaterThan(
      0.95,
    );
    await page.keyboard.press(`${MOD}+d`);
  }
});

test('pressed before the paint has come: only the line is there, however late the answer', async ({
  page,
}) => {
  // The paint's own look at the thing is still out as it is pressed.
  const { runs, ended } = await openThings(page, { hold: { decoder: 300 } });
  await takeFinder(page, 'select-object');
  await readThere(page);
  await press(page, THINGS.ball.at);
  await edgeThere(page);
  await expect.poll(() => ended.decoder).toBe(runs.decoder);
  // Two frames of what came last, and a while.
  await settle(page);
  await page.waitForTimeout(300);
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  // Gone on to another, it is painted.
  await hover(page, THINGS.shirt.at);
  await paintedThere(page);
});

/** Counts the files the page writes on the device, but for the list of works, written anew once all is quiet; call before it opens. */
async function countWrites(page: Page) {
  await page.addInitScript(() => {
    const host = window as unknown as { __writes: number };
    host.__writes = 0;
    const write = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = function (options) {
      if (this.name !== 'works.json') host.__writes++;
      return write.call(this, options);
    };
  });
  return () =>
    page.evaluate(() => (window as unknown as { __writes: number }).__writes);
}

test('from one thing to the next there is no frame without paint, and it touches nothing of the photo', async ({
  page,
}) => {
  const writes = await countWrites(page);
  await openThings(page);
  // As an agent looks at it.
  const looked = async () =>
    (
      await callTool(
        page,
        'render_photo',
        { photoId: null, longestSide: null, region: null, channel: null },
        'ask',
      )
    ).content;
  const before = {
    photo: await call(page, 'get_photo', { photoId: null, detail: 'layers' }),
    file: (await exported(page)).base64,
    looked: await looked(),
  };
  await takeFinder(page, 'select-object');
  await readThere(page);
  await hover(page, THINGS.ball.at);
  await paintedThere(page);
  // Its work is kept as it opened, and nothing waits to be written.
  await expect.poll(() => closingAsks(page)).toBe(false);
  const written = await writes();
  await page.evaluate(() => {
    const host = window as unknown as { __bare: number; __frames: number };
    Object.assign(host, { __bare: 0, __frames: 0 });
    const look = () => {
      const box = document.querySelector(
        '[data-stage] [data-painted]:not([inert] *)',
      );
      const shown = [...(box?.querySelectorAll('canvas') ?? [])].some(
        (canvas) => canvas.style.opacity === '1' && canvas.width > 0,
      );
      host.__frames++;
      if (!shown) host.__bare++;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const places = [THINGS.shirt.at, THINGS.box.at, THINGS.ball.at];
  for (let i = 0; i < 99; i++) {
    const [x, y] = places[i % 3];
    await hover(page, [x + (i % 7), y + (i % 5)]);
    await page.waitForTimeout(i % 9 ? 10 : 120);
  }
  const { bare, frames } = await page.evaluate(() => {
    const host = window as unknown as { __bare: number; __frames: number };
    return { bare: host.__bare, frames: host.__frames };
  });
  expect(frames).toBeGreaterThan(50);
  expect(bare).toBe(0);
  expect(await closingAsks(page)).toBe(false);
  expect(await writes()).toBe(written);
  expect(
    await call(page, 'get_photo', { photoId: null, detail: 'layers' }),
  ).toEqual(before.photo);
  await expect(
    ui(page).dock.getByRole('button', { name: /^Undo/ }),
  ).toBeDisabled();
  // Painted now, and in no file.
  await paintedThere(page);
  expect((await exported(page)).base64).toBe(before.file);
  expect(await looked()).toEqual(before.looked);

  // Off the photo and with the switch off, there is none.
  const [left, top] = await onScreen(page, THINGS_SIZE, [-30, 200]);
  await page.mouse.move(left, top);
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  await hover(page, THINGS.ball.at);
  await paintedThere(page);
  const paints = column(page).getByRole('switch', {
    name: 'Paint before you press',
  });
  await paints.click();
  await hover(page, THINGS.shirt.at);
  await page.waitForTimeout(400);
  await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  // It still picks, and that is written.
  await press(page, THINGS.ball.at);
  await expectTitle(page, 'Object');
  await expect.poll(writes).toBeGreaterThan(written);

  // Nor on another photo gone on to from under it, wherever the pointer is.
  await paints.click();
  await hover(page, THINGS.shirt.at);
  await paintedThere(page);
  await blank(page, ...THINGS_SIZE);
  await settle(page);
  for (const place of [THINGS.shirt.at, THINGS.ball.at]) {
    await hover(page, place);
    await page.waitForTimeout(400);
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');
  }
});

for (const [name, background, ink] of [
  ['white', '#ffffff', '#fdfdfd'],
  ['black', '#000000', '#020202'],
] as const) {
  test(`the paint shows on a ${name} photo`, async ({ page }) => {
    await openThings(page);
    await call(page, 'new_canvas', {
      ...{ width: 600, height: 400, background, name, pages: null, gap: null },
    });
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: ink,
      strokeWidth: 0,
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    });
    await settle(page);
    await take(page, 'm');
    await takeFinder(page, 'select-color');
    await readThere(page);
    const tolerance = column(page).getByRole('spinbutton', {
      name: 'Tolerance',
      exact: true,
    });
    await tolerance.fill('0');
    await tolerance.press('Enter');
    const read = async () => {
      const box = await ui(page).stage.boundingBox();
      if (!box) throw new Error('no photo');
      const shot = await page.screenshot({ clip: box });
      return page.evaluate(async (png) => {
        const picture = await createImageBitmap(
          await (await fetch(`data:image/png;base64,${png}`)).blob(),
        );
        const canvas = new OffscreenCanvas(picture.width, picture.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(picture, 0, 0);
        const pixel = (x: number, y: number) => [
          ...context
            .getImageData(
              Math.round(x * picture.width),
              Math.round(y * picture.height),
              1,
              1,
            )
            .data.slice(0, 3),
        ];
        return { inside: pixel(0.4, 0.4), outside: pixel(0.1, 0.1) };
      }, shot.toString('base64'));
    };
    await hover(page, [300, 200]);
    await paintedThere(page);
    const { inside, outside } = await read();
    const apart = Math.max(...inside.map((v, i) => Math.abs(v - outside[i])));
    expect(apart, `${inside} on ${outside}`).toBeGreaterThan(40);
  });
}

test('a hand there before its models are known of is painted for once they are', async ({
  page,
}) => {
  await openThings(page);
  // The device is slow to say what it keeps.
  await page.evaluate(() => {
    const { storage } = navigator;
    const directory = storage.getDirectory.bind(storage);
    const held = new Promise<void>((resolve) => {
      document.addEventListener('answer', () => resolve(), { once: true });
    });
    storage.getDirectory = async () => {
      await held;
      return directory();
    };
  });
  await page.keyboard.press('Shift+W');
  await areaStage(page).focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  // The cross stays where it is from here on.
  await page.evaluate(() => document.dispatchEvent(new Event('answer')));
  await paintedThere(page);
});

test('by the keys alone: the cross paints and Enter picks; people by Tab; said once', async ({
  page,
}) => {
  await openThings(page);
  await page.keyboard.press('Shift+W');
  await expect(areaStage(page)).toBeVisible();
  await readThere(page);
  await areaStage(page).focus();
  await page.keyboard.press('Enter');
  // From the middle to the ball.
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowRight');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  await paintedThere(page);
  await notePainted(page);
  await page.keyboard.press('Enter');
  await expectTitle(page, 'Object');
  await edgeThere(page);
  expect(await paintedAsPicked(page)).toBeGreaterThan(0.95);
  expect((await maskOf(page, [THINGS.ball.at]))?.values).toEqual([255]);
  await expect(page.locator('[data-selection-said]')).toHaveText(
    /^Selection · Object, \d+ × \d+ pixels$/,
  );

  await page.keyboard.press('Escape');
  await takeFinder(page, 'select-people');
  await person(page, 1).focus();
  await paintedThere(page);
  await page.keyboard.press('Tab');
  await expect(person(page, 2)).toBeFocused();
  await page.keyboard.press('Enter');
  await expectTitle(page, 'Person');
  await expect(person(page, 2)).toHaveAttribute('aria-pressed', 'true');
});

test('a hand adds to and takes from what an agent found, and theirs are the same', async ({
  page,
}) => {
  await openThings(page);
  await selectArea(page, { kind: 'object', xy: at(THINGS.shirt.at) });
  await takeFinder(page, 'select-object');
  await readThere(page);
  await page.keyboard.down('Shift');
  await picks(page, () => press(page, THINGS.ball.at));
  await page.keyboard.up('Shift');
  const both = await maskOf(page, [THINGS.shirt.at, THINGS.ball.at]);
  expect(both?.values).toEqual([255, 255]);
  await page.keyboard.down('Alt');
  await picks(page, () => press(page, THINGS.shirt.at));
  await page.keyboard.up('Alt');
  const ball = await maskOf(page, [THINGS.shirt.at, THINGS.ball.at]);
  expect(ball?.values).toEqual([0, 255]);

  // Each of a hand's, the same as an agent's of the same values, to the byte.
  for (const take of ['part', 'middle', 'whole'] as const) {
    await page.keyboard.press(`${MOD}+d`);
    await picks(page, () => press(page, THINGS.shirt.at));
    if (take !== 'part') {
      await column(page)
        .getByRole('button', { name: take === 'middle' ? 'Middle' : 'Whole' })
        .click();
    }
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toContain(`(${take})`);
    const hand = (await maskOf(page))?.digest;
    expect(
      await byAgent(page, { kind: 'object', xy: at(THINGS.shirt.at), take }),
    ).toBe(hand);
  }
  await finder(page, 'background').click();
  await expectTitle(page, 'Background');
  await edgeThere(page);
  const background = (await maskOf(page))?.digest;
  await selectArea(page, { kind: 'subject' });
  await call(page, 'selection', {
    photoId: null,
    action: 'invert',
    ids: null,
    amount: null,
    color: null,
    refine: null,
  });
  expect((await maskOf(page))?.digest).toBe(background);
  await expectTitle(page, 'Background');
});
