import type { Page } from '@playwright/test';
import { MOD } from '../design/pen';
import { addLayer, call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
} from '../fixtures';
import { undos } from '../masks/mask';
import type { XY } from '../selection/area-draw';
import {
  at,
  caret,
  caretAt,
  drawn,
  field,
  picked,
  press,
  redIn,
  said,
  textOn,
  texts,
  textThere,
  undo,
} from './typing';

/*
 * Texts typed in on the photo by hand (docs/build/items/S-60.md).
 */

test.beforeEach(async ({ page }) => {
  await start(page);
});

/** How big the letters are, as the column says while nobody types. */
const sizeSaid = (page: Page) =>
  ui(page)
    .column.getByRole('spinbutton', { name: 'Size', exact: true })
    .first()
    .inputValue()
    .then(Number);

test('a press puts a text there, what is typed shows, and a press beside it ends', async ({
  page,
}) => {
  await textOn(page);
  const before = await undos(page);
  await press(page, [300, 200]);
  await expect(field(page)).toBeFocused();
  // The caret is where it was pressed.
  const [x, y] = await at(page, [300, 200]);
  const first = await caret(page);
  expect(first?.x).toBeCloseTo(x, -1);
  expect((first?.y ?? 0) + (first?.height ?? 0) / 2).toBeCloseTo(y, -1);
  await page.keyboard.type('Hello there');
  await expect.poll(() => said(page)).toEqual(['Hello there']);
  await expect.poll(() => caretAt(page)).toBe(11);
  // The caret went with the letters, wider once their font has come.
  await expect
    .poll(async () => (await caret(page))?.x ?? 0)
    .toBeGreaterThan(x + 100);
  // A key of the editor's is a letter here.
  await page.keyboard.type(' vb');
  await expect.poll(() => said(page)).toEqual(['Hello there vb']);
  await press(page, [1000, 700]);
  await expect(field(page)).toHaveCount(0);
  expect(await said(page)).toEqual(['Hello there vb']);
  await expect(ui(page).selectionBar).toHaveAttribute('data-bar', 'text');
  // All of it is one Undo: put there and typed.
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect.poll(() => said(page)).toEqual([]);
});

test('a drag draws the box its lines break in', async ({ page }) => {
  await textOn(page);
  await page.mouse.move(...(await at(page, [200, 200])));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, [600, 500])), { steps: 5 });
  await page.mouse.up();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('one two three four five six seven eight nine ten');
  await expect.poll(async () => (await texts(page))[0].text.length).toBe(48);
  const [{ values }] = await texts(page);
  expect(values.fit).toBe('wrap');
  const box = values.placement as { x: number; width: number };
  expect(box.x * 1200).toBeCloseTo(200, 0);
  expect(box.width * 1200).toBeCloseTo(400, 0);
  // It broke: the caret is lines down.
  const [, top] = await at(page, [200, 200]);
  await expect
    .poll(async () => {
      const now = await caret(page);
      return now ? (now.y - top) / now.height : 0;
    })
    .toBeGreaterThan(0.9);
});

test('nothing typed leaves nothing, not even an Undo', async ({ page }) => {
  await textOn(page);
  const before = await undos(page);
  await press(page, [300, 200]);
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveCount(0);
  await expect.poll(() => said(page)).toEqual([]);
  expect(await undos(page)).toBe(before);
  // A text there was that is emptied goes too, and comes back with an Undo.
  const id = await textThere(page, {
    text: 'Gone',
    placement: { x: 0.2, y: 0.2, width: 0.3, height: 0.1, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id });
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
  expect(await picked(page)).toBe('0-4');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect.poll(() => said(page)).toEqual([]);
  await undo(page);
  await undo(page);
  await expect.poll(() => said(page)).toEqual(['Gone']);
});

test('letters are picked: a press, a word, a line, ⇧, the arrows and a drag', async ({
  page,
}) => {
  await textOn(page);
  await press(page, [300, 200]);
  await page.keyboard.type('red green blue\nsecond line');
  await drawn(page);
  await page.keyboard.press(`${MOD}+a`);
  await expect.poll(() => picked(page)).toBe('0-26');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => caretAt(page)).toBe(0);
  const line = async (index: number) => {
    // The caret's own place, by the keys.
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.press('ArrowLeft');
    for (let i = 0; i < index; i++) await page.keyboard.press('ArrowRight');
    await expect.poll(() => caretAt(page)).toBe(index);
    const own = await caret(page);
    if (!own) throw new Error('no caret');
    return [own.x + own.width / 2, own.y + own.height / 2] as const;
  };
  const inGreen = await line(6);
  const inBlue = await line(12);
  const second = await line(18);
  await page.mouse.click(...inGreen);
  await expect.poll(() => caretAt(page)).toBe(6);
  await page.mouse.click(...inBlue, { clickCount: 2 });
  await expect.poll(() => picked(page)).toBe('10-14');
  await page.mouse.click(...second, { clickCount: 3 });
  await expect.poll(() => picked(page)).toBe('15-26');
  await page.waitForTimeout(500);
  await page.mouse.click(...inGreen);
  await page.keyboard.down('Shift');
  await page.mouse.click(...inBlue);
  await page.keyboard.up('Shift');
  await expect.poll(() => picked(page)).toBe('6-12');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => caretAt(page)).toBe(12);
  await page.keyboard.press('Home');
  await expect.poll(() => caretAt(page)).toBe(0);
  await page.keyboard.press('Shift+End');
  await expect.poll(() => picked(page)).toBe('0-14');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => caretAt(page)).toBeGreaterThan(20);
  await page.keyboard.press('ArrowUp');
  // Down and up again is where it was.
  await expect.poll(() => caretAt(page)).toBe(14);
  await page.waitForTimeout(500);
  await page.mouse.move(...inGreen);
  await page.mouse.down();
  await page.mouse.move(...second, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => picked(page)).toBe('6-18');
  // Typed over, they are gone.
  await page.keyboard.type('X');
  await expect.poll(() => said(page)).toEqual(['red grXond line']);
});

test('what is typed without a stop is one Undo, taken back is another', async ({
  page,
}) => {
  await textOn(page);
  await press(page, [300, 200]);
  await page.keyboard.type('first');
  await page.waitForTimeout(1400);
  await page.keyboard.type(' second');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  await expect.poll(() => said(page)).toEqual(['first sec']);
  await undo(page);
  await expect.poll(() => said(page)).toEqual(['first second']);
  // The hand is in the text still, where the words came back.
  await expect(field(page)).toBeFocused();
  await expect.poll(() => caretAt(page)).toBe(12);
  await undo(page);
  await expect.poll(() => said(page)).toEqual(['first']);
  await page.keyboard.press(`Shift+${MOD}+z`);
  await expect.poll(() => said(page)).toEqual(['first second']);
  await page.keyboard.type('!');
  await expect.poll(() => said(page)).toEqual(['first second!']);
});

test('what is typed keeps the size of the letters that are there, and a style is on those picked', async ({
  page,
}) => {
  await textOn(page);
  await page.keyboard.press('Escape');
  const id = await textThere(page, {
    text: 'Big sale',
    fit: 'fill',
    placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.2, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id });
  await drawn(page);
  const size = await sizeSaid(page);
  // Pressed twice with nothing in hand, the word under it is picked.
  await press(page, [500, 320], 2);
  await expect(field(page)).toBeFocused();
  await expect.poll(() => picked(page)).toBe('0-3');
  await page.keyboard.press('End');
  await page.keyboard.type(' today only');
  await expect.poll(() => said(page)).toEqual(['Big sale today only']);
  await page.keyboard.press('Escape');
  await expect.poll(() => sizeSaid(page)).toBeCloseTo(size, 0);
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Home');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => picked(page)).toBe('0-3');
  const { column } = ui(page);
  await expect(column.locator('[data-letters-of]')).toHaveText(
    'For the 3 letters picked',
  );
  await column.getByRole('button', { name: 'Italic' }).click();
  await column
    .getByRole('button', { name: /^Color #/ })
    .first()
    .click();
  await expect
    .poll(async () => (await texts(page))[0].runs)
    .toMatchObject([{ start: 0, end: 3, italic: true }]);
  expect(Object.keys((await texts(page))[0].runs[0])).toContain('color');
  // The keyboard is in the text yet.
  await expect(field(page)).toBeFocused();
  await page.keyboard.press(`${MOD}+u`);
  await expect
    .poll(async () => (await texts(page))[0].runs[0].underline)
    .toBe(true);
  await page.keyboard.press(`Shift+${MOD}+>`);
  await expect
    .poll(async () => (await texts(page))[0].runs[0].scale)
    .toBeCloseTo(110, 0);
  // Nothing picked, a key is for what is typed next, a button for all of it.
  await page.keyboard.press('End');
  const of = column.locator('[data-letters-of]');
  await expect(of).toHaveText('For all of the text');
  await page.keyboard.press(`${MOD}+i`);
  await expect(of).toHaveText('For what you type next');
  await page.keyboard.type('!!');
  await expect
    .poll(async () => (await texts(page))[0].runs.at(-1))
    .toMatchObject({ start: 19, end: 21, italic: true });
  await page.keyboard.press('ArrowLeft');
  await expect(of).toHaveText('For all of the text');
  await column.getByRole('button', { name: 'Underline' }).click();
  await expect
    .poll(async () =>
      (await texts(page))[0].runs.every(({ underline }) => underline),
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  // Of several sizes, it is the text's own that shows, and is set.
  expect(await sizeSaid(page)).toBeCloseTo(size, 0);
  const sizes = column.getByRole('spinbutton', { name: 'Size', exact: true });
  await sizes.first().fill('60');
  await page.keyboard.press('Enter');
  await expect.poll(() => sizeSaid(page)).toBeCloseTo(60, 0);
  expect((await texts(page))[0].runs[0].scale).toBeCloseTo(110, 0);
});

test('Korean and Japanese are composed on the photo, the caret by their letters', async ({
  page,
}) => {
  await textOn(page);
  await press(page, [300, 200]);
  await expect(field(page)).toBeFocused();
  const keys = await page.context().newCDPSession(page);
  const compose = (text: string) =>
    keys.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  await compose('ㅎ');
  await compose('하');
  await compose('한');
  await expect.poll(() => said(page)).toEqual(['한']);
  await expect(page.locator('[data-composing]')).toBeAttached();
  await expect.poll(() => caretAt(page)).toBe(1);
  await keys.send('Input.insertText', { text: '한' });
  await expect(page.locator('[data-composing]')).toHaveCount(0);
  await compose('ㄱ');
  await compose('글');
  await keys.send('Input.insertText', { text: '글' });
  await expect.poll(() => said(page)).toEqual(['한글']);
  // In the middle of a word too.
  await page.keyboard.press('ArrowLeft');
  await compose('ㅇ');
  await compose('은');
  await expect.poll(() => said(page)).toEqual(['한은글']);
  await expect.poll(() => caretAt(page)).toBe(2);
  await keys.send('Input.insertText', { text: '은' });
  await page.keyboard.press('End');
  // Kana, turned into kanji.
  await compose('とう');
  await compose('とうきょう');
  await compose('東京');
  await expect.poll(() => said(page)).toEqual(['한은글東京']);
  await keys.send('Input.insertText', { text: '東京' });
  await expect.poll(() => said(page)).toEqual(['한은글東京']);
  await expect.poll(() => caretAt(page)).toBe(5);
  // Called off, nothing of it is left.
  await compose('あい');
  await expect.poll(() => said(page)).toEqual(['한은글東京あい']);
  await compose('');
  await expect.poll(() => said(page)).toEqual(['한은글東京']);
  await expect(field(page)).toBeFocused();
});

/** A text set every way a line can run, its letter `red` alone red. */
const WAYS: Record<string, { red: number; values: object }> = {
  'up and down': {
    red: 6,
    values: {
      text: '세로로쓴글자들이\n두줄',
      orientation: 'vertical',
      placement: { x: 0.35, y: 0.1, width: 0.2, height: 0.8, rotation: 0 },
    },
  },
  turned: {
    red: 5,
    values: {
      text: 'WMWMWMWM',
      placement: { x: 0.2, y: 0.4, width: 0.6, height: 0.2, rotation: 35 },
    },
  },
  bent: {
    red: 6,
    values: {
      text: 'WMWMWMWM',
      warp: 'arc',
      warpBend: 60,
      placement: { x: 0.2, y: 0.4, width: 0.6, height: 0.2, rotation: 0 },
    },
  },
  'in columns': {
    red: 50,
    values: {
      text: `${'WWWW MMMM '.repeat(8)}`,
      fit: 'wrap',
      areaColumns: 2,
      size: 8,
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.6, rotation: 0 },
    },
  },
};
for (const [name, { red, values }] of Object.entries(WAYS)) {
  test(`${name}, a press on a letter puts the caret by it`, async ({
    page,
  }) => {
    await textOn(page);
    await page.keyboard.press('Escape');
    const id = await textThere(page, {
      ...values,
      runs: [{ start: red, end: red + 1, color: '#ff0000' }],
    });
    await call(page, 'select', { photoId: null, id });
    await drawn(page);
    // Where its ink is in the picture itself.
    const ink = await redIn(page);
    const middle: XY = [ink.x, ink.y];
    await page.keyboard.press('t');
    await press(page, middle);
    await expect(field(page)).toBeFocused();
    const now = await caretAt(page);
    expect([red, red + 1]).toContain(now);
    // And its line is along the letter, not somewhere else.
    const own = await caret(page);
    if (!own) throw new Error('no caret');
    const [x, y] = await at(page, middle);
    const far = Math.hypot(
      own.x + own.width / 2 - x,
      own.y + own.height / 2 - y,
    );
    const [[l, t], [r, b]] = [
      await at(page, [ink.left, ink.top]),
      await at(page, [ink.right, ink.bottom]),
    ];
    expect(far).toBeLessThan(Math.hypot(r - l, b - t));
    // The arrows go on from there along the line.
    const on = name === 'up and down' ? 'ArrowDown' : 'ArrowRight';
    await page.keyboard.press(on);
    await expect.poll(() => caretAt(page)).toBe((now ?? 0) + 1);
  });
}

test('a new text is black on what is light and white on what is dark', async ({
  page,
}) => {
  await textOn(page);
  await page.keyboard.press('Escape');
  await addLayer(page, 'layer:shape', {
    fill: '#101010',
    placement: { x: 0, y: 0.5, width: 1, height: 0.5, rotation: 0 },
  });
  await addLayer(page, 'layer:shape', {
    fill: '#f4f4f4',
    placement: { x: 0, y: 0, width: 1, height: 0.5, rotation: 0 },
  });
  await drawn(page);
  const ink = async (index: number) => (await texts(page))[index]?.values.color;
  await page.keyboard.press('t');
  // At once, before the photo's own pixels are read.
  await press(page, [200, 200]);
  await page.keyboard.type('Light');
  await expect.poll(() => ink(0)).toBe('#000000');
  await press(page, [1000, 650]);
  await page.keyboard.press('t');
  await press(page, [200, 600]);
  await page.keyboard.type('Dark');
  await expect.poll(() => said(page)).toEqual(['Light', 'Dark']);
  await expect.poll(() => ink(1)).toBe('#ffffff');
  // One a hand chose is the next one's too.
  await page.keyboard.press(`${MOD}+a`);
  const hex = ui(page).column.getByRole('textbox', { name: 'Color hex' });
  await hex.fill('#ff8800');
  await page.keyboard.press('Enter');
  // The number, or the color, said: the keyboard is in the text again.
  await expect(field(page)).toBeFocused();
  await expect.poll(() => ink(1)).toBe('#ff8800');
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await press(page, [200, 100]);
  await page.keyboard.type('Next');
  await expect.poll(() => ink(2)).toBe('#ff8800');
});

test('the keyboard alone: into a text, and out', async ({ page }) => {
  await textOn(page);
  await page.keyboard.press('Enter');
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAccessibleName('Text on the photo');
  // The words that wait there are picked: the first letter takes their place.
  await page.keyboard.type('Mine');
  await expect.poll(() => said(page)).toEqual(['Mine']);
  await page.keyboard.press(`${MOD}+Enter`);
  await expect(field(page)).toHaveCount(0);
  // With it selected, T and Enter type in it, not in another.
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  await expect.poll(() => picked(page)).toBe('0-4');
  await page.keyboard.press('Escape');
  expect(await said(page)).toEqual(['Mine']);
});

test('a text pasted goes in as it is, a picture on the photo', async ({
  page,
}) => {
  await textOn(page);
  await press(page, [300, 200]);
  await expect(field(page)).toBeFocused();
  await field(page).evaluate((own) => {
    const data = new DataTransfer();
    data.setData('text/plain', 'two\r\nlines');
    own.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect.poll(() => said(page)).toEqual(['two\nlines']);
  await expect.poll(() => caretAt(page)).toBe(9);
  await expect(field(page)).toHaveValue('two\nlines');
});

test('the photo and the column stay where they are while a text is typed', async ({
  page,
}) => {
  await textOn(page);
  const { stage, column } = ui(page);
  const before = [await stage.boundingBox(), await column.boundingBox()];
  await press(page, [300, 200]);
  await page.keyboard.type('Letters');
  await page.keyboard.press('Tab');
  await page.keyboard.type('and a tab');
  await settle(page);
  expect([await stage.boundingBox(), await column.boundingBox()]).toEqual(
    before,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'typing');
});
