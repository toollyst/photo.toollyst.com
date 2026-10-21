import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  answerDialogs,
  clickMenu,
  expect,
  layerRows,
  photoName,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Files the system asks the app to open: given at launch, chosen with
 * File › Open, double-clicked in Finder. They open like dropped ones: the
 * last one in the editor, each one a work on Home's Recent.
 */

const RED: [number, number, number] = [200, 40, 40];

/** Writes test files to a folder, as files on the disk. */
function onDisk(...files: { name: string; buffer: Buffer | string }[]) {
  const folder = mkdtempSync(join(tmpdir(), 'photo-open-'));
  return files.map(({ name, buffer }) => {
    const path = join(folder, name);
    writeFileSync(path, buffer);
    return path;
  });
}

/** A one-page PDF of a red square, 150 × 100 points, as a drawing app writes it. */
function drawingPdf() {
  const content = '1 0 0 rg 20 20 60 60 re f';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 150 100] /Contents 4 0 R >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const at: number[] = [];
  for (const [index, body] of objects.entries()) {
    at.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of at)
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

/**
 * pdf.js and its worker from node_modules, in place of jsDelivr. As in the
 * app, whose pages are not on the web, the worker can't be started from
 * the CDN's address: it is served only to a fetch.
 */
async function standInPdfJs(
  app: import('@playwright/test').ElectronApplication,
) {
  const pdfjs = dirname(require.resolve('pdfjs-dist/package.json'));
  const library = readFileSync(join(pdfjs, 'build/pdf.js'), 'utf8');
  const worker = readFileSync(join(pdfjs, 'build/pdf.worker.min.js'), 'utf8');
  await app
    .context()
    .route('https://cdn.jsdelivr.net/npm/pdfjs-dist@*/**', (route) => {
      const isWorker = route.request().url().includes('pdf.worker');
      if (isWorker && route.request().resourceType() !== 'fetch') {
        return route.abort();
      }
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: isWorker
          ? worker
          : `const module = { exports: {} };\nconst exports = module.exports;\n${library}\nexport default module.exports;`,
      });
    });
}

/** Home's Recent, its cards named by the works' names. */
async function recentOnHome(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Toollyst Photo' }).click();
  return page.getByRole('list', { name: 'Recent' }).getByRole('button');
}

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

/** Chooses `files` in File › Open's dialog. */
async function chooseInFileOpen(
  app: import('@playwright/test').ElectronApplication,
  files: string[],
) {
  await answerDialogs(app, { open: files, save: null });
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()?.getMenuItemById('open-photos')?.click(),
  );
}

test('a photo the app is opened with opens, even before the window is ready', async ({
  launch,
}) => {
  const [path] = onDisk(solidPhoto('from-finder.png', 80, 60, RED));
  const { page } = await launch({ files: [path] });
  await expect(photoName(page)).toHaveText('from-finder.png');
  await expect(layerRows(page)).toHaveCount(1);
});

test('File › Open opens the photos chosen, and a .cube look goes on the one shown', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await chooseInFileOpen(
    app,
    onDisk(
      solidPhoto('one.png', 80, 60, RED),
      solidPhoto('two.png', 80, 60, RED),
    ),
  );
  await expect(photoName(page)).toHaveText('two.png');

  await chooseInFileOpen(app, onDisk({ name: 'cool.cube', buffer: CUBE }));
  await expect(layerRows(page)).toHaveCount(2);
  await expect(photoName(page)).toHaveText('two.png');

  const recent = await recentOnHome(page);
  await expect(recent).toHaveCount(2);
  await expect(recent.filter({ hasText: 'one.png' })).toHaveCount(1);
  await expect(recent.filter({ hasText: 'two.png' })).toHaveCount(1);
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
  // The last of them is the one that shows.
  await expect(photoName(page)).toHaveText('b.png');
  const recent = await recentOnHome(page);
  await expect(recent).toHaveCount(2);
  await expect(recent.filter({ hasText: 'a.png' })).toHaveCount(1);
  await expect(recent.filter({ hasText: 'notes.txt' })).toHaveCount(0);
});

test('a PDF chosen in File › Open opens as its drawing', async ({ launch }) => {
  const { app, page } = await launch();
  await standInPdfJs(app);
  await chooseInFileOpen(
    app,
    onDisk({ name: 'card.pdf', buffer: drawingPdf() }),
  );
  await expect(photoName(page)).toHaveText('card.png');
  // The page, and its square as a layer on it.
  await expect(layerRows(page)).toHaveCount(2);
});

test('File › New Canvas opens the New canvas dialog', async ({ launch }) => {
  const { app, page } = await launch();
  await clickMenu(app, 'File', 'New Canvas…');
  await expect(page.getByRole('dialog', { name: 'New canvas' })).toBeVisible();
});

test('Export › Project saves the photo with its layers where the person picks, and it opens again', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await chooseInFileOpen(app, onDisk(solidPhoto('look.png', 80, 60, RED)));
  await expect(photoName(page)).toHaveText('look.png');
  await chooseInFileOpen(app, onDisk({ name: 'cool.cube', buffer: CUBE }));
  await expect(layerRows(page)).toHaveCount(2);

  const file = join(
    mkdtempSync(join(tmpdir(), 'photo-project-')),
    'look.toollyst',
  );
  await answerDialogs(app, { open: null, save: file });
  await page.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('radio', { name: /^Project/ }).click();
  await panel.getByRole('button', { name: 'Save…' }).click();
  await expect(page.getByText('Project saved')).toBeVisible();
  expect(existsSync(file)).toBe(true);
  const project = JSON.parse(
    execFileSync('unzip', ['-p', file, 'project.json'], { encoding: 'utf8' }),
  );
  expect(project).toMatchObject({
    format: 'toollyst-photo-project',
    name: 'look.png',
  });

  // Opened as the system hands it over, it is the photo with its layers.
  const again = await launch({
    dataFolder: mkdtempSync(join(tmpdir(), 'photo-desktop-')),
    files: [file],
  });
  await expect(photoName(again.page)).toHaveText('look.png');
  await expect(layerRows(again.page)).toHaveCount(2);
});
