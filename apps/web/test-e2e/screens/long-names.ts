import type { Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import {
  boxAt,
  closeValues,
  openValues,
  pickStep,
  put,
  takePhotoTool,
} from './column';
import { LANGUAGES, nameLong } from './layout-shift';

/*
 * Layers' names wherever the editor says them (docs/build/items/S-01.md):
 * the app's own on one line, a person's as long as they like, over nothing
 * and with nothing cut, for the desktop's, the tablet's and the phone's
 * tests of it.
 */

/** Layers whose names, in one language or the other, are the widest there are. */
const WIDEST = [
  'layer:tone',
  'layer:adjust',
  'layer:hue',
  'layer:presence',
  'layer:decontaminate',
  'layer:custom',
  'layer:convert-profile',
];

/** Where a layer's name is said: its row, the column's title, a phone's row (the button that says what else it could be). */
const NAMES =
  'nav li button, [data-column]:not([inert]) header h2, button[aria-haspopup="menu"]:has(.lucide-chevron-down)';

/** The names that stand on more than one line. */
const wrappedNames = (page: Page) =>
  ui(page)
    .editor.locator(NAMES)
    .evaluateAll((all) =>
      all.flatMap((each) => {
        const tops = new Set<number>();
        const walker = document.createTreeWalker(each, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          // Said to who doesn't see it, on no line.
          if (node.parentElement?.closest('.sr-only')) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (rect.width > 1) tops.add(Math.round(rect.top));
          }
        }
        return tops.size > 1
          ? [`"${each.textContent}" on ${tops.size} lines`]
          : [];
      }),
    );

/** What of the column's title runs into another part of it, or out of it. */
const titleProblems = (page: Page) =>
  page.locator('[data-column]:not([inert]) header').evaluateAll((all) =>
    all.flatMap((header) => {
      const out: string[] = [];
      const box = header.getBoundingClientRect();
      const words = [...header.querySelectorAll('h2 *')].filter((each) =>
        [...each.childNodes].some(
          (node) => node.nodeType === 3 && node.textContent?.trim(),
        ),
      );
      const seen = words.map((each) => {
        const range = document.createRange();
        range.selectNodeContents(each);
        const text = range.getBoundingClientRect();
        const own = each.getBoundingClientRect();
        // What is past its own scroll is not seen there.
        const scrolls = /auto|scroll/.test(getComputedStyle(each).overflowY);
        return {
          text: each.textContent ?? '',
          left: text.left,
          right: text.right,
          top: scrolls ? Math.max(text.top, own.top) : text.top,
          bottom: scrolls ? Math.min(text.bottom, own.bottom) : text.bottom,
          // Its start, there to be read before it is scrolled.
          above: own.top - text.top,
        };
      });
      for (const each of seen) {
        if (each.top < box.top - 1 || each.bottom > box.bottom + 1) {
          out.push(`"${each.text}" goes past the title`);
        }
        if (each.above > 1) out.push(`"${each.text}" starts out of sight`);
      }
      for (const [index, a] of seen.entries()) {
        for (const b of seen.slice(index + 1)) {
          if (a.right > b.left + 1 && b.right > a.left + 1) {
            out.push(`"${a.text}" runs into "${b.text}"`);
          }
        }
      }
      return out;
    }),
  );

/** The tests of it, in the window of the project or the group they are in. */
export function namesFit() {
  for (const [path, language] of LANGUAGES) {
    test(`a layer’s name is on one line wherever it is said, in ${language}`, async ({
      page,
    }) => {
      const { column } = ui(page);
      await page.goto(path);
      await openWithPicker(page, [photo('photo.png', 640, 400)]);
      const wrapped: string[] = [];
      for (const kind of WIDEST) {
        await put(page, kind);
        await settle(page);
        // The layers' own rows and the column's title, or a phone's row.
        wrapped.push(...(await wrappedNames(page)));
        await openValues(page);
        await expect(column.locator('header h2')).toBeVisible();
        wrapped.push(...(await wrappedNames(page)));
        expect(await titleProblems(page), kind).toEqual([]);
        await closeValues(page);
      }
      expect(wrapped).toEqual([]);
    });

    test(`a layer’s name as long as a person likes runs into nothing, in ${language}`, async ({
      page,
    }) => {
      const { column } = ui(page);
      await page.goto(path);
      await openWithPicker(page, [
        photo('other.png', 320, 400),
        photo(LONG_NAME, 640, 400),
      ]);
      const { layerId = '' } = await put(page, 'layer:shape', boxAt(0.1, 0.1));
      // Two things on it: the layer itself is what is selected.
      await put(page, 'layer:text', { text: 'Hi', position: 'free' }, layerId);
      await nameLong(page, layerId);
      const check = async (what: string) => {
        await settle(page);
        expect(await titleProblems(page), what).toEqual([]);
        expect(await wrappedLabels(page), what).toEqual([]);
        await expectNoCutText(page, what);
        await expectNoHorizontalOverflow(page);
      };
      await pickStep(page, layerId);
      await check('selected');
      await openValues(page);
      await expect(column.locator('header h2')).toHaveText(LONG_NAME);
      await check('its values');
      await column
        .getByRole('button', { name: /^(All features|모든 기능)$/ })
        .click();
      await expect(column.locator('header')).toContainText(LONG_NAME);
      await check('all features');
      await page.keyboard.press('Escape');
      await closeValues(page);
      for (const [key, tool] of [
        ['b', 'brush'],
        ['j', 'erase'],
      ]) {
        await page.keyboard.press(key);
        await expect(ui(page).selectionBar).toHaveAttribute('data-bar', tool);
        await check(tool);
        await page.keyboard.press('Escape');
      }
      await takePhotoTool(page, language === 'Korean' ? '자르기' : 'Crop');
      await check('crop');
    });
  }
}
