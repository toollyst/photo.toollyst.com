import { NO_INFO } from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

import { readFileMetadata } from '../../src/shared/lib/file-metadata';

/*
 * The file an AI the person keeps from where photos were taken gets
 * (Settings › AI; RT-172): an unedited photo's export is the person's own
 * file, and with `place` false it says nothing of where it was taken, in
 * any format; the camera stays. With `place` true, it is their file as it
 * was, with only what they said of it added (XMP).
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo');
const { useKeywordListStore } = await import('../../src/entities/work');
const { exportedFile } = await import('../../src/features/download-image');

useKeywordListStore.setState({ list: [] });

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

/** A TIFF block: IFD0 with the camera's make, and GPS at 37°30'N 127°E. */
function tiff(): Uint8Array {
  const bytes = new Uint8Array(160);
  const view = new DataView(bytes.buffer);
  bytes.set(ascii('II*\0'), 0);
  view.setUint32(4, 8, true);
  const entry = (at: number, tag: number, type: number, count: number) => {
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
  };
  const rationals = (at: number, values: number[]) => {
    values.forEach((value, i) => {
      view.setUint32(at + i * 4, value, true);
    });
  };
  // IFD0: Make, the GPS IFD.
  view.setUint16(8, 2, true);
  entry(10, 0x010f, 2, 6);
  view.setUint32(18, 150, true);
  entry(22, 0x8825, 4, 1);
  view.setUint32(30, 40, true);
  // GPS: 37° 30' 0" north, 127° east.
  view.setUint16(40, 4, true);
  entry(42, 1, 2, 2);
  bytes[50] = ascii('N')[0];
  entry(54, 2, 5, 3);
  view.setUint32(62, 100, true);
  entry(66, 3, 2, 2);
  bytes[74] = ascii('E')[0];
  entry(78, 4, 5, 3);
  view.setUint32(86, 124, true);
  rationals(100, [37, 1, 30, 1, 0, 1]);
  rationals(124, [127, 1, 0, 1, 0, 1]);
  bytes.set(ascii('Canon\0'), 150);
  return bytes;
}

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (bytes: number[] | Uint8Array) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const u32 = (value: number) => [
  value >>> 24,
  (value >> 16) & 0xff,
  (value >> 8) & 0xff,
  value & 0xff,
];

const pngChunk = (type: string, data: number[] | Uint8Array) => {
  const body = [...ascii(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};

const FILES: Record<string, () => Uint8Array> = {
  'image/jpeg': () => {
    const exif = [...ascii('Exif\0\0'), ...tiff()];
    return new Uint8Array([
      0xff,
      0xd8,
      ...[0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff],
      ...exif,
      ...[0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9],
    ]);
  },
  'image/png': () =>
    new Uint8Array([
      ...[0x89, ...ascii('PNG\r\n\x1a\n')],
      ...pngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
      ...pngChunk('eXIf', tiff()),
      ...pngChunk('IDAT', [1, 2, 3]),
      ...pngChunk('IEND', []),
    ]),
  'image/tiff': tiff,
  'image/webp': () => {
    const exif = tiff();
    const le = (value: number) => [
      value & 0xff,
      (value >> 8) & 0xff,
      (value >> 16) & 0xff,
      value >>> 24,
    ];
    const body = [
      ...ascii('WEBP'),
      ...ascii('VP8L'),
      ...le(4),
      1,
      2,
      3,
      4,
      ...ascii('EXIF'),
      ...le(exif.length),
      ...exif,
    ];
    return new Uint8Array([...ascii('RIFF'), ...le(body.length), ...body]);
  },
};

/** Every PNG chunk's CRC is right. */
function pngCrcsHold(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at);
    const body = bytes.subarray(at + 4, at + 8 + length);
    if (view.getUint32(at + 8 + length) !== crc32(body)) return false;
    at += 12 + length;
  }
  return true;
}

let count = 0;

/** An open photo of `bytes`, with no layers, its result as the worker leaves it. */
function openPhoto(bytes: Uint8Array, type: string, title?: string) {
  count += 1;
  const id = `placed-${count}`;
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
  const source = {
    blob,
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 1,
    height: 1,
    type,
    size: blob.size,
  };
  usePhotoStore.setState((state) => ({
    results: { ...state.results, [id]: { steps: {}, output: null } },
  }));
  usePhotoStore.getState().addPhotos([
    {
      id,
      name: `${id}.${type.split('/')[1]}`,
      source,
      steps: [],
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 1,
      updatedAt: 1,
      info: {
        ...NO_INFO,
        ...(title ? { title } : {}),
        location: { latitude: 35.18, longitude: 129.08 },
      },
    },
  ]);
  return id;
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe('an unedited photo’s file for an AI kept from where it was taken (RT-172)', () => {
  for (const [type, made] of Object.entries(FILES)) {
    it(`its ${type.slice(6).toUpperCase()} has no GPS, and keeps its camera`, async () => {
      const original = made();
      expect(readFileMetadata(original).gps).toBeDefined();
      const id = openPhoto(original, type);
      const { blob } = await exportedFile(id, 'original', null, undefined, {
        place: false,
      });
      const bytes = await bytesOf(blob);
      expect(blob.type).toBe(type);
      expect(readFileMetadata(bytes).gps).toBeUndefined();
      // The GPS IFD's values are gone, not just its pointer.
      expect(latin(bytes)).not.toContain(
        latin(new Uint8Array([37, 0, 0, 0, 1, 0, 0, 0, 30, 0, 0, 0])),
      );
      expect(latin(bytes)).toContain('Canon');
      expect(bytes.length).toBe(original.length);
      if (type === 'image/png') expect(pngCrcsHold(bytes)).toBe(true);
    });
  }

  it('a JPEG with what the person said keeps it, and only its GPS goes', async () => {
    const original = FILES['image/jpeg']();
    const id = openPhoto(original, 'image/jpeg', 'Harbour');
    const { blob } = await exportedFile(id, 'original', null, undefined, {
      place: false,
    });
    const bytes = await bytesOf(blob);
    expect(readFileMetadata(bytes)).toEqual(
      expect.objectContaining({ title: 'Harbour' }),
    );
    expect(readFileMetadata(bytes).gps).toBeUndefined();
    expect(latin(bytes)).toContain('Canon');
  });

  it('for the person, it is their file as it was, with only the XMP added', async () => {
    const original = FILES['image/jpeg']();
    const plain = await bytesOf(
      (
        await exportedFile(
          openPhoto(original, 'image/jpeg'),
          'original',
          null,
          undefined,
          { place: true },
        )
      ).blob,
    );
    expect([...plain]).toEqual([...original]);

    const said = await bytesOf(
      (await exportedFile(openPhoto(original, 'image/jpeg', 'Harbour'))).blob,
    );
    expect(readFileMetadata(said).gps).toEqual({
      latitude: 37.5,
      longitude: 127,
    });
    // The XMP segment goes right after SOI; the rest is the file as it was.
    const added = said.length - original.length;
    expect(latin(said.subarray(2, 2 + added))).toContain('Harbour');
    expect([...said.subarray(0, 2), ...said.subarray(2 + added)]).toEqual([
      ...original,
    ]);
  });
});
