import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
} from '../fixtures';
import { keepLibrary, libraryOf } from './library';
import { hold, toPhotos } from './library-finger';

/*
 * What is done to many photos, by a finger (docs/build/items/N-26.md):
 * every press within reach, and nothing wider than the page.
 */

/** A folder kept up with, its photos edited since. */
const keepFolder = (page: Page) =>
  page.evaluate(
    async (name) => {
      const root = await navigator.storage.getDirectory();
      const library = await root.getDirectoryHandle('library', {
        create: true,
      });
      const file = await library.getFileHandle('published.json', {
        create: true,
      });
      const writing = await file.createWritable();
      await writing.write(
        JSON.stringify([
          {
            id: 'p1',
            folder: { id: 'save-folder:x', name },
            runs: [{ name: 'Web', settings: {} }],
            photos: ['kept-00009', 'kept-00008'].map((id) => ({
              id,
              at: 0,
              files: [],
            })),
          },
        ]),
      );
      await writing.close();
    },
    LONG_NAME.replace(/\.\w+$/, ''),
  );

/** Every button of it a finger can press: 44 px high; but the cross every dialog has, which Escape and a press outside do too. */
async function expectReach(page: Page, selector: string) {
  // As it stands once it has come in: it grows to its size meanwhile.
  await page
    .locator(selector)
    .first()
    .evaluate((opened) =>
      Promise.all(
        opened
          .getAnimations({ subtree: true })
          // Not one that never ends: what it waits on turns.
          .filter(({ effect }) =>
            Number.isFinite(effect?.getComputedTiming().activeDuration),
          )
          .map(({ finished }) => finished.then(() => true)),
      ),
    );
  const low = await page
    .locator(`${selector} button:not([data-slot="dialog-close"]):visible`)
    .evaluateAll((all) =>
      all.flatMap((each) => {
        const { height } = each.getBoundingClientRect();
        const own = each.closest('label')?.getBoundingClientRect().height ?? 0;
        return Math.max(height, own) < 43.5
          ? [
              `${each.textContent || each.getAttribute('aria-label')}: ${height}`,
            ]
          : [];
      }),
    );
  expect(low).toEqual([]);
}

const DIALOG = '[data-slot="dialog-content"]';

export async function manyByFinger(
  page: Page,
  {
    path = '/',
    words,
  }: { path?: string; words: Record<Word, string | RegExp> },
) {
  await page.goto(path);
  await keepLibrary(page, 10);
  await keepFolder(page);
  await page.reload();
  const { cell } = libraryOf(page);
  await expect(cell('kept-00009')).toBeAttached();
  await toPhotos(page);
  await hold(page, cell('kept-00009'));
  await cell('kept-00008').tap();
  const whole = async (what: string) => {
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, what);
    await expectReach(page, DIALOG);
  };
  const more = async (word: string | RegExp) => {
    await page.getByRole('button', { name: words.more }).tap();
    await page.getByRole('menuitem', { name: word }).tap();
  };

  await more(words.rename);
  await expect(page.locator(DIALOG)).toBeVisible();
  await whole('Rename');
  await page.keyboard.press('Escape');
  await expect(page.locator(DIALOG)).toHaveCount(0);

  await more(words.twice);
  await expect(page.locator(DIALOG).getByRole('status')).toContainText('2');
  await whole('Kept twice');
  await page.keyboard.press('Escape');
  await expect(page.locator(DIALOG)).toHaveCount(0);

  await more(words.little);
  const panel = page.locator('[data-little-panel]');
  await expect(panel).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'A little');
  await expectReach(page, '[data-little-panel]');
  await panel.getByRole('button', { name: words.close }).tap();
  await expect(panel).toHaveCount(0);

  await more(words.painter);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Painter');
  await page.getByRole('button', { name: words.done }).tap();

  await page.getByRole('button', { name: words.side }).tap();
  const folder = page
    .getByRole('navigation', { name: words.in })
    .locator('button[data-go]')
    .filter({ hasText: 'IMG2026' })
    .first();
  await folder.tap();
  await expect(page.locator(DIALOG).getByRole('status')).toContainText('2');
  await whole('Folder');
}

type Word =
  | 'more'
  | 'rename'
  | 'twice'
  | 'little'
  | 'painter'
  | 'close'
  | 'done'
  | 'side'
  | 'in';

export const ENGLISH: Record<Word, string | RegExp> = {
  more: 'More',
  rename: 'Rename…',
  twice: 'Find photos kept twice…',
  little: /^Change a little…/,
  painter: /^Painter/,
  close: 'Close',
  done: 'Put the painter away',
  side: 'Collections and keywords',
  in: 'What the photos are in',
};

export const KOREAN: Record<Word, string | RegExp> = {
  more: '더 보기',
  rename: '이름 바꾸기…',
  twice: '같은 사진 찾기…',
  little: /^조금씩 바꾸기…/,
  painter: /^칠하기/,
  close: '닫기',
  done: '칠하기 끝내기',
  side: '모음과 키워드',
  in: '사진이 들어 있는 곳',
};
