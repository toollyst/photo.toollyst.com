import { expect, test } from '../fixtures';
import { importDrawn, libraryOf } from './library';

/*
 * Photos kept twice found by their pictures, and many renamed at once
 * (docs/build/items/N-26.md).
 */

test.use({ diskProfile: true });

test('copies smaller and packed again are found, a burst’s next shot is not, and the best of each stays', async ({
  page,
}) => {
  await page.goto('/');
  const library = libraryOf(page);
  await page.evaluate(async () => {
    const draw = (width: number, moved: number, seed: number) => {
      const canvas = new OffscreenCanvas(width, (width * 2) / 3);
      const c = canvas.getContext('2d');
      if (!c) throw new Error('no canvas');
      c.scale(width / 900, width / 900);
      c.fillStyle = `hsl(${seed * 60} 40% 70%)`;
      c.fillRect(0, 0, 900, 600);
      for (let i = 0; i < 40; i++) {
        const at = (i * 7919 * (seed + 1)) % 1000;
        c.fillStyle = `hsl(${at} 60% ${20 + (at % 60)}%)`;
        c.fillRect(
          (at * 31) % 850,
          (at * 17) % 560,
          40 + (at % 90),
          30 + (at % 70),
        );
      }
      // Someone walking by.
      c.fillStyle = '#111';
      c.fillRect(400 + moved, 250, 40, 150);
      return canvas;
    };
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('mine', { create: true });
    const files: [string, number, number, number, number][] = [
      ['whole.jpg', 1500, 0, 0, 0.95],
      ['small.jpg', 600, 0, 0, 0.6],
      ['next.jpg', 1500, 60, 0, 0.95],
      ['other.jpg', 1500, 0, 1, 0.95],
    ];
    for (const [name, width, moved, seed, quality] of files) {
      const blob = await draw(width, moved, seed).convertToBlob({
        type: 'image/jpeg',
        quality,
      });
      const file = await folder.getFileHandle(name, { create: true });
      const writing = await file.createWritable();
      await writing.write(blob);
      await writing.close();
    }
  });
  await importDrawn(page, []);
  await expect(library.cells).toHaveCount(4);
  const pickAll = async () => {
    await library.cells.first().locator('[data-photo-press]').focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.getByRole('button', { name: 'More' }).click();
  };
  await pickAll();
  await page.getByRole('menuitem', { name: 'Find photos kept twice…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Photos kept twice' });
  await expect(
    dialog.getByText('1 photo is kept twice or more.'),
  ).toBeVisible();
  // The small one goes, unless the person says otherwise.
  const keep = (name: string) =>
    dialog.getByRole('checkbox', { name: `Keep ${name}` });
  await expect(keep('whole.jpg')).toBeChecked();
  await expect(keep('small.jpg')).not.toBeChecked();
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  await keep('whole.jpg').click();
  // None stays: none goes.
  await expect(
    dialog.getByRole('button', { name: 'Flag 0 as rejected' }),
  ).toBeDisabled();
  await keep('whole.jpg').click();
  await dialog.getByRole('button', { name: 'Flag 1 as rejected' }).click();
  await expect(library.press('small.jpg')).toHaveAccessibleName(/Rejected/);
  await expect(library.press('next.jpg')).not.toHaveAccessibleName(/Rejected/);
});

test('many photos are named at once, each seen before it is, and named back', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, [
    { name: 'a.jpg', width: 300, height: 200 },
    { name: 'b.jpg', width: 300, height: 200 },
    { name: 'c.png', width: 300, height: 200 },
  ]);
  const library = libraryOf(page);
  await library.cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  const before = await library.cells
    .locator('[data-photo-press]')
    .evaluateAll((all) =>
      all.map((each) => each.getAttribute('aria-label')?.split(',')[0]),
    );
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename 3 photos' });
  const field = dialog.getByRole('textbox', { name: 'New name' });
  await field.fill('Jeju-');
  await dialog.getByRole('button', { name: 'Number' }).click();
  await expect(field).toHaveValue('Jeju-{n:3}');
  const after = before.map(
    (name, n) => `Jeju-00${n + 1}${name?.slice(name.lastIndexOf('.'))}`,
  );
  const list = dialog.getByRole('list', { name: 'What they will be called' });
  for (const name of after) await expect(list).toContainText(name);
  await dialog.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByText('3 photos renamed')).toBeVisible();
  for (const name of after) await expect(library.press(name)).toBeVisible();
  // It is kept.
  await page.reload();
  for (const name of after) await expect(library.press(name)).toBeVisible();
});
