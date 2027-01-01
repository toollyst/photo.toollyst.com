import { describe, expect, it } from 'vitest';

import type { PhotoRef, Sidecars } from '../src';

/** An implementation, a photo there is, and the person's hand on the disk. */
export type SidecarsUnderTest = {
  sidecars: Sidecars;
  /** A photo of that name, remembered. */
  photo(name: string): Promise<PhotoRef>;
  /** What is in a file beside that photo; null when there is none. */
  beside(ref: PhotoRef, name: string): Promise<string | null>;
  put(ref: PhotoRef, name: string, text: string): Promise<void>;
};

export function sidecarsContract(
  name: string,
  make: () => SidecarsUnderTest | Promise<SidecarsUnderTest>,
) {
  describe(`${name}: Sidecars`, () => {
    it('writes beside the photo, by either name', async () => {
      const { sidecars, photo, beside } = await make();
      const ref = await photo('IMG_1.CR3');
      expect(await sidecars.read(ref, 'instead')).toBeNull();
      await sidecars.write(ref, 'instead', '<one/>');
      await sidecars.write(ref, 'after', '<two/>');
      expect(await beside(ref, 'IMG_1.xmp')).toBe('<one/>');
      expect(await beside(ref, 'IMG_1.CR3.xmp')).toBe('<two/>');
      expect(await sidecars.read(ref, 'instead')).toBe('<one/>');
      await sidecars.write(ref, 'instead', '<three/>');
      expect(await sidecars.read(ref, 'instead')).toBe('<three/>');
    });

    it('goes on with the one there is, however its ending is written', async () => {
      const { sidecars, photo, beside, put } = await make();
      const ref = await photo('IMG_2.NEF');
      await put(ref, 'IMG_2.XMP', '<theirs/>');
      expect(await sidecars.read(ref, 'instead')).toBe('<theirs/>');
      await sidecars.write(ref, 'instead', '<ours/>');
      expect(await beside(ref, 'IMG_2.XMP')).toBe('<ours/>');
    });

    it('touches nothing by a photo it doesn’t know', async () => {
      const { sidecars } = await make();
      expect(await sidecars.read('/etc/hosts', 'after')).toBeNull();
      await expect(
        sidecars.write('/etc/hosts', 'after', '<a/>'),
      ).rejects.toThrow();
    });
  });
}
