import { type KeywordEntry, NO_INFO } from '@photo/doc';
import { encodeTiff } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { withInfo } from '../../src/features/download-image/lib/file-info';
import { iptcRecords } from '../../src/features/download-image/lib/iptc';
import { readFileMetadata } from '../../src/shared/lib/file-metadata';
import { fileWithoutPlace } from '../../src/shared/lib/file-place';
import { md5Hex } from '../../src/shared/lib/md5';

/*
 * What was said about a photo, in every format an export makes that holds
 * it. Other programs read our exports in the E2E tests
 * (apps/web/test-e2e/engine/files/file-info.spec.ts).
 */

const INFO = {
  ...NO_INFO,
  rating: 4,
  label: 'red' as const,
  keywords: ['파리', 'R&D'],
  title: '아침 바다 <1>',
  caption: 'Line one\nline two 🌊',
  creator: '심상원',
  copyright: '© 2026 심상원',
};
const LIST: KeywordEntry[] = [
  { name: '파리', parent: '유럽', synonyms: ['Paris'] },
  { name: '유럽' },
];
const SAID = {
  title: '아침 바다 <1>',
  caption: 'Line one\nline two 🌊',
  creator: '심상원',
  copyright: '© 2026 심상원',
  keywords: ['유럽', '파리', 'Paris', 'R&D'],
};

const base64 = (text: string) =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** A pixel of each, as encoders write them. */
const FILES = {
  'image/jpeg': base64(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==',
  ),
  'image/png': base64(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  'image/webp': base64(
    'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAgA0JaQAA3AA/vuUAAA=',
  ),
};

/** A page as our own PDF writer lays one out. */
function pdf(more = '', objects: string[] = []) {
  const all = [
    '<< /Type /Catalog /Pages 2 0 R /Extra << /A 1 >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>',
    ...objects,
  ];
  if (more) all[0] = all[0].replace(/ >>$/, ` ${more} >>`);
  let text = '%PDF-1.4\n';
  const at: number[] = [];
  for (const [i, body] of all.entries()) {
    at.push(text.length);
    text += `${i + 1} 0 obj\n${body}\nendobj\n`;
  }
  const xref = text.length;
  text += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n`;
  for (const each of at) text += `${String(each).padStart(10, '0')} 00000 n \n`;
  return `${text}trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

/** A TIFF of one gray pixel in the other byte order, its resolution beside its directory. */
function bigEnded() {
  const entries = [
    [256, 3, 1, 1 << 16],
    [257, 3, 1, 1 << 16],
    [258, 3, 1, 8 << 16],
    [259, 3, 1, 1 << 16],
    [262, 3, 1, 1 << 16],
    [273, 4, 1, 8],
    [279, 4, 1, 1],
    [282, 5, 1, 9],
  ];
  const at = 18;
  const bytes = new Uint8Array(at + 2 + entries.length * 12 + 4);
  const view = new DataView(bytes.buffer);
  bytes.set([0x4d, 0x4d, 0, 42]);
  view.setUint32(4, at);
  bytes[8] = 200;
  view.setUint32(9, 300);
  view.setUint32(13, 1);
  view.setUint16(at, entries.length);
  for (const [i, [tag, type, count, value]] of entries.entries()) {
    const row = at + 2 + i * 12;
    view.setUint16(row, tag);
    view.setUint16(row + 2, type);
    view.setUint32(row + 4, count);
    view.setUint32(row + 8, value);
  }
  return bytes;
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** The text of a file, a byte to a letter. */
const textOf = async (blob: Blob) =>
  [...(await bytesOf(blob))].map((byte) => String.fromCharCode(byte)).join('');

const utf8 = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('what was said, in the exported file', () => {
  it('is read back from each format, which keeps its picture as it was', async () => {
    for (const [type, bytes] of Object.entries(FILES)) {
      const made = await withInfo(new Blob([bytes], { type }), INFO, LIST);
      expect(made.type).toBe(type);
      expect(readFileMetadata(await bytesOf(made))).toEqual(SAID);
    }
  });

  it('so is how and where it was taken, where that is asked for', async () => {
    const shot = {
      camera: 'FUJIFILM X-T5',
      lens: 'XF35mmF1.4 R',
      focalLength: 35,
      focal35: 53,
      iso: 640,
      shutter: 1 / 250,
      aperture: 1.4,
      taken: '2026-09-29T18:35:12',
    };
    const place = { latitude: 37.566535, longitude: -126.977969 };
    const tiffs = [
      [encodeTiff({ data: new Uint8ClampedArray(16), width: 2, height: 2 })],
      // The other byte order, a word that fits in its entry and one that doesn't.
      [bigEnded()],
    ].map(([bytes]) => ['image/tiff', bytes] as const);
    for (const [type, bytes] of [...Object.entries(FILES), ...tiffs]) {
      const blob = new Blob([bytes as BlobPart], { type });
      const made = await withInfo(blob, INFO, LIST, { ...shot, place });
      const read = readFileMetadata(await bytesOf(made));
      expect(read, type).toEqual({ ...SAID, ...shot, gps: place });
      // Kept from an AI that is told none.
      const { gps: _, ...told } = readFileMetadata(
        await bytesOf(await fileWithoutPlace(made)),
      );
      expect(_, type).toBeUndefined();
      expect(told, type).toEqual({ ...SAID, ...shot });
      // Without a word said, and with none of where.
      const bare = await withInfo(blob, undefined, [], shot);
      expect(readFileMetadata(await bytesOf(bare)), type).toEqual(shot);
      // Nothing asked for: the file as it was.
      expect(await withInfo(blob, undefined, [], {}), type).toBe(blob);
    }
  });

  it('leaves a TIFF’s picture and all it said where they were', async () => {
    const before = bigEnded();
    const made = await withInfo(
      new Blob([before], { type: 'image/tiff' }),
      INFO,
    );
    const bytes = await bytesOf(made);
    expect(bytes.subarray(8, before.length)).toEqual(before.subarray(8));
    const view = new DataView(bytes.buffer);
    const at = view.getUint32(4);
    expect(at).toBeGreaterThanOrEqual(before.length);
    const tags = Array.from({ length: view.getUint16(at) }, (_, i) =>
      view.getUint16(at + 2 + i * 12),
    );
    expect(tags).toEqual([...tags].sort((a, b) => a - b));
    expect(tags).toEqual(expect.arrayContaining([256, 257, 273, 282, 700]));
    // What an entry held in it, and where one pointed.
    const row = (tag: number) => at + 2 + tags.indexOf(tag) * 12;
    expect(view.getUint16(row(256) + 8)).toBe(1);
    expect(view.getUint32(row(282) + 8)).toBe(9);
  });

  it('says in EXIF only what its letters can say', async () => {
    const said = async (copyright: string) => {
      const made = await withInfo(
        new Blob([FILES['image/png']], { type: 'image/png' }),
        { ...NO_INFO, copyright },
      );
      return textOf(made);
    };
    expect(await said('© Zoë')).toContain('(c) Zoe\0');
    expect(await said('© 심상원')).not.toContain('eXIf');
  });

  it('goes in a JPEG whatever its length, over as many segments', async () => {
    const keywords = Array.from({ length: 9000 }, (_, i) => `낱말 ${i}`);
    const made = await withInfo(
      new Blob([FILES['image/jpeg']], { type: 'image/jpeg' }),
      { ...INFO, keywords },
    );
    const bytes = await bytesOf(made);
    // Every segment is one a reader can step over, to the picture.
    let at = 2;
    const kinds: number[] = [];
    while (bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
      kinds.push(bytes[at + 1]);
      at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    }
    expect(bytes[at + 1]).toBe(0xda);
    expect(kinds.filter((kind) => kind === 0xe1).length).toBeGreaterThan(2);
    expect(kinds.filter((kind) => kind === 0xed).length).toBeGreaterThan(2);
    // The keywords are whole in the parts put together, as long as the first says.
    const parts: Uint8Array[] = [];
    let length = 0;
    for (at = 2; bytes[at + 1] !== 0xda; ) {
      const size = (bytes[at + 2] << 8) | bytes[at + 3];
      const body = bytes.subarray(at + 4, at + 2 + size);
      const head = 'http://ns.adobe.com/xmp/extension/\0'.length;
      if (utf8(body.subarray(0, head)).includes('extension')) {
        const view = new DataView(body.buffer, body.byteOffset + head + 32);
        length = view.getUint32(0);
        expect(view.getUint32(4)).toBe(
          parts.reduce((sum, part) => sum + part.length, 0),
        );
        parts.push(body.subarray(head + 40));
      }
      at += 2 + size;
    }
    const whole = parts.map(utf8).join('');
    expect(parts.reduce((sum, part) => sum + part.length, 0)).toBe(length);
    expect(whole.match(/<rdf:li>/g)).toHaveLength(9000);
  });

  it('goes at the end of a PDF, the rest of it untouched', async () => {
    const before = pdf();
    const made = await withInfo(
      new Blob([before], { type: 'application/pdf' }),
      INFO,
      LIST,
    );
    const text = await textOf(made);
    expect(text.startsWith(before)).toBe(true);
    expect(text).toContain('/Extra << /A 1 >> /Metadata 4 0 R');
  });

  it('is beside what a PDF says of itself already', async () => {
    const own =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/"><pdf:Trapped>False</pdf:Trapped></rdf:Description></rdf:RDF></x:xmpmeta>';
    const made = await withInfo(
      new Blob(
        [
          pdf('/Metadata 4 0 R', [
            `<< /Type /Metadata /Subtype /XML /Length ${own.length} >>\nstream\n${own}\nendstream`,
          ]),
        ],
        { type: 'application/pdf' },
      ),
      INFO,
    );
    const text = await textOf(made);
    const said = text.slice(text.lastIndexOf('<x:xmpmeta'));
    expect(said).toContain('<pdf:Trapped>False</pdf:Trapped>');
    expect(said).toContain('<dc:creator>');
    // Its title is its own.
    expect(said).not.toContain('<dc:title>');
    // The same object, written anew.
    expect(text.match(/^4 0 obj/gm)).toHaveLength(2);
  });

  it('cuts IPTC’s words where the standard ends them, between letters', () => {
    const said = {
      title: '🌊'.repeat(20),
      caption: null,
      creator: '가나다라마바사아자차카타파하',
      copyright: null,
      keywords: [],
      paths: [],
      rating: 0,
      label: null,
    };
    const text = utf8(iptcRecords(said));
    expect(text).toContain('🌊'.repeat(16));
    expect(text).not.toContain('🌊'.repeat(17));
    expect(text).toContain('가나다라마바사아자차');
    expect(text).not.toContain('차카');
    expect(text).not.toContain('\uFFFD');
  });

  it('leaves alone a file it says nothing in', async () => {
    const jpeg = new Blob([FILES['image/jpeg']], { type: 'image/jpeg' });
    expect(await withInfo(jpeg, NO_INFO)).toBe(jpeg);
    expect(await withInfo(jpeg, undefined)).toBe(jpeg);
    const other = new Blob(['GIF89a'], { type: 'image/gif' });
    expect(await withInfo(other, INFO)).toBe(other);
    const damaged = new Blob(['%PDF-1.4 nothing'], { type: 'application/pdf' });
    expect(await withInfo(damaged, INFO)).toBe(damaged);
  });
});

describe('MD5', () => {
  it('is the one everyone has', () => {
    const of = (text: string) => md5Hex(new TextEncoder().encode(text));
    expect(of('')).toBe('D41D8CD98F00B204E9800998ECF8427E');
    expect(of('abc')).toBe('900150983CD24FB0D6963F7D28E17F72');
    expect(of('a'.repeat(1_000_000))).toBe('7707D6AE4E027C70EEA2A935C2296F21');
    for (const length of [55, 56, 63, 64, 65]) {
      expect(of('b'.repeat(length))).toHaveLength(32);
    }
  });
});
