import { describe, expect, it } from 'vitest';

import { FileNotSaved, type FileSaver } from '../src';

/** An implementation, with a way to read what it saved and to stand in for the person and the disk. */
export type FileSaverUnderTest = {
  saver: FileSaver;
  /** What was saved under a name last; null when nothing was. */
  saved(name: string): Promise<Blob | null>;
  /** The person cancels the next save dialog. Null where there is no dialog. */
  cancel: (() => void) | null;
  /** The disk is full from the next save on. Null where only the browser would know. */
  fill: (() => void) | null;
};

export function fileSaverContract(
  name: string,
  make: () => FileSaverUnderTest | Promise<FileSaverUnderTest>,
) {
  describe(`${name}: FileSaver`, () => {
    it('says a file is saved once it all is', async () => {
      const { saver, saved } = await make();
      await expect(saver.save(new Blob(['one']), 'beach.tif')).resolves.toBe(
        true,
      );
      expect(await (await saved('beach.tif'))?.text()).toBe('one');
    });

    it('says when the person cancels, which is no failure', async () => {
      const { saver, saved, cancel } = await make();
      if (!cancel) return;
      cancel();
      await expect(saver.save(new Blob(['one']), 'beach.tif')).resolves.toBe(
        false,
      );
      expect(await saved('beach.tif')).toBeNull();
    });

    it('says why it could not, the file it was to replace as it was', async () => {
      const { saver, saved, fill } = await make();
      if (!fill) return;
      await saver.save(new Blob(['one']), 'beach.tif');
      fill();
      const failed = saver.save(new Blob(['two']), 'beach.tif');
      await expect(failed).rejects.toBeInstanceOf(FileNotSaved);
      await expect(failed).rejects.toMatchObject({ why: 'no-room' });
      expect(await (await saved('beach.tif'))?.text()).toBe('one');
    });
  });
}
