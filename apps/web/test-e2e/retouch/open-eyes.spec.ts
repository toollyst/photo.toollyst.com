import type { Page } from '@playwright/test';
import { addLayer, call, exported, pasteFile } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import type { XY } from '../selection/area-draw';
import {
  type Drawn,
  eyeAt,
  PEOPLE,
  picture,
  showPhoto,
  startWithEyes,
} from './eyes';
import { pixelsOf } from './people';
import { type Rgb, retouched } from './retouch';

/*
 * The open eyes of a person who blinked, from another photo of theirs
 * (docs/build/items/N-04.md): looked for by who they are, picked, put on
 * the face and nothing else; another picked takes their place. The models
 * are stand-ins that see what is drawn.
 */

const SIZE: XY = [900, 600];
/** Ann blinks, Bo beside her doesn't. */
const BLINKED: Drawn[] = [
  { who: 'ann', x: 0.3, y: 0.5, size: 0.3, closed: true },
  { who: 'bo', x: 0.72, y: 0.5, size: 0.3 },
];
const GREEN: Rgb = [30, 90, 40];
const BROWN: Rgb = [90, 40, 20];
const [ann, bo] = BLINKED;

/** The photo of the two, and with it others: Ann elsewhere and larger, Ann again, and Bo alone. */
async function openThem(page: Page, path?: string) {
  await startWithEyes(page, path);
  await openWithPicker(page, [
    picture('both.png', BLINKED, SIZE),
    picture(
      'ann green.png',
      [{ who: 'ann', x: 0.55, y: 0.45, size: 0.38, iris: GREEN }],
      SIZE,
      0.8,
    ),
    picture(
      'ann brown.png',
      [{ who: 'ann', x: 0.4, y: 0.52, size: 0.34, iris: BROWN }],
      SIZE,
    ),
    picture('bo.png', [{ who: 'bo', x: 0.5, y: 0.5, size: 0.3 }], SIZE),
    picture(
      'ann blinks too.png',
      [{ who: 'ann', x: 0.5, y: 0.5, size: 0.34, closed: true }],
      SIZE,
    ),
  ]);
  return showPhoto(page, 'both.png');
}

const eyes = (page: Page) => ui(page).column.locator('[data-open-eyes]');
const choices = (page: Page) => eyes(page).locator('[data-eyes-from]');
const from = (page: Page, name: string) =>
  eyes(page).getByRole('button', { name: `Eyes from “${name}”` });
const FOUND = { timeout: 20_000 };

/** The face tool, on Ann: she blinked, so her eyes are what it is about. */
async function onAnn(page: Page) {
  await page.keyboard.press('ControlOrMeta+Shift+x');
  await ui(page).column.locator('[data-group-tool="faces"]').click();
  await expect(page.locator('[data-pick-person]')).toHaveCount(2, FOUND);
  await page.locator('[data-pick-person="0"]').click();
  await expect(eyes(page)).toHaveAttribute('data-open-eyes', 'shut');
}

const patches = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'patch');

/** The photo as it is saved. */
const saved = async (page: Page) => {
  const pixels = await pixelsOf(page, await exported(page));
  return (at: XY): Rgb => {
    const i =
      (Math.round(at[1] * SIZE[1]) * SIZE[0] + Math.round(at[0] * SIZE[0])) * 4;
    return [pixels[i], pixels[i + 1], pixels[i + 2]];
  };
};
const apart = (a: Rgb, b: Rgb) =>
  Math.max(...a.map((c, i) => Math.abs(c - b[i])));

test('the one who blinked is told, their open eyes are found by who they are, and one press puts them there', async ({
  page,
}) => {
  await openThem(page);
  const was = await saved(page);
  const before = await undos(page);
  await onAnn(page);
  await expect(
    page.locator('[data-pick-person="0"]').getByLabel('Eyes closed'),
  ).toBeVisible();
  await expect(
    page.locator('[data-pick-person="1"]').getByLabel('Eyes closed'),
  ).toHaveCount(0);
  // Ann with her eyes open, twice: not Bo, and not the one where she blinks too.
  await expect(choices(page)).toHaveCount(2, FOUND);
  expect(await undos(page)).toBe(before);

  await from(page, 'ann green.png').click();
  await expect(from(page, 'ann green.png')).toHaveAttribute(
    'aria-pressed',
    'true',
    FOUND,
  );
  await settle(page);
  expect(await undos(page)).toBe(before + 1);
  const now = await saved(page);
  for (const side of ['left', 'right'] as const) {
    const at = eyeAt(ann, side);
    expect(apart(now(at), GREEN), `${side} ${now(at)}`).toBeLessThan(30);
  }
  // Nothing but her eyes: her mouth, her brow, Bo and the wall, to the pixel.
  for (let x = 0.01; x < 1; x += 0.02)
    for (let y = 0.01; y < 1; y += 0.02) {
      const [dx, dy] = [(x - ann.x) / ann.size, (y - ann.y) / ann.size];
      if (Math.abs(dx) < 0.42 && dy > -0.55 && dy < 0.05) continue;
      expect(now([x, y]), `${x} ${y}`).toEqual(was([x, y]));
    }

  // Another in their place: one layer still.
  await from(page, 'ann brown.png').click();
  await expect(from(page, 'ann brown.png')).toHaveAttribute(
    'aria-pressed',
    'true',
    FOUND,
  );
  await settle(page);
  expect(await patches(page)).toHaveLength(1);
  expect(apart((await saved(page))(eyeAt(ann, 'left')), BROWN)).toBeLessThan(
    30,
  );

  await expect(choices(page)).toHaveCount(2);

  // Her own again.
  await eyes(page).locator('[data-own-eyes]').click();
  await expect.poll(() => patches(page)).toEqual([]);
  await settle(page);
  expect((await saved(page))(eyeAt(ann, 'left'))).toEqual(
    was(eyeAt(ann, 'left')),
  );
});

test('one eye by itself, and what is under it changed later leaves no edge', async ({
  page,
}) => {
  await openThem(page);
  await onAnn(page);
  await expect(choices(page)).toHaveCount(2, FOUND);
  await page.locator('[data-eye="right"]').click();
  await from(page, 'ann green.png').click();
  await expect.poll(() => patches(page), FOUND).toHaveLength(1);
  await settle(page);
  const was = await saved(page);
  expect(apart(was(eyeAt(ann, 'right')), GREEN)).toBeLessThan(30);
  expect(was(eyeAt(ann, 'left'))[1]).toBeGreaterThan(
    was(eyeAt(ann, 'left'))[2],
  );
  expect(apart(was(eyeAt(ann, 'left')), GREEN)).toBeGreaterThan(20);

  // The photo's light and color changed after, over the eye and then under it: it goes with them.
  const [eye] = await patches(page);
  const { stepId } = await addLayer(page, 'layer:adjust', {
    exposure: -30,
    temperature: 40,
  });
  const [ex, ey] = eyeAt(ann, 'right');
  for (const direction of ['over', 'under']) {
    await call(page, 'move', {
      photoId: null,
      id: stepId,
      direction,
      of: eye.id,
    });
    await settle(page);
    const now = await saved(page);
    const cheek = now([ann.x, ann.y + 0.05]);
    expect(apart(cheek, PEOPLE.ann)).toBeGreaterThan(12);
    // Round the eye, all as the cheek is.
    for (let turn = 0; turn < 16; turn++) {
      const angle = (turn / 16) * 2 * Math.PI;
      const at: XY = [
        ex + Math.cos(angle) * 0.15 * ann.size,
        ey + Math.sin(angle) * 0.13 * ann.size,
      ];
      expect(
        apart(now(at), cheek),
        `${direction} ${turn}: ${now(at)}, ${cheek}`,
      ).toBeLessThan(6);
    }
  }
});

test('who has their eyes open is asked for, and someone in no other photo is said', async ({
  page,
}) => {
  await startWithEyes(page);
  await openWithPicker(page, [picture('both.png', BLINKED, SIZE)]);
  await settle(page);
  await onAnn(page);
  await expect(eyes(page).locator('[data-no-eyes]')).toHaveText(
    'No other photo of them has their eyes open.',
    FOUND,
  );
  // Bo's are open: nothing is looked for until it is asked.
  await page.locator('[data-pick-person="1"]').click();
  await expect(eyes(page)).toHaveAttribute('data-open-eyes', 'open');
  await expect(eyes(page).locator('[data-no-eyes]')).toHaveCount(0);
  await page.locator('[data-pick-person="0"]').click();

  // A photo of hers opened here is looked at at once, and this one stays.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    eyes(page).locator('[data-eyes-open-photo]').click(),
  ]);
  await chooser.setFiles([
    picture(
      'ann green.png',
      [{ who: 'ann', x: 0.55, y: 0.45, size: 0.38, iris: GREEN }],
      SIZE,
    ),
  ]);
  await expect(choices(page)).toHaveCount(1, FOUND);
  await expect(page.locator('[data-pick-person]')).toHaveCount(2);
});

test('opened again with the other photo closed, her eyes are still there', async ({
  page,
}) => {
  const photoId = await openThem(page);
  await onAnn(page);
  await expect(choices(page)).toHaveCount(2, FOUND);
  await from(page, 'ann green.png').click();
  await expect.poll(() => patches(page), FOUND).toHaveLength(1);
  await settle(page);
  const was = await saved(page);
  await page.keyboard.press('v');
  const { photos } = (await call(page, 'list_photos', {})) as {
    photos: { photoId: string }[];
  };
  for (const each of photos) {
    if (each.photoId !== photoId) {
      await call(page, 'close_photo', { photoId: each.photoId });
    }
  }
  const project = await exported(page, { format: 'project' });
  await call(page, 'close_photo', { photoId });
  await pasteFile(page, {
    name: 'both.toollyst',
    mimeType: '',
    buffer: project.bytes,
  });
  await expect(
    ui(page)
      .layers.getByRole('button', { name: /^Open eyes/ })
      .first(),
  ).toBeVisible(FOUND);
  await settle(page);
  const now = await saved(page);
  for (const side of ['left', 'right'] as const) {
    expect(now(eyeAt(ann, side))).toEqual(was(eyeAt(ann, side)));
  }
  expect(now(eyeAt(bo, 'left'))).toEqual(was(eyeAt(bo, 'left')));
});

test('the photo turned, mirrored and cropped after, her eyes stay hers', async ({
  page,
}) => {
  await openThem(page);
  await onAnn(page);
  await expect(choices(page)).toHaveCount(2, FOUND);
  await from(page, 'ann green.png').click();
  await expect.poll(() => patches(page), FOUND).toHaveLength(1);
  await addLayer(page, 'layer:transform', { rotate: 90, flipH: true });
  await addLayer(page, 'layer:crop', {
    area: { x: 0, y: 0.5, width: 1, height: 0.5 },
    aspect: 'free',
  });
  await settle(page);
  const file = await exported(page);
  const pixels = await pixelsOf(page, file);
  // Mirrored, then turned right: what was at the left is lowest, the top at the right.
  expect(pixels.length).toBe(600 * 450 * 4);
  for (const side of ['left', 'right'] as const) {
    const [ex, ey] = eyeAt(ann, side);
    const [x, y] = [Math.round(600 - ey * 600), Math.round(450 - ex * 900)];
    const i = (y * 600 + x) * 4;
    expect(
      apart([pixels[i], pixels[i + 1], pixels[i + 2]], GREEN),
      `${side} ${[...pixels.subarray(i, i + 3)]}`,
    ).toBeLessThan(30);
  }
});

test('an agent finds them and puts them there', async ({ page }) => {
  await openThem(page);
  const ask = (args: Record<string, unknown>) =>
    call(page, 'open_eyes', { photoId: null, face: 1, ...args });
  const { photos } = (await ask({})) as {
    photos: { photo: string; name: string }[];
  };
  expect(photos.map(({ name }) => name).sort()).toEqual([
    'ann brown.png',
    'ann green.png',
  ]);
  const green = photos.find(({ name }) => name === 'ann green.png');
  const { stepId } = await ask({ from: green?.photo });
  expect(await patches(page)).toMatchObject([{ id: stepId }]);
  await settle(page);
  const now = await saved(page);
  expect(apart(now(eyeAt(ann, 'left')), GREEN)).toBeLessThan(30);
  expect(apart(now(eyeAt(ann, 'right')), GREEN)).toBeLessThan(30);
});
