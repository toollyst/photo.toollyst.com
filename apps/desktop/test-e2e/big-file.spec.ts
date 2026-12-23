import {
  closeSync,
  mkdtempSync,
  openSync,
  readSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { answerDialogs, expect, test } from './fixtures';

/*
 * A file past what one buffer of the window holds (2 GiB - 2 MiB in
 * Electron 44) reaches the disk whole: the window sends it to the app a
 * part at a time (RT-188). It writes 2.2 GB, so it runs only when asked:
 * PHOTO_DESKTOP_BIG=1.
 */

const PART = 64 * 1024 * 1024;
const PARTS = 35;

test.skip(
  process.env.PHOTO_DESKTOP_BIG !== '1',
  'Writes 2.2 GB: only with PHOTO_DESKTOP_BIG=1',
);

test('a file past 2 GB is saved whole, a part at a time', async ({
  launch,
}) => {
  test.setTimeout(10 * 60_000);
  const { app, page } = await launch();
  const folder = mkdtempSync(join(tmpdir(), 'photo-big-'));
  const file = join(folder, 'Large.psb');
  try {
    await answerDialogs(app, { open: null, save: file });
    // One 64 MB part named 35 times: the Blob is 2.2 GB, the memory 64 MB.
    const sent = await page.evaluate(
      async ({ part, parts }) => {
        const chunk = new Uint8Array(part);
        for (let i = 0; i < part; i += 4096) chunk[i] = i / 4096;
        const blob = new Blob(Array.from({ length: parts }, () => chunk));
        const bridge = window.photoDesktop;
        if (!bridge) throw new Error('No desktop bridge.');
        const id = await bridge.saveFile('Large.psb');
        if (id === null) throw new Error('The save was canceled.');
        for (let at = 0; at < blob.size; at += part) {
          const bytes = await blob.slice(at, at + part).arrayBuffer();
          await bridge.parts.write(id, new Uint8Array(bytes));
        }
        await bridge.parts.finish(id);
        return blob.size;
      },
      { part: PART, parts: PARTS },
    );
    expect(sent).toBe(PART * PARTS);
    expect(sent).toBeGreaterThan(2 ** 31);
    expect(statSync(file).size).toBe(sent);
    // The last part landed where it belongs, as it was sent.
    const tail = Buffer.alloc(4096 * 2);
    const handle = openSync(file, 'r');
    readSync(handle, tail, 0, tail.length, sent - tail.length);
    closeSync(handle);
    expect([tail[0], tail[4096]]).toEqual([
      ((PART - 8192) / 4096) & 0xff,
      ((PART - 4096) / 4096) & 0xff,
    ]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
