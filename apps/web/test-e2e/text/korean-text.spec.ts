import { start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { blank } from '../selection/area-draw';
import { textValues } from './text-layout';
import { drawn, field, press, SIZE, texts, textThere, undo } from './typing';

/*
 * How a Korean text is set, by hand (docs/build/items/N-07.md): where its
 * lines break, the room beside Latin letters, the width of its marks.
 */

test.beforeEach(async ({ page }) => {
  await start(page);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
});

const PLACE = { x: 0.05, y: 0.05, width: 0.5, height: 0.8, rotation: 0 };
const korean = { fit: 'wrap', size: 8, placement: PLACE };

test('what a text can be set by shows with what is in it', async ({ page }) => {
  const { column } = ui(page);
  const part = column.locator('[data-text-east-asian]');
  await textThere(page, { ...korean, text: 'Only Latin here' });
  await expect(column.locator('[data-text-part]')).toBeVisible();
  await expect(part).toHaveCount(0);
  await textThere(page, { ...korean, text: '띄어쓰기로 나눕니다' });
  const breaks = part.getByRole('toolbar', { name: 'Korean line breaks' });
  const gap = part.getByRole('slider', { name: 'Between Korean and Latin' });
  const marks = part.getByRole('toolbar', { name: 'Full-width marks' });
  await expect(breaks).toBeVisible();
  await expect(gap).toHaveCount(0);
  await expect(marks).toHaveCount(0);
  await textThere(page, { ...korean, text: '「봄」의 색 10가지' });
  await expect(gap).toHaveCount(1);
  await expect(marks).toBeVisible();
});

test('lines break at any letter by one press and one Undo, and the marks and the room beside Latin by the keyboard', async ({
  page,
}) => {
  await textThere(page, { ...korean, text: '「봄」의 색 10가지를 골랐습니다' });
  const { column } = ui(page);
  const before = await undos(page);
  const letters = column.getByRole('button', {
    name: 'Any letter',
    exact: true,
  });
  await expect(letters).toHaveAttribute('aria-pressed', 'false');
  await letters.click();
  await expect(letters).toHaveAttribute('aria-pressed', 'true');
  expect((await textValues(page)).breaks).toBe('letters');
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect(letters).toHaveAttribute('aria-pressed', 'false');

  const gap = column.getByRole('slider', { name: 'Between Korean and Latin' });
  await gap.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await textValues(page)).latinGap).toBe(11);
  const half = column.getByRole('button', { name: 'All half', exact: true });
  await half.focus();
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await textValues(page)).wideMarks)
    .toBe('half');
});

test('only the paragraphs of the letters picked are set', async ({ page }) => {
  await textThere(page, {
    ...korean,
    text: '첫 문단입니다\n둘째 문단입니다',
  });
  await drawn(page);
  await page.keyboard.press('t');
  // In the second line, 8% of 800 px a letter.
  await press(page, [100, 150]);
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Shift+ArrowRight');
  await ui(page)
    .column.getByRole('button', { name: 'Any letter', exact: true })
    .click();
  await expect
    .poll(async () => (await texts(page))[0].runs)
    .toEqual([{ start: 8, end: 16, breaks: 'letters' }]);
  expect((await textValues(page)).breaks ?? 'words').toBe('words');
  // The keyboard is in the text still.
  await expect(field(page)).toBeFocused();
});

test('turned vertical, numbers of two digits stand in the column', async ({
  page,
}) => {
  await textThere(page, { ...korean, text: '2026년 12월' });
  await ui(page)
    .column.getByRole('button', { name: 'Vertical type', exact: true })
    .click();
  await expect
    .poll(async () => {
      const { orientation, acrossDigits } = await textValues(page);
      return [orientation, acrossDigits];
    })
    .toEqual(['vertical', 2]);
});
