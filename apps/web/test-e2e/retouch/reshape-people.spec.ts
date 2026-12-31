import type { StandInFace } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { someone, startWithPeople } from './people';
import { retouched, setLine } from './retouch';

/*
 * The face tool and the body tool (docs/build/items/S-32.md): whom the
 * models on the device find, picked, dragged by the points on them and set
 * by lines, each in a layer of their own. The models are stand-ins.
 */

const TWO: StandInFace[] = [
  { x: 0.28, y: 0.4, size: 0.22 },
  { x: 0.72, y: 0.4, size: 0.22 },
];

async function openPeople(page: Page, faces?: StandInFace[]) {
  await startWithPeople(page, faces);
  await openWithPicker(page, [someone(faces).file]);
  await settle(page);
}

/** Takes the tool of its group. */
async function take(page: Page, tool: 'faces' | 'bodies') {
  await page.keyboard.press('ControlOrMeta+Shift+x');
  await ui(page).column.locator(`[data-group-tool="${tool}"]`).click();
}

const handle = (page: Page, id: string) =>
  page.locator(`[data-handle="${id}"]`);

const middleOf = async (page: Page, id: string) => {
  const box = await handle(page, id).boundingBox();
  if (!box) throw new Error(`no ${id}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function drag(page: Page, id: string, dx: number, dy: number) {
  const from = await middleOf(page, id);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
  return { x: from.x + dx, y: from.y + dy };
}

/** A model answers first: longer on a machine at much else. */
const FOUND = { timeout: 20_000 };

const faceLayers = async (page: Page) =>
  (await retouched(page)).filter((step) => step.kind === 'face');

test('the one face found is dragged by the points on it: each drag one undo, all in one layer', async ({
  page,
}) => {
  await openPeople(page);
  const before = await undos(page);
  await take(page, 'faces');
  await expect(handle(page, 'chin')).toBeVisible(FOUND);
  // Finding changes nothing.
  expect(await undos(page)).toBe(before);

  const to = await drag(page, 'cheek-right', -4, 0);
  const at = await middleOf(page, 'cheek-right');
  expect(Math.hypot(at.x - to.x, at.y - to.y)).toBeLessThan(3);
  // On the stage while the hand is on it, and on the photo once it lets go.
  expect(await faceLayers(page)).toHaveLength(0);
  await page.mouse.up();
  await settle(page);
  const [first] = await faceLayers(page);
  expect(first.values.width).toBeLessThan(-10);
  expect(first.values.person).toBeTruthy();
  expect(await undos(page)).toBe(before + 1);

  // Two settings by one point: the corner of the mouth out and up.
  const mouth = await drag(page, 'mouth-right', 3, -5);
  const now = await middleOf(page, 'mouth-right');
  expect(Math.hypot(now.x - mouth.x, now.y - mouth.y)).toBeLessThan(3);
  await page.mouse.up();
  await settle(page);
  const layers = await faceLayers(page);
  expect(layers).toHaveLength(1);
  expect(layers[0].values.smile).toBeGreaterThan(10);
  expect(layers[0].values.mouthWidth).toBeGreaterThan(0);
  expect(await undos(page)).toBe(before + 2);

  // Escape while it is dragged leaves it as it was.
  await drag(page, 'chin', 0, 6);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await undos(page)).toBe(before + 2);
  expect((await faceLayers(page))[0].values.chin).toBe(0);
});

test('the points on it are apart on the screen, and stop where their settings end', async ({
  page,
}) => {
  await openPeople(page);
  await take(page, 'faces');
  await expect(handle(page, 'chin')).toBeVisible(FOUND);
  const all = await page.locator('[data-handle]').evaluateAll((each) =>
    each.map((one) => {
      const { x, y, width, height } = one.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }),
  );
  expect(all.length).toBeGreaterThan(5);
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(21.5);
    }
  }
  await drag(page, 'jaw-left', 300, 0);
  await page.mouse.up();
  await settle(page);
  expect((await faceLayers(page))[0].values.jawline).toBe(-100);
});

test('of two faces one is picked, and each has a layer of its own', async ({
  page,
}) => {
  await openPeople(page, TWO);
  await take(page, 'faces');
  const { column } = ui(page);
  await expect(column.locator('[data-pick-person]')).toHaveCount(2, FOUND);
  // None is picked until one is pressed.
  await expect(page.locator('[data-handle]')).toHaveCount(0);
  await page.locator('[data-person="1"]').click();
  await expect(handle(page, 'chin')).toBeVisible();
  const right = await middleOf(page, 'chin');
  await setLine(page, 'Face width', -30);
  await settle(page);

  await column.locator('[data-pick-person="0"]').click();
  await expect
    .poll(async () => (await middleOf(page, 'chin')).x)
    .toBeLessThan(right.x - 50);
  await setLine(page, 'Chin', 20);
  await settle(page);
  const layers = await faceLayers(page);
  expect(layers.map(({ values }) => [values.width, values.chin])).toEqual(
    expect.arrayContaining([
      [-30, 0],
      [0, 20],
    ]),
  );
  expect(layers).toHaveLength(2);

  // Back to the first: what it has is there.
  await column.locator('[data-pick-person="1"]').click();
  await expect(
    column.locator('[data-setting="width"] input').last(),
  ).toHaveValue('-30');
});

test('each eye by itself, the lines of each part, one put back and all taken back', async ({
  page,
}) => {
  await openPeople(page);
  await take(page, 'faces');
  await expect(handle(page, 'chin')).toBeVisible(FOUND);
  const { column } = ui(page);
  await column.locator('[data-face-part="eyes"]').click();
  await setLine(page, 'Eye size', 20);
  await column.locator('[data-eye="right"]').click();
  await setLine(page, 'Eye size', 50);
  await expect
    .poll(async () => (await faceLayers(page))[0]?.values)
    .toMatchObject({ eyesApart: true, eyeSize: 20, rightEyeSize: 50 });
  await column.locator('[data-eye="both"]').click();
  await expect
    .poll(async () => (await faceLayers(page))[0]?.values)
    .toMatchObject({ eyesApart: false, eyeSize: 20 });

  await column.locator('[data-face-part="skin"]').click();
  await setLine(page, 'Smooth skin', 60);
  await expect
    .poll(async () => (await faceLayers(page))[0]?.values.skin)
    .toBe(60);
  await column.getByRole('button', { name: 'Reset Smooth skin' }).click();
  await expect
    .poll(async () => (await faceLayers(page))[0]?.values.skin)
    .toBe(0);
  await column.locator('[data-keep-background]').click();
  await expect
    .poll(async () => (await faceLayers(page))[0]?.values.background)
    .toBe(false);
  await column.locator('[data-reshape-undo]').click();
  await expect.poll(async () => faceLayers(page)).toHaveLength(0);
});

test('by the keyboard alone: a point is reached and moved, a face is picked', async ({
  page,
}) => {
  await openPeople(page, TWO);
  await take(page, 'faces');
  const { column } = ui(page);
  await column.locator('[data-pick-person="0"]').focus();
  await page.keyboard.press('Enter');
  await expect(handle(page, 'chin')).toBeVisible();
  await handle(page, 'chin').focus();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect
    .poll(async () => (await faceLayers(page))[0]?.values.chin)
    .toBe(10);
  // Along the other way it has nothing to do.
  await page.keyboard.press('ArrowRight');
  expect((await faceLayers(page))[0].values.chin).toBe(10);
});

test('a layer of a face goes on where it was, from its own button', async ({
  page,
}) => {
  await openPeople(page, TWO);
  await call(page, 'reshape_face', {
    photoId: null,
    face: 2,
    set: { smile: 20 },
  });
  const [layer] = await faceLayers(page);
  await call(page, 'select', { photoId: null, id: layer.id, same: null });
  const { column } = ui(page);
  await column.locator('[data-reshape-again="faces"]').click();
  await expect(column.locator('[data-pick-person="1"]')).toHaveAttribute(
    'aria-pressed',
    'true',
    FOUND,
  );
  await expect(handle(page, 'mouth-right')).toBeVisible();
  await column.locator('[data-face-part="mouth"]').click();
  await expect(
    column.locator('[data-setting="smile"] input').last(),
  ).toHaveValue('20');
});

test('a body is dragged by its waist, its legs made longer', async ({
  page,
}) => {
  await openPeople(page);
  await take(page, 'bodies');
  await expect(handle(page, 'waist-right')).toBeVisible(FOUND);
  const to = await drag(page, 'waist-right', -3, 0);
  const at = await middleOf(page, 'waist-right');
  expect(Math.hypot(at.x - to.x, at.y - to.y)).toBeLessThan(3);
  await page.mouse.up();
  await settle(page);
  await drag(page, 'legs', 0, 12);
  await page.mouse.up();
  await settle(page);
  const bodies = (await retouched(page)).filter((step) => step.kind === 'body');
  expect(bodies).toHaveLength(1);
  expect(bodies[0].values.waist).toBeLessThan(-5);
  expect(bodies[0].values.legs).toBeGreaterThan(5);
});

test('with no face there it says why, and what else there is', async ({
  page,
}) => {
  await openPeople(page, []);
  await take(page, 'faces');
  const { column } = ui(page);
  const none = column.locator('[data-no-one]');
  await expect(none).toContainText('No face was found', FOUND);
  await none.getByRole('button', { name: 'Liquify' }).click();
  await expect(column.locator('[data-group-tool="liquify"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('without its models it asks for them there, and can be put down', async ({
  page,
}) => {
  await startWithPeople(page, undefined, []);
  await openWithPicker(page, [someone().file]);
  await settle(page);
  await take(page, 'faces');
  const { column } = ui(page);
  await expect(column.getByText('Models find faces')).toBeVisible(FOUND);
  await expect(column.getByRole('button', { name: /^Download/ })).toBeVisible();
  await page.keyboard.press('v');
  await expect(column.locator('[data-people-options]')).toHaveCount(0);
  await expect(page.locator('[data-people]')).toHaveCount(0);
});
