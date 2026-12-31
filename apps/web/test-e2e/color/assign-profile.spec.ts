import { RGB_SPACES, withIcc, writeIcc } from '@photo/engine/testing';
import { start } from '../engine/agent';
import { expect, openWithPicker, settle, test } from '../fixtures';
import { openValues } from '../screens/column';
import { drawnColor, FILE, NUMBERS, profileAssigned } from './assign-profile';

profileAssigned(
  'a photo with no profile is taken for Adobe RGB, in the column, one undo, and back',
  {
    words: { more: 'More', open: 'Color profile…' },
    press: (on) => on.click(),
    role: 'menuitem',
  },
);

/** What those numbers of Adobe RGB (1998) are in sRGB, by the matrices both are published with. */
function published([r, g, b]: readonly number[]) {
  const [R, G, B] = [r, g, b].map((v) => (v / 255) ** (563 / 256));
  const [X, Y, Z] = [
    0.57667 * R + 0.18556 * G + 0.18823 * B,
    0.29734 * R + 0.62736 * G + 0.07529 * B,
    0.02703 * R + 0.07069 * G + 0.99134 * B,
  ];
  return [
    3.24045 * X - 1.53714 * Y - 0.49853 * Z,
    -0.96927 * X + 1.87601 * Y + 0.04156 * Z,
    0.05564 * X - 0.20403 * Y + 1.05723 * Z,
  ].map((v) => {
    const kept = Math.min(1, Math.max(0, v));
    return (
      255 *
      (kept <= 0.0031308 ? 12.92 * kept : 1.055 * kept ** (1 / 2.4) - 0.055)
    );
  });
}

test('its colors are Adobe RGB’s, to a level; one that says Adobe RGB and is sRGB’s has its own numbers back', async ({
  page,
}) => {
  await start(page);
  await openWithPicker(page, [FILE]);
  await settle(page);
  const choose = async (value: string) => {
    await page.getByRole('button', { name: 'More' }).last().click();
    await page.getByRole('menuitem', { name: 'Color profile…' }).click();
    const column = await openValues(page);
    await column.locator(`[data-profile="${value}"]`).click();
    return column;
  };
  await choose('adobe-rgb');
  const want = published(NUMBERS);
  await expect
    .poll(async () =>
      Math.max(
        ...(await drawnColor(page)).map((v, i) => Math.abs(v - want[i])),
      ),
    )
    .toBeLessThan(1.01);

  // The same numbers in a file that says they are Adobe RGB's, wrongly.
  const spec = RGB_SPACES['adobe-rgb'];
  await page.goBack();
  await openWithPicker(page, [
    {
      ...FILE,
      name: 'wrong.png',
      buffer: Buffer.from(
        withIcc(
          new Uint8Array(FILE.buffer),
          'image/png',
          writeIcc(spec),
          spec.name,
        ),
      ),
    },
  ]);
  await settle(page);
  const column = await choose('srgb');
  await expect(column).toContainText(spec.name);
  await expect
    .poll(async () =>
      Math.max(
        ...(await drawnColor(page)).map((v, i) => Math.abs(v - NUMBERS[i])),
      ),
    )
    .toBeLessThan(1.01);
});
