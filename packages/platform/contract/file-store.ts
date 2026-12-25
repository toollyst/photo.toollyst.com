import { describe, expect, it } from 'vitest';

import type { FileStore } from '../src';

const text = (file: File | null) => file?.text() ?? null;

export function fileStoreContract(name: string, make: () => FileStore) {
  describe(`${name}: FileStore`, () => {
    it('is available', async () => {
      expect(await make().available()).toBe(true);
    });

    it('reads back a written file, making its folders', async () => {
      const files = make();
      await files.write('history/photos/a/meta.json', new Blob(['{"v":1}']));
      expect(await text(await files.read('history/photos/a/meta.json'))).toBe(
        '{"v":1}',
      );
    });

    it('writes text', async () => {
      const files = make();
      await files.write('settings.json', '{"enabled":true}');
      expect(await text(await files.read('settings.json'))).toBe(
        '{"enabled":true}',
      );
    });

    it('replaces a whole file', async () => {
      const files = make();
      await files.write('a.txt', new Blob(['a long first version']));
      await files.write('a.txt', new Blob(['short']));
      expect(await text(await files.read('a.txt'))).toBe('short');
    });

    it('takes a large file whole, and writes of one in the order asked', async () => {
      const files = make();
      const large = (first: number) => {
        const data = new Uint8Array(20 * 1024 * 1024 + 3).fill(first);
        data[data.length - 1] = 99;
        return new Blob([data]);
      };
      await Promise.all([
        files.write('luts/table', new Blob(['small, first'])),
        files.write('luts/table', large(1)),
        files.write('luts/table', new Blob(['small again'])),
        files.write('luts/table', large(2)),
      ]);
      const kept = new Uint8Array(
        (await (await files.read('luts/table'))?.arrayBuffer()) ?? [],
      );
      expect(kept.length).toBe(20 * 1024 * 1024 + 3);
      expect([kept[0], kept[kept.length - 2], kept[kept.length - 1]]).toEqual([
        2, 2, 99,
      ]);
      await files.write('luts/table', 'small, last');
      expect(await text(await files.read('luts/table'))).toBe('small, last');
    });

    it('finds nothing at a missing path', async () => {
      expect(await make().read('missing/file')).toBeNull();
    });

    it('tells the size of a file, as it is now, and null for none', async () => {
      const files = make();
      expect(await files.size('models/sky/model.onnx')).toBeNull();
      await files.write('models/sky/model.onnx', new Blob(['12345']));
      expect(await files.size('models/sky/model.onnx')).toBe(5);
      await files.write('models/sky/model.onnx', '');
      expect(await files.size('models/sky/model.onnx')).toBe(0);
      // A folder is no file.
      expect(await files.size('models/sky')).toBeNull();
      await files.remove('models');
      expect(await files.size('models/sky/model.onnx')).toBeNull();
    });

    it('lists the folders in a folder, not its files', async () => {
      const files = make();
      await files.write('photos/b/meta.json', new Blob(['b']));
      await files.write('photos/a/meta.json', new Blob(['a']));
      await files.write('photos/readme.txt', new Blob(['-']));
      expect((await files.folders('photos')).sort()).toEqual(['a', 'b']);
      expect(await files.folders('nowhere')).toEqual([]);
    });

    it('tells how much it keeps, or that it cannot tell', async () => {
      const files = make();
      await files.write('photos/a/source', new Blob(['12345']));
      const usage = await files.usage();
      if (usage !== null) expect(usage).toBeGreaterThanOrEqual(5);
    });

    it('removes a folder with everything in it; removing nothing is fine', async () => {
      const files = make();
      await files.write('photos/a/meta.json', new Blob(['a']));
      await files.write('photos/a/source', new Blob(['s']));
      await files.remove('photos/a');
      await files.remove('photos/a');
      expect(await files.read('photos/a/meta.json')).toBeNull();
      expect(await files.folders('photos')).toEqual([]);
    });
  });
}
