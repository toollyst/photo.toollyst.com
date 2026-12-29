import type { Page } from '@playwright/test';

import { boxAt, onPhoto, put } from './column';
import { call } from './engine/agent';
import {
  addText,
  expect,
  LONG_NAME,
  layoutChanges,
  measureLayout,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
} from './fixtures';

/*
 * Selecting, taking a tool and adding things change nothing's size
 * (AGENTS.md), for the desktop's, the tablet's and the phone's tests of it,
 * in both languages, one of the layers named as long as a person likes.
 */

export const LANGUAGES = [
  ['/', 'English'],
  ['/ko', 'Korean'],
] as const;

/** Rows, tabs, bars and buttons: the things whose size a person would see change; not the box round what is selected on the photo. */
const ITEMS =
  ':is(li, [role="tab"], [role="toolbar"], nav, header, button):not([data-stage] *)';

const idle = async (page: Page) => {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.mouse.move(0, 0);
  await settle(page);
};

/** Names a layer as long as a person likes. */
export const nameLong = (page: Page, id: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action: 'rename',
    with: null,
    name: LONG_NAME,
  });

/** Two photos open, the one shown of a long name; on it a text, and a layer of two shapes with that name too. */
export async function editor(page: Page, path: string) {
  await page.goto(path);
  await openWithPicker(page, [
    photo('other.png', 320, 400),
    photo(LONG_NAME, 640, 400),
  ]);
  await addText(page);
  const { layerId = '' } = await put(page, 'layer:shape', boxAt(0.1, 0.1));
  await put(page, 'layer:shape', boxAt(0.7, 0.1), layerId);
  await nameLong(page, layerId);
  await idle(page);
}

/** What changed size over `act`, said as `what`. */
async function resized(page: Page, what: string, act: () => Promise<unknown>) {
  const before = await measureLayout(page, ITEMS);
  await act();
  await idle(page);
  const after = await measureLayout(page, ITEMS);
  return layoutChanges(before, after, true)
    .slice(0, 3)
    .map((change) => `${what}: ${change}`);
}

const pressPhoto = async (page: Page, x: number, y: number) => {
  const at = await onPhoto(page, x, y);
  await page.mouse.click(at.x, at.y);
};

/** The tests of it, in the window of the project or the group they are in. */
export function nothingJumps() {
  for (const [path, language] of LANGUAGES) {
    test(`what is selected or in hand changes nothing’s size, in ${language}`, async ({
      page,
    }) => {
      const { layerRows, column } = ui(page);
      await editor(page, path);
      const problems: string[] = [];
      const rows = await layerRows.count();
      if (rows) {
        // The long-named layer, the text, the photo.
        for (const index of [2, 1, 0, 2, 0]) {
          problems.push(
            ...(await resized(page, `row ${index}`, () =>
              layerRows.nth(index).getByRole('button').first().click(),
            )),
          );
        }
      }
      for (const [what, x, y] of [
        ['the photo', 0.95, 0.95],
        ['the shape', 0.2, 0.2],
        ['the text', 0.5, 0.5],
        ['the photo again', 0.95, 0.95],
      ] as const) {
        problems.push(
          ...(await resized(page, what, () => pressPhoto(page, x, y))),
        );
      }
      for (const key of ['b', 'Escape', 'j', 'Escape']) {
        problems.push(
          ...(await resized(page, `the key ${key}`, () =>
            page.keyboard.press(key),
          )),
        );
      }
      if (rows) {
        for (const button of [/^(All features|모든 기능)$/, /^(Back|뒤로)$/]) {
          problems.push(
            ...(await resized(page, String(button), () =>
              column.getByRole('button', { name: button }).click(),
            )),
          );
        }
      }
      expect(problems).toEqual([]);
    });

    test(`adding layers keeps what is there the same size, in ${language}`, async ({
      page,
    }) => {
      await editor(page, path);
      const problems: string[] = [];
      for (let n = 0; n < 4; n++) {
        problems.push(
          ...(await resized(page, `text ${n}`, () =>
            addText(page, { another: true }),
          )),
        );
      }
      expect(problems).toEqual([]);
    });
  }
}
