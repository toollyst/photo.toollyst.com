import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { trusted } from '../electron/ipc';

/*
 * The main process answers only the app's own window (RT-80): every
 * handler is registered through electron/ipc.ts, whose guard takes a
 * message only from a window's top frame on the app's own address. A frame
 * inside it, a page it navigated away to, or any other web contents gets
 * nothing: not a file, not a pairing (an Auto token), not the generator.
 */

const ELECTRON = join(__dirname, '..', 'electron');

test('every IPC handler goes through the guard', () => {
  const direct = readdirSync(ELECTRON)
    .filter((file) => file.endsWith('.ts') && file !== 'ipc.ts')
    .flatMap((file) =>
      [
        ...readFileSync(join(ELECTRON, file), 'utf8').matchAll(
          /ipcMain\s*\.\s*(\w+)/g,
        ),
      ].map((found) => `${file}: ipcMain.${found[1]}`),
    );
  expect(direct).toEqual([]);
});

test('the guard trusts only the app window’s top frame on its own address', () => {
  const own = (url: string) => url.startsWith('app://photo/');
  const event = ({
    url = 'app://photo/',
    top = true,
    type = 'window',
    frame = true,
  }: {
    url?: string;
    top?: boolean;
    type?: string;
    frame?: boolean;
  } = {}) => {
    const mainFrame = { url, parent: null };
    const senderFrame = frame
      ? top
        ? mainFrame
        : { url, parent: mainFrame }
      : null;
    return {
      sender: { getType: () => type },
      senderFrame,
    } as unknown as Parameters<typeof trusted>[0];
  };
  expect(trusted(event(), own)).toBe(true);
  expect(trusted(event({ url: 'app://photo/works/1' }), own)).toBe(true);
  // A frame inside the window, even on our address.
  expect(trusted(event({ top: false }), own)).toBe(false);
  // The window after it went somewhere else.
  expect(trusted(event({ url: 'https://example.com/' }), own)).toBe(false);
  expect(trusted(event({ url: 'app://photo.evil/' }), own)).toBe(false);
  // A webview or another kind of web contents.
  expect(trusted(event({ type: 'webview' }), own)).toBe(false);
  // A frame already gone.
  expect(trusted(event({ frame: false }), own)).toBe(false);
});
