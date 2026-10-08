import { describe, expect, it } from 'vitest';

import type { Clipboard } from '../src';

/** A one-pixel PNG, to put on the clipboard. */
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  ),
  (char) => char.charCodeAt(0),
);

export function clipboardContract(name: string, make: () => Clipboard) {
  describe(`${name}: Clipboard`, () => {
    it('takes text', async () => {
      await expect(make().writeText('Hello')).resolves.toBeUndefined();
    });

    it('takes a PNG picture', async () => {
      const picture = new Blob([PNG], { type: 'image/png' });
      await expect(make().writeImage(picture)).resolves.toBeUndefined();
    });
  });
}
