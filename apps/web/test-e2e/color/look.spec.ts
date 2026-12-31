import type { Page } from '@playwright/test';

import { addLayer, call, photoOf, photos } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  stubFaceModel,
  stubHeicDecoder,
  test,
  ui,
} from '../fixtures';
import { importDrawn, infoOf, keepLibrary, libraryOf } from '../home/library';
import { dotOf, lookOf, pixelsAt, reads, shownNames } from './look';

/*
 * Going through Home's photos large, comparing and marking them
 * (docs/build/items/S-41.md).
 */

// The photos' files are found again by their handles, which a private window
// of the browser the tests run in on GitHub can't read back: it goes down.
test.use({ diskProfile: true });

/** Goes to a photo of Home's and looks at it. */
async function lookAt(page: Page, name: string) {
  await libraryOf(page).press(name).focus();
  await page.keyboard.press('Space');
  await expect(lookOf(page).root).toBeVisible();
}

const drawn = (count: number, width = 1800, height = 1200) =>
  Array.from({ length: count }, (_, i) => ({
    name: `IMG_${i}.png`,
    width,
    height,
  }));

test('300 photos are gone through and marked by keys alone', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await keepLibrary(page, 300);
  await page.reload();
  const { cells, cell } = libraryOf(page);
  await expect(cells.first()).toBeAttached();
  // The newest first: 299 down to 0. A key goes to the first of them.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  const look = lookOf(page);
  await expect(look.count).toHaveText('1 / 300');
  await expect(look.said).toHaveText(/^IMG_0299\.jpg, 1 of 300/);
  // Every one: a pick, a reject, stars or nothing; compared and looked at closely on the way.
  const keys = ['p', 'x', '3', 'u'];
  for (let i = 0; i < 300; i++) {
    await page.keyboard.press(keys[i % 4]);
    if (i % 100 === 50) {
      await page.keyboard.press('c');
      await expect(look.places).toHaveCount(2);
      await page.keyboard.press('z');
      await page.keyboard.press('z');
      await page.keyboard.press('Backspace');
      await expect(look.places).toHaveCount(1);
    }
    if (i < 299) await page.keyboard.press('ArrowRight');
  }
  await expect(look.count).toHaveText('300 / 300');
  await page.keyboard.press('Escape');
  await expect(look.root).toBeHidden();
  // Home is on the photo looked at last.
  await expect(cell('kept-00000')).toBeInViewport();
  await expect(cell('kept-00000').locator('[data-photo-press]')).toBeFocused();
  const said = (i: number) =>
    infoOf(page, `kept-${String(i).padStart(5, '0')}`);
  // As marked, on the device: the last of each kind, and the first.
  await expect.poll(async () => (await said(0))?.flag).toBe(null);
  await expect.poll(async () => (await said(1))?.rating).toBe(3);
  await expect.poll(async () => (await said(2))?.flag).toBe('reject');
  await expect.poll(async () => (await said(3))?.flag).toBe('pick');
  await expect.poll(async () => (await said(299))?.flag).toBe('pick');
  await expect.poll(async () => (await said(298))?.flag).toBe('reject');
  await expect.poll(async () => (await said(297))?.rating).toBe(3);
});

test('each photo is read for the screen, and at 100% one of its pixels is one of the screen’s', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, drawn(4));
  await lookAt(page, 'IMG_1');
  await reads(page, 'fit');
  await page.keyboard.press('ArrowRight');
  await expect(lookOf(page).count).toHaveText('3 / 4');
  await reads(page, 'fit');
  await page.keyboard.press('z');
  await reads(page, 'own');
  await expect(page.getByRole('button', { name: 'Show it whole' })).toHaveText(
    /100%/,
  );
  const now = await dotOf(page);
  expect(now.at).toHaveLength(1);
  // The next one stays as close, at the same place.
  await page.keyboard.press('ArrowRight');
  await reads(page, 'own');
  expect((await dotOf(page)).at).toEqual(now.at);
  // Twice as close: each is four, none blurred into the next.
  await page.keyboard.press('=');
  await page.keyboard.press('=');
  const [[x, y]] = (await dotOf(page)).at.length
    ? (await dotOf(page)).at
    : [[Math.round(now.width / 2), Math.round(now.height / 2)]];
  const round = await pixelsAt(page, 0, { x: x - 8, y: y - 8 }, 16);
  const bright = round.flat().filter(([r]) => r > 190).length;
  expect(bright).toBe(16);
  await page.keyboard.press('z');
  await reads(page, 'fit');
  await expect(
    page.getByRole('button', { name: 'Look at 100%' }),
  ).toBeVisible();
});

test('a press looks closely at that spot, a drag moves it, the wheel zooms where it is', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, drawn(1, 4000, 3000));
  await lookAt(page, 'IMG_0');
  await reads(page, 'fit');
  const box = await lookOf(page).places.first().boundingBox();
  if (!box) throw new Error('no place');
  // The middle, where the white pixel is.
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(at.x, at.y);
  await reads(page, 'own');
  const [[x, y]] = (await dotOf(page)).at;
  expect(Math.abs(x - (at.x - box.x))).toBeLessThan(4);
  expect(Math.abs(y - (at.y - box.y))).toBeLessThan(4);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y - 40, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await dotOf(page)).at)
    .toEqual([[x + 60, y - 40]]);
  // As far as its edge, no farther.
  for (let i = 0; i < 6; i++) await page.mouse.wheel(3000, 0);
  await expect
    .poll(
      async () =>
        (
          await pixelsAt(page, 0, { x: Math.round(box.width) - 3, y: 200 }, 1)
        )[0][0],
    )
    .toEqual([255, 255, 255]);
  await page.mouse.click(at.x, at.y);
  await expect(
    page.getByRole('button', { name: 'Look at 100%' }),
  ).toBeVisible();
  // Closer by the wheel, what is under the mouse staying there.
  await page.keyboard.down('Control');
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -60);
  await page.keyboard.up('Control');
  await reads(page, 'own');
  const near = await dotOf(page);
  for (const [px, py] of near.at) {
    expect(Math.abs(px - (at.x - box.x))).toBeLessThan(12);
    expect(Math.abs(py - (at.y - box.y))).toBeLessThan(12);
  }
});

test('several are looked at together: closer and moved as one, or one of them alone', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [
    ...drawn(3),
    { name: 'IMG_3.png', width: 1200, height: 1800 },
    ...drawn(3).map((each, i) => ({ ...each, name: `IMG_${4 + i}.png` })),
  ]);
  await lookAt(page, 'IMG_1');
  const look = lookOf(page);
  // The next one beside it, wide and tall alike, whole.
  await page.keyboard.press('c');
  await page.keyboard.press('c');
  expect(await shownNames(page)).toEqual([
    'IMG_1.png',
    'IMG_2.png',
    'IMG_3.png',
  ]);
  await reads(page, 'fit');
  await expect(look.root.locator('[data-at]')).toHaveAttribute(
    'data-look',
    /./,
  );
  // Another in the place of the one marks are for.
  await page.keyboard.press('Alt+ArrowRight');
  expect(await shownNames(page)).toEqual([
    'IMG_1.png',
    'IMG_2.png',
    'IMG_4.png',
  ]);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Alt+ArrowLeft');
  expect(await shownNames(page)).toEqual([
    'IMG_0.png',
    'IMG_2.png',
    'IMG_4.png',
  ]);
  await page.keyboard.press('Backspace');
  expect(await shownNames(page)).toEqual(['IMG_2.png', 'IMG_4.png']);

  await page.keyboard.press('z');
  await reads(page, 'own');
  const before = [(await dotOf(page, 0)).at[0], (await dotOf(page, 1)).at[0]];
  const box = await look.places.first().boundingBox();
  if (!box) throw new Error('no place');
  const drag = async () => {
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 170, box.y + 220, { steps: 3 });
    await page.mouse.up();
  };
  await drag();
  const by = (at: number[], dx: number, dy: number) => [at[0] + dx, at[1] + dy];
  await expect
    .poll(async () => [
      (await dotOf(page, 0)).at[0],
      (await dotOf(page, 1)).at[0],
    ])
    .toEqual([by(before[0], -30, 20), by(before[1], -30, 20)]);
  // With ⌥, the one under the mouse alone: to line it up with the other.
  await page.keyboard.down('Alt');
  await drag();
  await page.keyboard.up('Alt');
  await expect
    .poll(async () => [
      (await dotOf(page, 0)).at[0],
      (await dotOf(page, 1)).at[0],
    ])
    .toEqual([by(before[0], -60, 40), by(before[1], -30, 20)]);

  // Those picked on Home are shown together at once, and opened together.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Space');
  await expect(look.places).toHaveCount(7);
  await reads(page, 'fit');
  await expectNoHorizontalOverflow(page);
});

test('a photo in the strip takes the place, with ⌘ it is shown beside', async ({
  page,
}) => {
  await page.goto('/');
  await keepLibrary(page, 60);
  await page.reload();
  await expect(libraryOf(page).cells.first()).toBeAttached();
  await lookAt(page, 'IMG_0059');
  const look = lookOf(page);
  await look.strip('kept-00055').click();
  expect(await shownNames(page)).toEqual(['IMG_0055.jpg']);
  await expect(look.strip('kept-00055')).toHaveAttribute(
    'aria-current',
    'true',
  );
  await look.strip('kept-00053').click({ modifiers: ['ControlOrMeta'] });
  expect(await shownNames(page)).toEqual(['IMG_0055.jpg', 'IMG_0053.jpg']);
  await look.strip('kept-00055').click({ modifiers: ['ControlOrMeta'] });
  expect(await shownNames(page)).toEqual(['IMG_0053.jpg']);
  // The keys are the photos' still.
  await page.keyboard.press('ArrowRight');
  expect(await shownNames(page)).toEqual(['IMG_0052.jpg']);
  // Its file is nowhere: its small picture, and why.
  await expect(
    look.root.getByText(
      'The photo isn’t where it was. This is its small picture.',
    ),
  ).toBeVisible();
});

test('marks by the buttons, on to the next once marked, and what the filter hides stays', async ({
  page,
}) => {
  await page.goto('/');
  await keepLibrary(page, 40);
  await page.reload();
  const { cells } = libraryOf(page);
  await expect(cells.first()).toBeAttached();
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: /^No flag/ }).click();
  await page.keyboard.press('Escape');
  const heading = page.getByRole('heading', { name: /^Recent/ });
  // Those found, once what was marked is read: not all that there are.
  await expect(heading).toHaveText(/Recent(?!40 )\d+ of 40/);
  const total = Number(
    (await page.getByRole('heading', { name: /^Recent/ }).innerText()).match(
      /(\d+) of/,
    )?.[1],
  );
  await page.getByRole('button', { name: 'Look closer' }).click();
  const look = lookOf(page);
  await expect(look.count).toHaveText(`1 / ${total}`);
  const name = (await shownNames(page))[0];
  await look.root.getByRole('button', { name: 'Pick', exact: true }).click();
  // Marked, it is no longer one of those found, and still here.
  await expect(look.said).toHaveText(/Picked/);
  expect(await shownNames(page)).toEqual([name]);
  await look.root.getByRole('button', { name: 'Pick', exact: true }).click();
  await expect(look.said).not.toHaveText(/Picked/);
  await look.root.getByRole('button', { name: 'Next once marked' }).click();
  await page.keyboard.press('x');
  await expect(look.count).toHaveText(`2 / ${total}`);
  await look.root.getByRole('button', { name: '4 stars' }).click();
  await expect(look.count).toHaveText(`3 / ${total}`);
  // A label is said beside the rest: it stays.
  await page.keyboard.press('8');
  await expect(look.said).toHaveText(/Green/);
  await expect(look.count).toHaveText(`3 / ${total}`);
  await page.keyboard.press('Space');
  await expect(page.getByRole('heading', { name: /^Recent/ })).toHaveText(
    new RegExp(`${total - 1} of 40`),
  );
});

test('a photo with layers is looked at as it was left, open or not', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, drawn(2, 1200, 800));
  const home = async () => {
    await page.goBack();
    await expect(libraryOf(page).cells).toHaveCount(2);
  };
  await libraryOf(page).press('IMG_0').click();
  await expect(ui(page).stage).toBeVisible();
  await addLayer(page, 'layer:fill', { color: '#ff0000' });
  const { photoId } = (await photos(page))[0];
  await home();
  const middle = async () => {
    const { width, height } = await dotOf(page);
    return (
      await pixelsAt(
        page,
        0,
        { x: Math.round(width / 2) - 6, y: Math.round(height / 2) - 6 },
        1,
      )
    )[0][0];
  };
  // Its black square is under the red.
  await lookAt(page, 'IMG_0');
  await reads(page, 'fit');
  expect(await middle()).toEqual([255, 0, 0]);
  await page.keyboard.press('Escape');
  await call(page, 'close_photo', { photoId });
  await lookAt(page, 'IMG_0');
  await reads(page, 'fit');
  expect(await middle()).toEqual([255, 0, 0]);
  await page.keyboard.press('z');
  await reads(page, 'own');
  expect(await middle()).toEqual([255, 0, 0]);
  // Opened from here, it is the same photo.
  await page.keyboard.press('Enter');
  await expect(ui(page).topBar.getByRole('heading', { level: 1 })).toHaveText(
    'IMG_0.png',
  );
  expect(JSON.stringify(await photoOf(page))).toContain('layer:fill');
});

test('a photo no browser draws is looked at too', async ({ page }) => {
  await stubHeicDecoder(page);
  await page.goto('/');
  await importDrawn(page, [
    { name: 'IMG_0.heic', width: 640, height: 480 },
    ...drawn(1).map((each) => ({ ...each, name: 'IMG_1.png' })),
  ]);
  await lookAt(page, 'IMG_0');
  await reads(page, 'fit');
  await page.keyboard.press('ArrowRight');
  await reads(page, 'fit');
});

const FACES = [
  { x: 0.3, y: 0.4, size: 0.2 },
  { x: 0.7, y: 0.5, size: 0.3, closed: true },
];

test('its faces are beside it, as closely as each other, with what is wrong', async ({
  page,
}) => {
  await stubFaceModel(page, FACES);
  await page.goto('/');
  await importDrawn(page, drawn(2));
  await lookAt(page, 'IMG_0');
  const look = lookOf(page);
  await page.keyboard.press('Shift+F');
  const faces = look.root.getByRole('complementary', { name: 'Faces' });
  // The largest first: who it is of.
  await expect(faces.getByRole('button', { name: /^Face/ })).toHaveCount(2);
  await expect(
    faces.getByRole('button', { name: /^Face/ }).first(),
  ).toHaveAccessibleName(/^Face 1, Eyes closed/);
  await expect(
    faces.getByRole('button', { name: /^Face 2$|^Face 2, Out/ }),
  ).toBeVisible();
  await expect(
    look.root.locator('[data-reason="eyes-closed"]').first(),
  ).toBeVisible();
  await expectNoCutText(page, 'the faces');
  await expectNoHorizontalOverflow(page);
  // A face is gone to, each in turn, no closer for being small.
  await page.keyboard.press('f');
  await reads(page, 'own');
  await expect(page.getByRole('button', { name: 'Show it whole' })).toHaveText(
    /100%/,
  );
  await page.keyboard.press('f');
  await expect(page.getByRole('button', { name: 'Show it whole' })).toHaveText(
    /100%/,
  );
  // How the person likes it is kept for the next time.
  await page.reload();
  await lookAt(page, 'IMG_1');
  await expect(faces.getByRole('button', { name: /^Face/ })).toHaveCount(2);
});

test('photos to set aside are found, looked at with why, and marked only by the person', async ({
  page,
}) => {
  await stubFaceModel(page, FACES);
  await page.goto('/');
  await importDrawn(page, drawn(3));
  await libraryOf(page).press('IMG_0').focus();
  await page.keyboard.press('Control+a');
  await page.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('menuitem', { name: 'Find photos to set aside' })
    .click();
  const ask = page.getByRole('dialog', { name: 'Find photos to set aside' });
  await ask.getByRole('checkbox', { name: 'Out of focus' }).click();
  await ask.getByRole('button', { name: 'Look through 3 photos' }).click();
  await expect(page.getByText('3 photos may be set aside')).toBeVisible();
  // Home says nothing of it, on no photo and in no filter.
  await expect(page.locator('[data-photo] [data-marks]')).toHaveCount(0);
  await expect(libraryOf(page).list).not.toContainText(/closed/i);
  await page.getByRole('button', { name: 'Look at them' }).click();
  const look = lookOf(page);
  await expect(look.count).toHaveText('1 / 3');
  await expect(look.root.locator('[data-reason="eyes-closed"]')).toBeVisible();
  await page.keyboard.press('x');
  await expect(look.said).toHaveText(/Rejected/);
  await page.keyboard.press('ArrowRight');
  await expect(look.said).not.toHaveText(/Rejected/);
  await look.root.getByRole('button', { name: 'Reject all 3' }).click();
  await expect(look.said).toHaveText(/Rejected/);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-photo] [data-marks]')).toHaveCount(3);
});

test('a long name, a narrow window and the dark: nothing cut, nothing over the edge', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto('/');
  await importDrawn(page, [
    { name: LONG_NAME.replace(/\.\w+$/, '.png'), width: 900, height: 600 },
  ]);
  await page.getByRole('button', { name: 'Look closer' }).click();
  await reads(page, 'fit');
  await page.keyboard.press('Shift+F');
  await expect(page.getByText(/^Finding faces needs a model/)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'looking at a photo');
  // One alone has nothing beside it to go to.
  await page.keyboard.press('c');
  await page.keyboard.press('ArrowRight');
  await expect(lookOf(page).places).toHaveCount(1);
});
