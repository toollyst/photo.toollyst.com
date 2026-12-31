import { expect, type Page } from '@playwright/test';

import { expectNoCutText, expectNoHorizontalOverflow, test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { hold, toPhotos } from '../home/library-finger';

/** Every button of the dialog a finger's size, nothing cut or poking out. */
export async function isForFingers(
  page: Page,
  dialog: ReturnType<Page['locator']>,
) {
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the dialog by finger');
  const small = await dialog
    .locator('button:visible, [role=option]:visible')
    .evaluateAll((all) =>
      all
        .filter(
          (each) =>
            !each.matches(
              '[role=checkbox],[role=switch],[data-slot=dialog-close]',
            ),
        )
        .map((each) => ({
          name: each.getAttribute('aria-label') ?? each.textContent,
          height: each.getBoundingClientRect().height,
        }))
        .filter(({ height }) => height < 43),
    );
  expect(small).toEqual([]);
}

/** Two of three photos picked by a finger and the pages dialog from their menu, each kind looked at; a book is saved. */
export async function pagesByFinger(page: Page) {
  // A long way for one finger on a slow machine.
  test.setTimeout(120_000);
  // A device whose pages write in no folder.
  await page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });
  await page.goto('/');
  await importDrawn(
    page,
    [120, 90, 60].map((level, i) => ({
      name: `gray-${i}.png`,
      width: 640,
      height: 420,
      color: `rgb(${level} ${level} ${level})`,
    })),
  );
  const { press } = libraryOf(page);
  await toPhotos(page);
  await hold(page, press('gray-0.png'));
  await press('gray-1.png').tap();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Print, book, slideshow…' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Print, book, slideshow' });
  await expect(dialog).toBeVisible();
  for (const [kind, id] of [
    ['Print', 'print'],
    ['Slideshow', 'slideshow'],
    ['Web gallery', 'gallery'],
    ['Before and after', 'before-after'],
    ['Collage', 'collage'],
    ['Book', 'book'],
  ]) {
    await dialog.getByRole('button', { name: kind, exact: true }).tap();
    await expect(dialog.locator('[data-pages-view]')).toHaveAttribute(
      'data-pages-view',
      id,
    );
    if (id !== 'gallery') {
      await expect(dialog.locator('[data-pages-stage]')).toHaveAttribute(
        'aria-busy',
        'false',
        { timeout: 20_000 },
      );
    }
    await isForFingers(page, dialog);
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Save the book…' }).tap(),
  ]);
  expect(download.suggestedFilename()).toBe('Book.pdf');
}
