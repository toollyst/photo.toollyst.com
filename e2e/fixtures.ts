import { deflateSync } from 'node:zlib';

import {
  test as base,
  expect,
  type Locator,
  type Page,
} from '@playwright/test';

/* ---------- test images, generated so no binary fixtures are checked in ---------- */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Buffer) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A solid-color PNG with a diagonal stripe. */
export function makePng(width: number, height: number) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolor
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const stripe = Math.abs(x - y) < Math.max(2, width / 20);
      row.set(stripe ? [255, 255, 255] : [220, 120, 60], 1 + x * 3);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export type TestFile = { name: string; mimeType: string; buffer: Buffer };

export const photo = (
  name = 'photo.png',
  width = 320,
  height = 200,
): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: makePng(width, height),
});

export const textFile = (name = 'notes.txt'): TestFile => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from('not a photo'),
});

export const LONG_NAME =
  'IMG20260929183512HDRFINALEDITVERSIONTHREEWITHOUTANYBREAKSATALLINTHENAMEOFTHISFILE.png';

/* ---------- actions ---------- */

/** Opens photos through the system file picker. */
export async function openWithPicker(
  page: Page,
  files: TestFile[],
  trigger?: Locator,
) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    (trigger ?? page.getByRole('button', { name: 'Choose photo' })).click(),
  ]);
  await chooser.setFiles(files);
}

const serialize = (files: TestFile[]) =>
  files.map((file) => ({
    name: file.name,
    type: file.mimeType,
    data: file.buffer.toString('base64'),
  }));

type Serialized = ReturnType<typeof serialize>;

/**
 * Simulates dragging files from the desktop over `target`. `end` decides how
 * the drag finishes: dropped on the target, left again, or cancelled (dragend).
 */
export async function dragFiles(
  target: Locator,
  files: TestFile[],
  end: 'drop' | 'leave' | 'cancel' | 'none' = 'drop',
) {
  await target.evaluate(
    (element, { files, end }: { files: Serialized; end: string }) => {
      const transfer = new DataTransfer();
      for (const file of files) {
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
        transfer.items.add(new File([bytes], file.name, { type: file.type }));
      }
      const fire = (type: string, on: EventTarget = element) =>
        on.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      fire('dragenter');
      fire('dragover');
      if (end === 'drop') fire('drop');
      if (end === 'leave') fire('dragleave');
      if (end === 'cancel') fire('dragend', window);
    },
    { files: serialize(files), end },
  );
}

/** Pastes files as if copied from another app. */
export async function pasteFiles(page: Page, files: TestFile[]) {
  await page.evaluate((files: Serialized) => {
    const transfer = new DataTransfer();
    for (const file of files) {
      const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
      transfer.items.add(new File([bytes], file.name, { type: file.type }));
    }
    document.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, clipboardData: transfer }),
    );
  }, serialize(files));
}

/* ---------- locators ---------- */

export function ui(page: Page) {
  const photosPanel = page.getByRole('region', { name: 'Photos', exact: true });
  return {
    photosPanel,
    stepsPanel: page.getByRole('region', { name: 'Steps', exact: true }),
    toolsPanel: page.getByRole('region', { name: 'Tools', exact: true }),
    settingsPanel: page.getByRole('region', { name: 'Settings', exact: true }),
    canvas: page.getByRole('region', { name: 'Canvas', exact: true }),
    photoRows: photosPanel.getByRole('listitem'),
    dropOverlay: page.getByText('Drop to open'),
    tabs: page.getByRole('tablist', { name: 'Open photos' }).getByRole('tab'),
    historyStatus: page
      .locator('footer')
      .getByRole('button', { name: /History/ }),
  };
}

/** Fails when any element pokes out of its window or the page scrolls sideways. */
export async function expectNoHorizontalOverflow(page: Page) {
  const offenders = await page.evaluate(() => {
    const out: string[] = [];
    const viewport = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > viewport + 1) {
      out.push(`page is ${document.documentElement.scrollWidth}px wide`);
    }
    for (const panel of document.querySelectorAll('section[aria-label]')) {
      const box = panel.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      for (const el of panel.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !el.textContent?.trim()) continue;
        if (r.right > box.right + 1 || r.left < box.left - 1) {
          const text = el.textContent.trim().slice(0, 30);
          out.push(
            `${panel.getAttribute('aria-label')} › <${el.tagName.toLowerCase()}> "${text}"`,
          );
        }
      }
    }
    return [...new Set(out)].slice(0, 10);
  });
  expect(offenders).toEqual([]);
}

/* ---------- fixture: any console error fails the test ---------- */

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await use(errors);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
