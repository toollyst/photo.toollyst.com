import { expect, openWithPicker, photo, settle, test } from '../fixtures';

/*
 * How long the finder takes to open and to find as each letter is typed
 * (docs/build/items/S-90.md). Run by hand: `BENCH=1 … --project=bench`.
 */

test('the finder', async ({ page }) => {
  await page.goto('/ko');
  await openWithPicker(page, [photo('sea.png', 640, 400)]);
  await settle(page);
  const opened = () =>
    page.evaluate(
      () =>
        new Promise<number>((done) => {
          const at = performance.now();
          document.body.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'k',
              code: 'KeyK',
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            }),
          );
          const look = () =>
            document.querySelector('[role="option"]')
              ? requestAnimationFrame(() => done(performance.now() - at))
              : requestAnimationFrame(look);
          look();
        }),
    );
  console.log('open', Math.round(await opened()));
  await page.keyboard.press('Escape');
  console.log('again', Math.round(await opened()));
  const field = page.getByRole('combobox');
  await expect(field).toBeFocused();
  const typed = [
    'ㅂ',
    '바',
    '밝',
    '밝ㄱ',
    '밝기',
    '',
    'a',
    'co',
    'col',
    'color',
  ];
  const took = await field.evaluate(async (input, words) => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    const all: [string, number, number][] = [];
    for (const word of words) {
      const at = performance.now();
      set?.call(input, word);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const worked = performance.now() - at;
      await new Promise((done) =>
        requestAnimationFrame(() => setTimeout(done)),
      );
      all.push([word, Math.round(worked), Math.round(performance.now() - at)]);
    }
    return all;
  }, typed);
  console.log(JSON.stringify(took));
});
