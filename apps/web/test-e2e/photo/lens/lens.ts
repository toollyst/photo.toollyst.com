import {
  findLens,
  LENSFUN_CONTAX,
  lensProfileFor,
  profileStretch,
  readLensDatabase,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { expect, ui } from '../../fixtures';
import { openGroup } from '../../screens/column';

/*
 * The lens of a photo by hand (docs/build/items/S-15.md): lensfun's data
 * stood in for, and its profile chosen in the Lens group.
 */

/** lensfun's files: Contax's as served, the rest broken; or all of them (as when offline). */
export const serveLenses = (page: Page, there: () => boolean = () => true) =>
  page.route('https://cdn.jsdelivr.net/gh/lensfun/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/xml',
      body:
        there() && route.request().url().endsWith('/contax.xml')
          ? LENSFUN_CONTAX
          : '',
    }),
  );

export const DISTAGON = 'Contax Zeiss 21mm f/2.8 Distagon';
/** What that lens does, on a photo that says nothing of how it was taken. */
export function distagon() {
  const [found] = findLens(readLensDatabase(LENSFUN_CONTAX), {
    lens: DISTAGON,
  });
  const profile = lensProfileFor(found.lens, {
    focal: 0,
    crop: found.lens.crop,
  });
  if (!profile) throw new Error('no profile');
  return (r: number) => profileStretch(profile, r);
}

export const lensProfile = (page: Page) =>
  ui(page).column.getByRole('switch', { name: 'Lens profile' });
export const lensFinder = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'Choose the lens' });

/** Turns the profile on, for a photo that doesn't say its lens. */
export async function chooseDistagon(page: Page) {
  await openGroup(page, 'Lens');
  await lensProfile(page).click();
  await lensFinder(page).getByRole('searchbox').fill('distagon');
  await lensFinder(page).getByRole('button', { name: DISTAGON }).click();
  await expect(lensProfile(page)).toBeChecked();
}
