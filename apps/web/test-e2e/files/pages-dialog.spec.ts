import type { Page } from '@playwright/test';
import { loudness, toneWav } from '../engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openPhotoCount,
  stubMedia,
  test,
} from '../fixtures';
import { hidePhoto, importDrawn, libraryOf } from '../home/library';
import { apart, isAsShown, smallOf } from '../screens/small-pictures';

/*
 * Photos made into pages (docs/build/items/S-46.md): a print, a book, a
 * slideshow, a web gallery, a picture before and after. What the dialog
 * shows is what the files are, and what the hand moves is where it goes.
 * The photos are imported and never opened: pages take them as they are.
 */

// The files imported are found again when a page is drawn of them.
test.use({ diskProfile: true });

/** No folder to write in: what is saved is a download. */
const toDownloads = (page: Page) =>
  page.addInitScript(() => {
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });

const COLORS = ['#c83c3c', '#3c8cc8', '#50a050', '#c8a03c', '#7850b4'];

const drawn = (count: number, size = { width: 900, height: 600 }) =>
  Array.from({ length: count }, (_, i) => ({
    name: `photo-${i}.png`,
    color: COLORS[i % COLORS.length],
    ...size,
  }));

const dialogOf = (page: Page) => {
  const dialog = page.locator('[data-slot="dialog-content"][data-open]');
  return {
    dialog,
    stage: dialog.locator('[data-pages-stage]'),
    slots: dialog.locator('[data-page-slot]'),
    pages: dialog.locator('[data-page-thumb]'),
    kind: (name: string) =>
      dialog
        .getByRole('group', { name: 'What they are made into' })
        .getByRole('button', { name, exact: true })
        .click(),
    template: (name: string) =>
      dialog.getByRole('button', { name, exact: true }).click(),
    ready: () =>
      expect(dialog.locator('[data-pages-stage]')).toHaveAttribute(
        'aria-busy',
        'false',
        { timeout: 30_000 },
      ),
    choose: async (what: string, option: string) => {
      await dialog.getByRole('combobox', { name: what, exact: true }).click();
      await page.getByRole('option', { name: option, exact: true }).click();
    },
    number: async (what: string, value: number) => {
      const box = dialog.getByRole('spinbutton', { name: what, exact: true });
      await box.fill(String(value));
      await box.blur();
    },
  };
};

/** Every photo of Home picked, and the dialog open for them. */
async function asked(page: Page) {
  await libraryOf(page).cells.first().locator('[data-photo-press]').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+p');
  const made = dialogOf(page);
  await expect(made.dialog).toBeVisible();
  return made;
}

/** What a press downloads. */
async function saved(page: Page, label: string | RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page
      .locator('[data-slot="dialog-content"][data-open]')
      .getByRole('button', { name: label })
      .click(),
  ]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return { name: download.suggestedFilename(), bytes: Buffer.concat(chunks) };
}

/** The JPEGs in a PDF of ours, a page each. */
function jpegsOf(pdf: Buffer): Buffer[] {
  const found: Buffer[] = [];
  const mark = /\/Filter \/DCTDecode[^>]*\/Length (\d+) >>\nstream\n/g;
  const text = pdf.toString('latin1');
  for (const match of text.matchAll(mark)) {
    const at = (match.index ?? 0) + match[0].length;
    found.push(pdf.subarray(at, at + Number(match[1])));
  }
  return found;
}

const boxesOf = (pdf: Buffer, name: string) =>
  [
    ...pdf
      .toString('latin1')
      .matchAll(new RegExp(`/${name} \\[([\\d. ]+)\\]`, 'g')),
  ].map(([, box]) => box.split(' ').map(Number));

const SHOWN = '[data-pages-stage] canvas';

test.beforeEach(({ page }) => stubMedia(page));

test('a contact sheet: what is shown is the PDF, in the order the hand and the keys put them', async ({
  page,
}) => {
  // Its page is drawn five times over, and once as it prints: 12 s alone.
  test.slow();
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(5));
  const made = await asked(page);
  await expect(made.pages).toHaveCount(5);
  await made.template('Contact sheet');
  await expect(made.slots).toHaveCount(5);
  await made.choose('Size', 'A4');
  await made.ready();

  const names = () =>
    made.slots.evaluateAll((all) =>
      all.map((each) => each.getAttribute('aria-label')),
    );
  const before = await names();
  // The first onto the third.
  const from = await made.slots.nth(0).boundingBox();
  const to = await made.slots.nth(2).boundingBox();
  if (!from || !to) throw new Error('no slots');
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 6 });
  await page.mouse.up();
  const nameOf = (label: string | null) => label?.split(',')[0];
  await expect
    .poll(async () => (await names()).map(nameOf))
    .toEqual([2, 1, 0, 3, 4].map((i) => nameOf(before[i])));
  // The last one place earlier, by the keys.
  await made.slots.nth(4).focus();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect
    .poll(async () => (await names()).map(nameOf))
    .toEqual([2, 1, 0, 4, 3].map((i) => nameOf(before[i])));

  await made.ready();
  const shown = await smallOf(page, SHOWN);
  const { name, bytes } = await saved(page, 'Save as a file…');
  expect(name).toBe('Print.pdf');
  // A4, in points.
  expect(boxesOf(bytes, 'MediaBox')).toEqual([[0, 0, 595.28, 841.89]]);
  const [sheet] = jpegsOf(bytes);
  await isAsShown(page, shown, sheet);
});

test('a photo across sheets to be put together: as many as its size takes', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(1));
  const made = await asked(page);
  await made.choose('Size', 'A4');
  await made.choose('Photos', 'Across sheets');
  await made.number('Put together, wide', 594);
  await made.number('Overlap', 10);
  // 184.6 mm of it on a sheet (12.7 mm of margins), 174.6 on: four; 396 down, 271.6: two.
  await expect(made.pages).toHaveCount(8);
  await made.dialog
    .getByRole('switch', { name: 'Turn the paper to use fewer' })
    .click();
  // Lying they would be three by three: it stays standing.
  await expect(made.pages).toHaveCount(8);
  await made.ready();
  const { bytes } = await saved(page, 'Save as a file…');
  expect(boxesOf(bytes, 'MediaBox')).toHaveLength(8);
});

test('it goes to the print dialog as large as the paper, a page a sheet', async ({
  page,
}) => {
  await toDownloads(page);
  await page.addInitScript(() => {
    // The system's dialog, held open till the test has seen what it would print.
    Object.assign(window, {
      print: () => {
        (window as unknown as { asked: boolean }).asked = true;
      },
    });
  });
  await page.goto('/');
  await importDrawn(page, drawn(3));
  const made = await asked(page);
  await made.choose('Size', '4×6');
  await made.dialog.getByRole('switch', { name: 'Lying' }).click();
  await made.ready();
  const shown = await smallOf(page, SHOWN);
  await made.dialog.getByRole('button', { name: 'Print…' }).click();
  await page.waitForFunction(
    () => (window as unknown as { asked?: boolean }).asked,
  );
  const first = await page
    .locator('[data-print-pages] img')
    .first()
    .evaluate(async (image) => {
      const bytes = new Uint8Array(
        await (await fetch((image as HTMLImageElement).src)).arrayBuffer(),
      );
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    });
  await isAsShown(page, shown, Buffer.from(first, 'base64'));
  const paper = await page.pdf({ preferCSSPageSize: true });
  const sheets = boxesOf(paper, 'MediaBox');
  expect(sheets).toHaveLength(3);
  for (const [, , width, height] of sheets) {
    expect(width).toBeCloseTo(432, 0);
    expect(height).toBeCloseTo(288, 0);
  }
  // Nothing of it stays once it is printed (afterprint, which a PDF gives too).
  await expect(page.locator('[data-print-pages]')).toHaveCount(0);
});

test('a book: a layout for one page, words near the cut told of, its cover apart, where it is cut in the file', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(5));
  const made = await asked(page);
  await made.kind('Book');
  await made.template('One a page');
  // The cover and four pages.
  await expect(made.pages).toHaveCount(5);
  await made.dialog.getByRole('option', { name: 'Page 1' }).click();
  await made.choose('Its photos', 'Three');
  await expect(made.pages).toHaveCount(3);
  await expect(made.slots).toHaveCount(3);

  await expect(made.dialog.getByRole('alert')).toHaveCount(0);
  await made.dialog
    .getByRole('textbox', { name: 'Words on this page' })
    .fill('Busan, in the rain');
  await made.number('Margins', 0.1);
  await expect(made.dialog.getByRole('alert')).toContainText('Page 1');
  await made.number('Margins', 0.6);
  await expect(made.dialog.getByRole('alert')).toHaveCount(0);

  await made.ready();
  const shown = await smallOf(page, SHOWN);
  await made.dialog
    .getByRole('switch', { name: 'Cover in its own file' })
    .click();
  const { name, bytes } = await saved(page, 'Save the book…');
  expect(name).toBe('Book.zip');
  const text = bytes.toString('latin1');
  expect(text).toContain('Cover.pdf');
  // 10 × 8 in with an eighth of an inch round it.
  const media = boxesOf(bytes, 'MediaBox');
  expect(media).toHaveLength(3);
  expect(media[0]).toEqual([0, 0, 738, 594]);
  expect(boxesOf(bytes, 'TrimBox')[0]).toEqual([9, 9, 729, 585]);
  const [, first] = jpegsOf(bytes);
  await isAsShown(page, shown, first);
});

test('a slideshow plays as its video does, and stops where it is stopped', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(3));
  const made = await asked(page);
  await made.kind('Slideshow');
  await made.template('Simple');
  await made.number('Each photo', 0.6);
  await made.number('Into the next', 0.4);
  await made.ready();
  const canvas = made.dialog.locator('[data-slideshow]');
  await made.dialog.getByRole('button', { name: 'Play' }).click();
  await expect(canvas).toHaveAttribute('data-slideshow', 'playing');
  // To its end, then back at the first.
  await expect(canvas).toHaveAttribute('data-slideshow', 'paused', {
    timeout: 15_000,
  });
  // Half way into the second: 0.6 + 0.2 seconds.
  const moment = made.dialog
    .getByRole('group', { name: 'Moment' })
    .getByRole('slider');
  await moment.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight');
  await made.ready();
  const shown = await smallOf(page, SHOWN, 48, 27);
  const { name, bytes } = await saved(page, 'Save the slideshow…');
  expect(name).toBe('Slideshow.mp4');
  const frame = await page.evaluate(async (data) => {
    const video = document.createElement('video');
    video.muted = true;
    video.src = URL.createObjectURL(
      new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
        type: 'video/mp4',
      }),
    );
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = reject;
    });
    const seconds = video.duration;
    video.currentTime = 0.801;
    await new Promise((resolve) => {
      video.onseeked = resolve;
    });
    const canvas = new OffscreenCanvas(48, 27);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.imageSmoothingQuality = 'high';
    context.drawImage(video, 0, 0, 48, 27);
    return {
      seconds,
      data: [...context.getImageData(0, 0, 48, 27).data],
    };
  }, bytes.toString('base64'));
  // Three slides and two fades.
  expect(frame.seconds).toBeCloseTo(3 * 0.6 + 2 * 0.4, 1);
  expect(apart(shown, frame.data).mean).toBeLessThan(8);
});

test('a gallery is walked in the dialog, and goes in a folder as it was seen', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle('Sites', {
          create: true,
        }),
    });
  });
  await page.goto('/');
  await importDrawn(page, drawn(3));
  const made = await asked(page);
  await made.kind('Web gallery');
  await made.dialog.getByRole('textbox', { name: 'Its title' }).fill('Busan');
  const frame = made.dialog.locator('iframe');
  const site = frame.contentFrame();
  await expect(site.getByRole('heading', { name: 'Busan' })).toBeVisible();
  await expect(site.locator('.grid img[src^="blob:"]')).toHaveCount(3);
  await site.locator('.grid a').nth(1).click();
  await expect(frame).toHaveAttribute('data-gallery-page', 'photos/002.html');
  await expect(site.locator('main img[src^="blob:"]')).toHaveCount(1);
  await site.locator('nav a').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(frame).toHaveAttribute('data-gallery-page', 'photos/003.html');
  await made.dialog.getByRole('button', { name: 'Save the gallery…' }).click();
  await expect(page.getByText('12 files are in Busan')).toBeVisible();
  const paths = await page.evaluate(async () => {
    const found: string[] = [];
    const walk = async (at: FileSystemDirectoryHandle, path: string) => {
      for await (const each of at.values()) {
        const place = `${path}/${each.name}`;
        if (each.kind === 'directory') {
          await walk(each as FileSystemDirectoryHandle, place);
        } else found.push(place);
      }
    };
    const root = await navigator.storage.getDirectory();
    await walk(await root.getDirectoryHandle('Sites'), '');
    return found.sort();
  });
  expect(paths).toEqual(
    [
      'gallery.js',
      'images/001.jpg',
      'images/002.jpg',
      'images/003.jpg',
      'index.html',
      'photos/001.html',
      'photos/002.html',
      'photos/003.html',
      'style.css',
      'thumbs/001.jpg',
      'thumbs/002.jpg',
      'thumbs/003.jpg',
    ]
      .map((path) => `/Busan/${path}`)
      .sort(),
  );
});

test('before and after in one picture: the same place of a cropped photo in both', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(1));
  await libraryOf(page).press('photo-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  for (const [toolId, values] of [
    ['layer:crop', { area: { x: 0.5, y: 0.5, width: 0.4, height: 0.4 } }],
    ['layer:adjust', { saturation: -100 }],
  ] as const) {
    const done = await callTool(page, 'add_layer', { toolId, values }, 'auto');
    expect(done.isError, done.text).toBeFalsy();
  }
  await page.keyboard.press('ControlOrMeta+p');
  const made = dialogOf(page);
  await made.kind('Before and after');
  await made.ready();
  // 360 × 240 each, and 1.5% of 240 between.
  await expect(made.dialog.getByText('724 × 240')).toBeVisible();
  const shown = await smallOf(page, SHOWN, 60, 20);
  const { name, bytes } = await saved(page, 'Save the pictures…');
  expect(name).toBe('photo-0-before-after.jpg');
  const file = await smallOf(page, bytes, 60, 20);
  expect(apart(shown, file).mean).toBeLessThan(4);
  const at = (x: number, y: number) => file.slice((y * 60 + x) * 4).slice(0, 3);
  const [red, green] = at(15, 5);
  expect(red - green).toBeGreaterThan(80);
  const [gray, same] = at(45, 5);
  expect(Math.abs(gray - same)).toBeLessThan(6);

  await page.keyboard.press('ControlOrMeta+p');
  // As it was made the last time.
  await made.template('One picture, parted');
  await expect(made.dialog.getByText('360 × 240')).toBeVisible();
  await made.ready();
  const parted = await smallOf(page, SHOWN, 60, 40);
  const left = parted.slice((10 * 60 + 15) * 4).slice(0, 3);
  const right = parted.slice((10 * 60 + 45) * 4).slice(0, 3);
  expect(left[0] - left[1]).toBeGreaterThan(80);
  expect(Math.abs(right[0] - right[1])).toBeLessThan(6);
});

test('before and after of a turned photo, one over the other: the same place in both', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(1));
  await libraryOf(page).press('photo-0.png').click();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  for (const [toolId, values] of [
    // Its left half, stood on its side: the black middle at an edge.
    ['layer:crop', { area: { x: 0, y: 0.1, width: 0.5, height: 0.8 } }],
    ['layer:transform', { rotate: 90 }],
  ] as const) {
    const done = await callTool(page, 'add_layer', { toolId, values }, 'auto');
    expect(done.isError, done.text).toBeFalsy();
  }
  await page.keyboard.press('ControlOrMeta+p');
  const made = dialogOf(page);
  await made.kind('Before and after');
  await made.template('One over the other');
  await made.dialog.getByRole('switch', { name: 'A word on each' }).click();
  // 480 × 450 each, and 1.5% of 450 between.
  await expect(made.dialog.getByText('480 × 907')).toBeVisible();
  await made.ready();
  const both = await smallOf(page, SHOWN, 96, 181);
  const { bytes } = await saved(page, 'Save the pictures…');
  expect(apart(both, await smallOf(page, bytes, 96, 181)).mean).toBeLessThan(4);
  // The two halves are one picture twice.
  const row = 96 * 4;
  const over = both.slice(2 * row, 88 * row);
  const under = both.slice(93 * row, 179 * row);
  expect(apart(over, under).mean).toBeLessThan(2);
});

test('music plays with the slides, as long as it is, and is in the video', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(3));
  const made = await asked(page);
  await made.kind('Slideshow');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    made.dialog.getByRole('button', { name: 'Pick music…' }).click(),
  ]);
  await chooser.setFiles({
    name: 'tone.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(toneWav(4, 0, 4), 'base64'),
  });
  await expect(made.dialog.getByText('tone.wav')).toBeVisible();
  await made.dialog
    .getByRole('switch', { name: 'As long as the music' })
    .click();
  await expect(made.dialog.getByText('0:00 / 0:04')).toBeVisible();
  await made.ready();
  await made.dialog.getByRole('button', { name: 'Play' }).click();
  const heard = () =>
    made.dialog.locator('audio').evaluate((sound: HTMLAudioElement) => ({
      at: sound.currentTime,
      plays: !sound.paused,
    }));
  // Asked often: it is four seconds long.
  await expect
    .poll(
      async () => {
        const { at, plays } = await heard();
        return plays && at > 0.5;
      },
      { intervals: [100] },
    )
    .toBe(true);
  await made.dialog.getByRole('button', { name: 'Pause' }).click();
  expect((await heard()).plays).toBe(false);
  // It stays where it was stopped.
  const moment = made.dialog
    .getByRole('group', { name: 'Moment' })
    .getByRole('slider');
  const stopped = Number(await moment.inputValue());
  expect(stopped).toBeGreaterThan(0.4);
  await page.waitForTimeout(300);
  expect(Number(await moment.inputValue())).toBe(stopped);

  const { bytes } = await saved(page, 'Save the slideshow…');
  expect(bytes.includes(Buffer.from('soun'))).toBe(true);
  const [playing] = await loudness(page, bytes.toString('base64'), [[1, 2]]);
  expect(playing).toBeGreaterThan(0.1);
});

test('one that can’t be read is told by its name, and making it stops where it is stopped', async ({
  page,
}) => {
  // Seven large pages before it, beside other tests.
  test.setTimeout(90_000);
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(12, { width: 3000, height: 2000 }));
  await hidePhoto(page, 'photo-7.png', true);
  const notice = (title: string) =>
    page.locator('[data-slot="toast"]').filter({ hasText: title });
  let made = await asked(page);
  await made.template('1 large with stroke');
  await made.dialog.getByRole('button', { name: 'Save as a file…' }).click();
  await expect(notice('Couldn’t make it')).toContainText(
    'photo-7.png: Its file isn’t where it was',
    { timeout: 60_000 },
  );

  await hidePhoto(page, 'photo-7.png', false);
  // The one that failed is gone before the next is looked for.
  await expect(notice('Making the pages…')).toHaveCount(0);
  let downloads = 0;
  page.on('download', () => downloads++);
  made = await asked(page);
  await made.dialog.getByRole('button', { name: 'Save as a file…' }).click();
  const busy = notice('Making the pages…');
  await expect(busy).toContainText(/[1-9]\d* of 12/, { timeout: 20_000 });
  await busy.getByRole('button', { name: 'Stop' }).click();
  await expect(busy).toBeHidden({ timeout: 2000 });
  await page.waitForTimeout(1500);
  expect(downloads).toBe(0);
});

test('templates are kept, called otherwise, deleted and brought back; the last settings are there after a reload', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(2));
  const made = await asked(page);
  await made.choose('Size', 'A5');
  await made.number('Rows', 2);
  await made.dialog
    .getByRole('button', { name: 'Keep as a template…' })
    .click();
  const naming = made.dialog.getByRole('textbox', { name: 'Template name' });
  await naming.fill('contact SHEET');
  await page.keyboard.press('Enter');
  await expect(made.dialog.getByRole('alert')).toContainText('already');
  await naming.fill('Two on A5');
  await page.keyboard.press('Enter');
  const own = made.dialog.getByRole('button', {
    name: 'Two on A5',
    exact: true,
  });
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await made.dialog.getByRole('button', { name: 'More for Two on A5' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(own).toHaveCount(0);
  await made.dialog.getByRole('button', { name: 'Undo' }).click();
  await expect(own).toBeVisible();
  await saved(page, 'Save as a file…');

  await page.reload();
  const again = await asked(page);
  await expect(
    again.dialog.getByRole('combobox', { name: 'Size', exact: true }),
  ).toContainText('A5');
  await expect(
    again.dialog.getByRole('button', { name: 'Two on A5', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('nothing is cut or pokes out: long names, narrow, dark, Korean', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await importDrawn(page, [
    { ...drawn(1)[0], name: `${LONG_NAME}.png` },
    drawn(2)[1],
  ]);
  const made = await asked(page);
  const kinds = [
    'Book',
    'Slideshow',
    'Web gallery',
    'Before and after',
    'Collage',
    'Print',
  ];
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [1280, 660]) {
      await page.setViewportSize({ width, height: 700 });
      for (const kind of kinds) {
        await made.kind(kind);
        await page.waitForTimeout(100);
        await expectNoHorizontalOverflow(page);
        await expectNoCutText(page, `${kind} at ${width}, ${scheme}`);
      }
    }
  }
  await page.goto('/ko');
  await page.setViewportSize({ width: 900, height: 700 });
  await page
    .getByRole('list', { name: '최근' })
    .locator('[data-photo-press]')
    .first()
    .focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+p');
  const korean = page.getByRole('group', { name: '만들 것' });
  for (const kind of [
    '인쇄',
    '책',
    '슬라이드쇼',
    '웹 갤러리',
    '전과 후',
    '콜라주',
  ]) {
    await korean.getByRole('button', { name: kind, exact: true }).click();
    await page.waitForTimeout(100);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, `${kind} in Korean`);
  }
});

test('a collage: what is shown is the file, a photo put elsewhere by the keys is there, and it opens as a new photo', async ({
  page,
}) => {
  await toDownloads(page);
  await page.goto('/');
  await importDrawn(page, drawn(5));
  const made = await asked(page);
  await made.kind('Collage');
  await expect(made.slots).toHaveCount(5);
  // Every photo whole, in rows that end together.
  const placed = await made.slots.evaluateAll((all) =>
    all.map((each) => {
      const { width, height, right } = each.getBoundingClientRect();
      return { shape: width / height, right: Math.round(right) };
    }),
  );
  for (const { shape } of placed) expect(shape).toBeCloseTo(1.5, 1);
  const ends = new Set(
    placed
      .filter(({ right }, i) => (placed[i + 1]?.right ?? 0) < right)
      .map(({ right }) => right),
  );
  expect(Math.max(...ends) - Math.min(...ends)).toBeLessThanOrEqual(2);

  const names = () =>
    made.slots.evaluateAll((all) =>
      all.map((each) => each.getAttribute('aria-label')?.split(',')[0]),
    );
  const before = await names();
  await made.slots.nth(0).focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(names).toEqual([1, 0, 2, 3, 4].map((i) => before[i]));
  await made.number('Corners', 20);
  await made.ready();
  const shown = await smallOf(page, SHOWN);
  const { name, bytes } = await saved(page, 'Save the collage…');
  expect(name).toBe('Collage.jpg');
  await isAsShown(page, shown, bytes);

  // A layout with fewer places makes several; the last stands with what is left.
  const again = await asked(page);
  await again.choose('How they lie', '2 × 2 grid');
  await expect(again.pages).toHaveCount(2);
  await again.choose('How they lie', 'Side by side');
  await expect(again.pages).toHaveCount(3);
  await again.choose('How they lie', 'Joined top to bottom');
  await expect(again.slots).toHaveCount(5);
  await again.dialog.getByRole('button', { name: 'As a new photo' }).click();
  await page
    .locator('[data-slot="toast"]')
    .filter({ hasText: 'Collage.png is a new photo' })
    .getByRole('button', { name: 'Open' })
    .click();
  await expect.poll(() => openPhotoCount(page)).toBe(1);
});
