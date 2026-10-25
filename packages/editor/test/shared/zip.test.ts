import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createZip,
  listZip,
  readZip,
  zipParts,
} from '../../src/shared/lib/zip';
import { noStreams } from '../file-workers';

// A deflated file is inflated by the engine's file workers (RT-143's
// follow-up), never on the window: here its streams throw.
vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  const { fileWorkers } = await import('../file-workers');
  return { ...engine, renderEngine: fileWorkers() };
});

afterEach(() => vi.unstubAllGlobals());

/*
 * ZIPs the size of a Lightroom export: more than 65,535 files, more than
 * 4 GB (ZIP64). Nothing that large is made: the big one is only its
 * headers, laid out for sizes it never holds (RT-116).
 */

const GB = 1024 ** 3;

/**
 * A ZIP of `dataSize` bytes of files that are never read, then `directory`:
 * reading its listing reads only the end.
 */
function sparseZip(dataSize: number, directory: Uint8Array): Blob {
  const size = dataSize + directory.length;
  const slice = (start = 0, end = size) => {
    const from = Math.max(0, start);
    const to = Math.min(size, end);
    const zeros = Math.max(0, Math.min(to, dataSize) - from);
    if (zeros > 1024 ** 2) throw new Error('reads the files');
    const tail = directory.subarray(
      Math.max(0, from - dataSize),
      Math.max(0, to - dataSize),
    );
    return new Blob([new Uint8Array(zeros), tail.slice()]);
  };
  return { size, slice } as unknown as Blob;
}

describe('ZIP64 (RT-116)', () => {
  it('lists more than 65,535 files', async () => {
    const count = 70_000;
    const entries = Array.from({ length: count }, (_, i) => ({
      name: `${i}.jpg`,
      size: 100_000,
      crc: i,
    }));
    const { locals, directory } = zipParts(entries);
    const dataSize =
      locals.reduce((sum, local) => sum + local.length, 0) + count * 100_000;
    const listed = await listZip(sparseZip(dataSize, directory));
    expect(listed).toHaveLength(count);
    expect(listed.at(-1)).toMatchObject({ name: '69999.jpg', crc: 69_999 });
  });

  it('reads back a ZIP it wrote, by name', async () => {
    const zip = await createZip(
      Array.from({ length: 3 }, (_, i) => ({
        name: `${i}.txt`,
        blob: new Blob([`file ${i}`]),
      })),
    );
    const files = await readZip(zip);
    expect(await files.get('2.txt')?.text()).toBe('file 2');
  });

  it('places files past 4 GB, and files of more than 4 GB, where it says', async () => {
    const entries = [
      { name: 'huge.tif', size: 5 * GB, crc: 1 },
      { name: 'after.jpg', size: 10, crc: 2 },
      ...Array.from({ length: 3 }, (_, i) => ({
        name: `small-${i}.jpg`,
        size: 1.5 * GB,
        crc: 3 + i,
      })),
    ];
    const { locals, directory } = zipParts(entries);
    const dataSize =
      locals.reduce((sum, local) => sum + local.length, 0) +
      entries.reduce((sum, entry) => sum + entry.size, 0);
    const listed = await listZip(sparseZip(dataSize, directory));
    let offset = 0;
    expect(listed).toHaveLength(entries.length);
    entries.forEach((entry, i) => {
      expect(listed[i]).toMatchObject({
        name: entry.name,
        crc: entry.crc,
        packed: entry.size,
        offset,
      });
      offset += locals[i].length + entry.size;
    });
    expect(listed[1].offset).toBeGreaterThan(4 * GB);
  });

  it('keeps small ZIPs as every app reads them, without ZIP64', async () => {
    const zip = new Uint8Array(
      await (
        await createZip([{ name: 'a.txt', blob: new Blob(['a']) }])
      ).arrayBuffer(),
    );
    const view = new DataView(zip.buffer);
    // The end record right after the one central header: no ZIP64 records.
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint32(zip.length - 22 - 20, true)).not.toBe(0x07064b50);
    expect(view.getUint16(4, true)).toBe(20);
  });
});

/**
 * A ZIP of one deflated file, `data`, whose headers say it unpacks to
 * `declared` bytes (its true size unless said): a deflate bomb lies or
 * declares a size no deflate can reach.
 */
async function deflatedZip(
  name: string,
  data: Uint8Array,
  declared = data.length,
): Promise<Uint8Array<ArrayBuffer>> {
  const packed = new Uint8Array(
    await new Response(
      new Blob([data.slice()])
        .stream()
        .pipeThrough(new CompressionStream('deflate-raw')),
    ).arrayBuffer(),
  );
  const zip = new Uint8Array(
    await (
      await createZip([{ name, blob: new Blob([data.slice()]) }])
    ).arrayBuffer(),
  );
  const start = 30 + new DataView(zip.buffer).getUint16(26, true);
  const rest = zip.slice(start + data.length);
  const out = new Uint8Array(start + packed.length + rest.length);
  out.set(zip.slice(0, start));
  out.set(packed, start);
  out.set(rest, start + packed.length);
  const view = new DataView(out.buffer);
  const central = start + packed.length;
  view.setUint16(8, 8, true);
  view.setUint32(18, packed.length, true);
  view.setUint32(22, declared, true);
  view.setUint16(central + 10, 8, true);
  view.setUint32(central + 20, packed.length, true);
  view.setUint32(central + 24, declared, true);
  view.setUint32(out.length - 22 + 16, central, true);
  return out;
}

describe('deflate bombs (RT-130)', () => {
  const zeros = new Uint8Array(8 * 1024 ** 2);

  it('reads a deflated file that is the size it says, inflating none here', async () => {
    const zip = new Blob([await deflatedZip('z.bin', zeros)]);
    noStreams();
    const files = await readZip(zip);
    expect(files.get('z.bin')?.size).toBe(zeros.length);
  });

  it('stops a file that unpacks past the size it says', async () => {
    const zip = await deflatedZip('z.bin', zeros, 1000);
    noStreams();
    await expect(readZip(new Blob([zip]))).rejects.toThrow(/damaged/);
  });

  it('refuses a size no deflate reaches from its packed bytes', async () => {
    const zip = await deflatedZip('z.bin', new Uint8Array(100), 0xfffffffe);
    await expect(readZip(new Blob([zip]))).rejects.toThrow(/damaged/);
  });

  it('unpacks only the files asked for', async () => {
    const zip = await deflatedZip('bomb.bin', zeros, 1000);
    const files = await readZip(new Blob([zip]), () => false);
    expect(files.size).toBe(0);
  });
});

describe('entry names every system extracts (RT-163)', () => {
  const bytes = (text: string) => new TextEncoder().encode(text).length;
  const long = `${'가족과 함께한 해질녘 '.repeat(30)}`;

  it('fits each long name by its middle, numbered pieces kept apart', async () => {
    const { pieceFileName } = await import(
      '../../src/features/download-image/lib/tiles'
    );
    const names = [0, 1].map((index) =>
      pieceFileName(long, index, 'png', `Back ${'side '.repeat(80)}`),
    );
    const zip = await createZip([
      ...names.map((name) => ({ name, blob: new Blob(['a']) })),
      { name: `folder/${long}-03.jpg`, blob: new Blob(['b']) },
    ]);
    const listed = (await listZip(zip)).map((file) => file.name);
    expect(new Set(listed).size).toBe(3);
    for (const name of listed)
      for (const part of name.split('/'))
        expect(bytes(part)).toBeLessThanOrEqual(240);
    expect(listed[0]).toMatch(/-01-Back side .*\.png$/);
    expect(listed[1]).toMatch(/-02-Back side .*\.png$/);
    expect(listed[2].startsWith('folder/가족과')).toBe(true);
    expect(listed[2].endsWith('-03.jpg')).toBe(true);
  });
});
