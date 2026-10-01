import { describe, expect, it } from 'vitest';

import type { OpenedFiles } from '../src';

/** An implementation, with a way to make the system open files. */
export type OpenedFilesUnderTest = {
  opened: OpenedFiles;
  open(files: File[]): void | Promise<void>;
};

const photo = (name: string) =>
  new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });

const names = (batches: File[][]) =>
  batches.map((files) => files.map((file) => file.name));

export function openedFilesContract(
  name: string,
  make: () => OpenedFilesUnderTest,
) {
  describe(`${name}: OpenedFiles`, () => {
    it('gives each batch to the listener', async () => {
      const { opened, open } = make();
      const batches: File[][] = [];
      opened.listen((files) => batches.push(files));
      await open([photo('a.png'), photo('b.png')]);
      await open([photo('c.png')]);
      await expect
        .poll(() => names(batches))
        .toEqual([['a.png', 'b.png'], ['c.png']]);
    });

    it('keeps what arrives before anyone listens for the first listener', async () => {
      const { opened, open } = make();
      await open([photo('early.png')]);
      const batches: File[][] = [];
      opened.listen((files) => batches.push(files));
      await expect.poll(() => names(batches)).toEqual([['early.png']]);
    });

    it('stops when told', async () => {
      const { opened, open } = make();
      const batches: File[][] = [];
      const stop = opened.listen((files) => batches.push(files));
      stop();
      await open([photo('late.png')]);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(batches).toEqual([]);
    });
  });
}
