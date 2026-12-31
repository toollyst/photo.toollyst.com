import { expect, type Page } from '@playwright/test';

import { expectNoCutText, expectNoHorizontalOverflow } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { hold, toPhotos } from '../home/library-finger';
import { dotOf, lookOf, reads, shownNames } from './look';

type At = { x: number; y: number };

/** Fingers down, moved to where they end in a few steps, and up. */
async function fingers(page: Page, from: At[], to: At[]) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: At[]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at.map((each, id) => ({ ...each, id })),
    });
  await send('touchStart', from);
  for (let k = 1; k <= 5; k++) {
    await send(
      'touchMove',
      from.map((each, i) => ({
        x: each.x + ((to[i].x - each.x) * k) / 5,
        y: each.y + ((to[i].y - each.y) * k) / 5,
      })),
    );
  }
  await send('touchEnd', []);
  await cdp.detach();
}

/** Photos gone through and looked at closely by fingers alone. */
export async function lookByFinger(page: Page) {
  await page.goto('/');
  await importDrawn(
    page,
    Array.from({ length: 4 }, (_, i) => ({
      name: `IMG_${i}.png`,
      width: 1800,
      height: 1200,
    })),
  );
  const { cells } = libraryOf(page);
  await toPhotos(page);
  // Held, it is picked; the menu has the way to look closer.
  await hold(page, cells.first());
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Look closer' }).tap();
  const look = lookOf(page);
  await expect(look.root).toBeVisible();
  await reads(page, 'fit');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'looking at photos by finger');
  // Everything a finger presses is its size.
  for (const button of await look.root
    .locator('button:visible:not([data-strip])')
    .all()) {
    const box = await button.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(43);
  }

  // These say nothing of where they were focused, and it is told.
  await look.root.getByRole('button', { name: 'Where it was focused' }).tap();
  const none = page.getByText('This photo’s file doesn’t say where it was');
  await expect(none).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await look.root.getByRole('button', { name: 'Where it was focused' }).tap();
  await expect(none).toBeHidden();

  const place = await look.places.first().boundingBox();
  if (!place) throw new Error('no place');
  const middle = {
    x: place.x + place.width / 2,
    y: place.y + place.height / 2,
  };
  const by = (dx: number, dy = 0) => ({ x: middle.x + dx, y: middle.y + dy });
  // Across: the next, and back.
  await fingers(page, [by(70)], [by(-70)]);
  await expect.poll(() => shownNames(page)).toEqual(['IMG_1.png']);
  await fingers(page, [by(-70)], [by(70)]);
  await expect.poll(() => shownNames(page)).toEqual(['IMG_0.png']);
  // Two fingers apart: closer, and the photo stays the one it is.
  await fingers(page, [by(-20), by(20)], [by(-150), by(150)]);
  await reads(page, 'own');
  await expect(
    look.root.getByRole('button', { name: 'Show it whole' }),
  ).toBeVisible();
  // One finger moves it now, to no other photo.
  await fingers(page, [by(60)], [by(-60)]);
  expect(await shownNames(page)).toEqual(['IMG_0.png']);
  // Twice at a spot: whole again; twice more: at 100 %.
  await page.touchscreen.tap(middle.x, middle.y);
  await page.touchscreen.tap(middle.x, middle.y);
  await expect(
    look.root.getByRole('button', { name: 'Look at 100%' }),
  ).toBeVisible();
  await page.waitForTimeout(400);
  await page.touchscreen.tap(middle.x, middle.y);
  await page.touchscreen.tap(middle.x, middle.y);
  await reads(page, 'own');
  expect((await dotOf(page)).at).toHaveLength(1);
  // Marked by a press, and side by side.
  await look.root.getByRole('button', { name: 'Reject' }).tap();
  await expect(look.said).toHaveText(/Rejected/);
  await look.root.getByRole('button', { name: 'Compare with the next' }).tap();
  await expect(look.places).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
  await look.root.getByRole('button', { name: 'All photos' }).tap();
  await expect(look.root).toBeHidden();
}
