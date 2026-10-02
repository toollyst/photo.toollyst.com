import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, solidPhoto, test } from './fixtures';

/*
 * Photos the system asks the app to open: given at launch, chosen with
 * File › Open, double-clicked in Finder. They open like dropped ones.
 */

const RED: [number, number, number] = [200, 40, 40];

/** Writes test files to a folder, as photos on the disk. */
function onDisk(...files: { name: string; buffer: Buffer | string }[]) {
  const folder = mkdtempSync(join(tmpdir(), 'photo-open-'));
  return files.map(({ name, buffer }) => {
    const path = join(folder, name);
    writeFileSync(path, buffer);
    return path;
  });
}

const photoRows = (page: import('@playwright/test').Page) =>
  page
    .getByRole('region', { name: 'Photos', exact: true })
    .getByRole('listitem');

/** A 2-point identity .cube look, with red pulled down. */
const CUBE = [
  'LUT_3D_SIZE 2',
  '0 0 0',
  '0.5 0 0',
  '0 1 0',
  '0.5 1 0',
  '0 0 1',
  '0.5 0 1',
  '0 1 1',
  '0.5 1 1',
].join('\n');

test('a photo the app is opened with opens, even before the window is ready', async ({
  launch,
}) => {
  const [path] = onDisk(solidPhoto('from-finder.png', 80, 60, RED));
  // A first run, as from Finder: no reload.
  const { page } = await launch({ files: [path], firstRun: true });
  await expect(photoRows(page)).toHaveCount(1);
  await expect(photoRows(page)).toContainText('from-finder.png');
});

test('File › Open opens the photos chosen, and a .cube look goes on them', async ({
  launch,
}) => {
  const { app, page } = await launch();
  const paths = onDisk(
    solidPhoto('one.png', 80, 60, RED),
    solidPhoto('two.png', 80, 60, RED),
  );
  const chooseOnce = async (chosen: string[]) => {
    await app.evaluate(({ dialog }, files) => {
      dialog.showOpenDialog = (async () => ({
        canceled: false,
        filePaths: files,
      })) as typeof dialog.showOpenDialog;
    }, chosen);
    await app.evaluate(({ Menu }) =>
      Menu.getApplicationMenu()?.getMenuItemById('open-photos')?.click(),
    );
  };
  await chooseOnce(paths);
  await expect(photoRows(page)).toHaveCount(2);

  const [look] = onDisk({ name: 'cool.cube', buffer: CUBE });
  await chooseOnce([look]);
  await expect(
    page
      .getByRole('region', { name: 'Layers', exact: true })
      .getByRole('listitem'),
  ).toHaveCount(2);
});

test('photos double-clicked in Finder while the app runs open together', async ({
  launch,
}) => {
  const { app, page } = await launch();
  const paths = onDisk(
    solidPhoto('a.png', 80, 60, RED),
    solidPhoto('b.png', 80, 60, RED),
    { name: 'notes.txt', buffer: 'not a photo' },
  );
  await app.evaluate(({ app }, files) => {
    for (const path of files) {
      app.emit('open-file', { preventDefault() {} }, path);
    }
  }, paths);
  await expect(photoRows(page)).toHaveCount(2);
  // The last of them is the one that shows.
  await expect(
    page
      .getByRole('tablist', { name: 'Open photos' })
      .getByRole('tab', { selected: true }),
  ).toContainText('b.png');
});

test('File › New Canvas opens the New canvas dialog', async ({ launch }) => {
  const { app, page } = await launch();
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()?.getMenuItemById('new-canvas')?.click(),
  );
  await expect(page.getByRole('dialog', { name: 'New canvas' })).toBeVisible();
});
