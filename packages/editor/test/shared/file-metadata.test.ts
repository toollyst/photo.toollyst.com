import { describe, expect, it } from 'vitest';

import {
  readExif,
  readFileMetadata,
  readIptc,
  readXmp,
} from '../../src/shared/lib/file-metadata';
import {
  bytesWithoutPlace,
  fileWithoutPlace,
} from '../../src/shared/lib/file-place';
import { createZip, readZip } from '../../src/shared/lib/zip';

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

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

/** A PNG chunk: its length, type, data and CRC. */
const pngChunk = (type: string, data: number[] | Uint8Array) => {
  const body = [...ascii(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};

/** A PNG's chunks, after its signature: type and data. */
const chunksOf = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset);
  const chunks: Uint8Array[] = [];
  for (let at = 8; at + 12 <= png.length; ) {
    const length = view.getUint32(at);
    chunks.push(png.subarray(at + 4, at + 8 + length));
    at += 12 + length;
  }
  return chunks;
};

const crcOfChunk = (chunk: Uint8Array) => crc32(chunk);

/** The CRCs a PNG's chunks say they have. */
const crcsOf = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset);
  return chunksOf(png).map((chunk) =>
    view.getUint32(chunk.byteOffset - png.byteOffset + chunk.length),
  );
};

/**
 * A TIFF block as a camera writes it: IFD0 (make, model, copyright, the
 * Exif and GPS IFDs), the Exif IFD (exposure, aperture, ISO, date, focal
 * length, lens) and GPS (37°30'N, 127°W). Little- or big-endian.
 */
type Entry = [tag: number, type: number, count: number, value: number];

function tiff(little = true, zone?: string): Uint8Array {
  const bytes = new Uint8Array(512);
  const view = new DataView(bytes.buffer);
  bytes.set(ascii(little ? 'II' : 'MM'), 0);
  view.setUint16(2, 42, little);
  view.setUint32(4, 8, little);
  let data = 300;
  const put = (values: number[] | string, type: number) => {
    const at = data;
    if (typeof values === 'string') {
      bytes.set([...ascii(values), 0], at);
      data += values.length + 1;
    } else if (type === 5) {
      values.forEach((value, i) => {
        view.setUint32(at + i * 4, value, little);
      });
      data += values.length * 4;
    }
    return at;
  };
  const ifd = (at: number, entries: Entry[]) => {
    view.setUint16(at, entries.length, little);
    entries.forEach(([tag, type, count, value], i) => {
      const entry = at + 2 + i * 12;
      view.setUint16(entry, tag, little);
      view.setUint16(entry + 2, type, little);
      view.setUint32(entry + 4, count, little);
      if (type === 2 && count <= 4) bytes[entry + 8] = value;
      else if (type === 3 && count === 1) {
        view.setUint16(entry + 8, value, little);
      } else view.setUint32(entry + 8, value, little);
    });
  };
  ifd(8, [
    [0x010f, 2, 9, put('FUJIFILM', 2)],
    [0x0110, 2, 5, put('X-T5', 2)],
    [0x8298, 2, 15, put('© 2026 Sangwon', 2)],
    [0x8769, 4, 1, 100],
    [0x8825, 4, 1, 200],
  ]);
  ifd(100, [
    [0x829a, 5, 1, put([1, 250], 5)],
    [0x829d, 5, 1, put([28, 10], 5)],
    [0x8827, 3, 1, 400],
    [0x9003, 2, 20, put('2026:09:29 18:35:12', 2)],
    ...(zone ? [[0x9011, 2, 7, put(zone, 2)] as Entry] : []),
    [0x920a, 5, 1, put([230, 10], 5)],
    [0xa434, 2, 19, put('XF23mmF1.4 R LM WR', 2)],
  ]);
  ifd(200, [
    [1, 2, 2, ascii('N')[0]],
    [2, 5, 3, put([37, 1, 30, 1, 0, 1], 5)],
    [3, 2, 2, ascii('W')[0]],
    [4, 5, 3, put([127, 1, 0, 1, 0, 1], 5)],
  ]);
  return bytes;
}

const segment = (marker: number, body: number[] | Uint8Array) => {
  const length = body.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...body];
};

const iptc = (records: [number, string][]) =>
  records.flatMap(([dataset, text]) => {
    const value = [...new TextEncoder().encode(text)];
    return [0x1c, 2, dataset, value.length >> 8, value.length & 0xff, ...value];
  });

const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Rooftop &amp; sky</rdf:li></rdf:Alt></dc:title>
<dc:creator><rdf:Seq><rdf:li>Sangwon Shim</rdf:li></rdf:Seq></dc:creator>
<dc:subject><rdf:Bag><rdf:li>city</rdf:li><rdf:li>night</rdf:li></rdf:Bag></dc:subject>
</rdf:Description></rdf:RDF></x:xmpmeta>`;

function jpeg(): Uint8Array {
  const block = iptc([
    [5, 'IPTC title'],
    [120, 'Seoul at dusk'],
    [25, 'seoul'],
  ]);
  const resource = [
    ...ascii('8BIM'),
    0x04,
    0x04,
    0,
    0,
    0,
    0,
    block.length >> 8,
    block.length & 0xff,
    ...block,
    ...(block.length % 2 ? [0] : []),
  ];
  return new Uint8Array([
    0xff,
    0xd8,
    ...segment(0xe1, [...ascii('Exif\0\0'), ...tiff()]),
    ...segment(0xe1, [
      ...ascii('http://ns.adobe.com/xap/1.0/\0'),
      ...new TextEncoder().encode(XMP),
    ]),
    ...segment(0xed, [...ascii('Photoshop 3.0\0'), ...resource]),
    0xff,
    0xda,
    0,
    2,
    1,
    2,
    3,
  ]);
}

const CAMERA = {
  camera: 'FUJIFILM X-T5',
  lens: 'XF23mmF1.4 R LM WR',
  focalLength: 23,
  iso: 400,
  shutter: 0.004,
  aperture: 2.8,
  taken: '2026-09-29T18:35:12',
  gps: { latitude: 37.5, longitude: -127 },
  copyright: '© 2026 Sangwon',
};

describe('a file’s metadata', () => {
  it('reads a JPEG’s camera, exposure, date and place, and its words from XMP over IPTC', () => {
    expect(readFileMetadata(jpeg())).toEqual({
      ...CAMERA,
      title: 'Rooftop & sky',
      caption: 'Seoul at dusk',
      creator: 'Sangwon Shim',
      keywords: ['city', 'night'],
    });
  });

  it('reads big-endian EXIF, and a TIFF file as it is', () => {
    expect(readFileMetadata(tiff(false))).toEqual(CAMERA);
  });

  it('reads how far the camera’s clock was ahead of UTC, where it says', () => {
    const zoneOf = (zone: string) => readFileMetadata(tiff(true, zone)).zone;
    expect(zoneOf('+09:00')).toBe(540);
    expect(zoneOf('-03:30')).toBe(-210);
    expect(zoneOf('+00:00')).toBe(0);
    // Some leave it blank, or say what is no clock.
    expect(zoneOf('   :  ')).toBeUndefined();
    expect(zoneOf('+99:00')).toBeUndefined();
  });

  it('reads an Olympus raw, a TIFF by a mark of its own', () => {
    const raw = tiff();
    raw.set(ascii('IIRO'), 0);
    expect(readFileMetadata(raw)).toEqual(CAMERA);
  });

  it('reads a Canon CR3, each directory in a box of its own', () => {
    const box = (type: string, inside: number[]) => {
      const length = inside.length + 8;
      return [0, 0, length >> 8, length & 0xff, ...ascii(type), ...inside];
    };
    /** The same block, its first directory the one at `first`. */
    const from = (first: number) => {
      const block = tiff();
      block[4] = first;
      return [...block];
    };
    const file = new Uint8Array([
      ...box('ftyp', ascii('crx \0\0\0\u0001crx isom')),
      ...box(
        'moov',
        box('uuid', [
          ...[0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0],
          ...[0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b, 0x6a, 0x48],
          // Its own places of the other two mean nothing there.
          ...box('CMT1', from(8)),
          ...box('CMT2', from(100)),
          ...box('CMT4', from(200)),
        ]),
      ),
    ]);
    expect(readFileMetadata(file)).toEqual(CAMERA);
  });

  it('names a camera once, and by no more than its name', () => {
    const named = (make: string, model: string) => {
      const block = tiff();
      const view = new DataView(block.buffer);
      const put = (entry: number, text: string, at: number) => {
        block.set([...ascii(text), 0], at);
        view.setUint32(10 + entry * 12 + 4, text.length + 1, true);
        view.setUint32(10 + entry * 12 + 8, at, true);
      };
      put(0, make, 440);
      put(1, model, 480);
      return readFileMetadata(block).camera;
    };
    expect(named('NIKON CORPORATION', 'NIKON Z fc')).toBe('NIKON Z fc');
    expect(named('SAMSUNG\0d6*', 'EK-GN120')).toBe('SAMSUNG EK-GN120');
    expect(named('Canon', 'Canon EOS R5')).toBe('Canon EOS R5');
  });

  it('finds the Exif block of other files (HEIC)', () => {
    const heic = new Uint8Array([
      ...ascii('\0\0\0\x18ftypheic'),
      ...new Array(40).fill(0),
      ...ascii('\0\0\0\x06Exif\0\0'),
      ...tiff(),
    ]);
    expect(readFileMetadata(heic)).toEqual(CAMERA);
  });

  it('reads a PNG’s eXIf chunk', () => {
    const exif = tiff();
    const length = [0, 0, exif.length >> 8, exif.length & 0xff];
    const png = new Uint8Array([
      ...[0x89, ...ascii('PNG\r\n\x1a\n')],
      ...length,
      ...ascii('eXIf'),
      ...exif,
      0,
      0,
      0,
      0,
      ...[0, 0, 0, 0, ...ascii('IEND'), 0, 0, 0, 0],
    ]);
    expect(readFileMetadata(png)).toEqual(CAMERA);
  });

  it('says nothing for a file with nothing, or damaged blocks', () => {
    expect(readFileMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toEqual(
      {},
    );
    expect(
      readFileMetadata(
        new Uint8Array([0xff, 0xd8, ...segment(0xe1, ascii('Exif\0\0II*\0'))]),
      ),
    ).toEqual({});
    expect(readFileMetadata(new Uint8Array(0))).toEqual({});
  });

  it('reads IPTC records and XMP alone', () => {
    expect(
      readIptc(
        new Uint8Array(
          iptc([
            [80, 'Kim'],
            [116, 'All rights'],
            [25, 'a'],
            [25, 'b'],
          ]),
        ),
      ),
    ).toEqual({
      creator: 'Kim',
      copyright: 'All rights',
      keywords: ['a', 'b'],
    });
    expect(
      readXmp(
        '<rdf:Description dc:rights="Free"><dc:description><rdf:Alt><rdf:li>Hi</rdf:li></rdf:Alt></dc:description></rdf:Description>',
      ),
    ).toEqual({ caption: 'Hi', copyright: 'Free' });
  });
});

describe('a file without where it was taken, for an AI kept from it (RT-172)', () => {
  const { gps: _, ...noPlace } = CAMERA;
  const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

  it('blanks the GPS of a JPEG, its XMP and IPTC places, and keeps the rest', () => {
    const placed = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description exif:GPSLatitude="37,30.0N" photoshop:City="Seoul" dc:rights="Free">
<exif:GPSLongitude>127,0.0W</exif:GPSLongitude>
<Iptc4xmpExt:LocationCreated><rdf:Bag><rdf:li Iptc4xmpExt:City="Seoul"/></rdf:Bag></Iptc4xmpExt:LocationCreated>
</rdf:Description></rdf:RDF></x:xmpmeta>`;
    const block = iptc([
      [26, 'KR-11'],
      [27, 'Hangang Park'],
      [90, 'Seoul'],
      [101, 'Korea'],
      [120, 'At dusk'],
    ]);
    const file = new Uint8Array([
      ...jpeg(),
      ...segment(0xe1, [
        ...ascii('http://ns.adobe.com/xap/1.0/\0'),
        ...new TextEncoder().encode(placed),
      ]),
      ...segment(0xed, [
        ...ascii('Photoshop 3.0\0'),
        ...ascii('8BIM'),
        0x04,
        0x04,
        0,
        0,
        0,
        0,
        block.length >> 8,
        block.length & 0xff,
        ...block,
      ]),
    ]);
    const blanked = bytesWithoutPlace(file);
    expect(blanked.length).toBe(file.length);
    expect(readFileMetadata(file).gps).toBeDefined();
    expect(readFileMetadata(blanked)).toEqual(
      expect.objectContaining({ ...noPlace, title: 'Rooftop & sky' }),
    );
    expect(readFileMetadata(blanked).gps).toBeUndefined();
    const text = latin(blanked);
    expect(text).not.toMatch(/Korea|37,30|127,0|KR-11|Hangang/);
    // Only the caption's Seoul is left: the city's are blanked.
    expect(text.match(/Seoul/g)).toEqual(['Seoul']);
    expect(text).toContain('dc:rights="Free"');
    expect(text).toContain('At dusk');
    // The person's bytes are never written.
    expect(latin(file)).toContain('Seoul');
  });

  it('blanks big-endian TIFFs, HEIC’s Exif and PNG’s eXIf', () => {
    const heic = new Uint8Array([
      ...ascii('\0\0\0\x18ftypheic'),
      ...new Array(40).fill(0),
      ...ascii('\0\0\0\x06Exif\0\0'),
      ...tiff(),
    ]);
    const exif = tiff();
    const png = new Uint8Array([
      ...[0x89, ...ascii('PNG\r\n\x1a\n')],
      ...[0, 0, exif.length >> 8, exif.length & 0xff],
      ...ascii('eXIf'),
      ...exif,
      ...[0, 0, 0, 0, 0, 0, 0, 0, ...ascii('IEND'), 0, 0, 0, 0],
    ]);
    for (const file of [tiff(false), heic, png]) {
      expect(readFileMetadata(bytesWithoutPlace(file))).toEqual(noPlace);
    }
  });

  it('takes a video’s ISO 6709 location out, and leaves a file with none as it was', async () => {
    const box = (type: string, body: number[]): number[] => {
      const size = body.length + 8;
      return [
        size >>> 24,
        (size >> 16) & 0xff,
        (size >> 8) & 0xff,
        size & 0xff,
        ...ascii(type),
        ...body,
      ];
    };
    const where = ascii('+37.5665+126.9780+012.3/');
    const video = new Blob(
      [
        new Uint8Array([
          ...box('ftyp', ascii('qt  \0\0\0\0')),
          ...box(
            'moov',
            box('udta', box('©xyz', [0, 0x18, 0x15, 0xc7, ...where])),
          ),
          // Its pictures are left as they are, whatever they hold.
          ...box('mdat', ascii('+11.1111+022.2222/')),
        ]),
      ],
      { type: 'video/quicktime' },
    );
    const out = await fileWithoutPlace(video);
    expect(out.type).toBe('video/quicktime');
    expect(out.size).toBe(video.size);
    const text = latin(new Uint8Array(await out.arrayBuffer()));
    expect(text).not.toMatch(/37\.5665|126\.9780/);
    expect(text).toContain('+11.1111+022.2222/');
    const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    expect([...bytesWithoutPlace(plain)]).toEqual([...plain]);
  });

  it('keeps a PNG’s chunks whole: their CRCs say what is in them after', async () => {
    const exif = tiff();
    const xmp = new TextEncoder().encode(
      '<x:xmpmeta><rdf:Description exif:GPSLatitude="37,30.0N"/></x:xmpmeta>',
    );
    const png = new Uint8Array([
      ...[0x89, ...ascii('PNG\r\n\x1a\n')],
      ...pngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
      ...pngChunk('eXIf', exif),
      ...pngChunk('iTXt', [
        ...ascii('XML:com.adobe.xmp\0'),
        0,
        0,
        0,
        0,
        ...xmp,
      ]),
      ...pngChunk('IEND', []),
    ]);
    const blanked = bytesWithoutPlace(png);
    expect(readFileMetadata(blanked)).toEqual(noPlace);
    expect(latin(blanked)).not.toContain('37,30');
    expect(crcsOf(blanked)).toEqual(chunksOf(blanked).map(crcOfChunk));
    expect(crcsOf(blanked)).not.toEqual(crcsOf(png));
  });

  it('drops a PNG’s raw profiles and compressed XMP, deflated where nothing can blank them', async () => {
    const deflated = async (text: string) =>
      new Uint8Array(
        await new Response(
          new Blob([text])
            .stream()
            .pipeThrough(new CompressionStream('deflate')),
        ).arrayBuffer(),
      );
    const exif = [...ascii('Exif\0\0'), ...tiff()];
    const hex = exif.map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const profile = await deflated(
      `\nexif\n${String(exif.length).padStart(8)}\n${hex}\n`,
    );
    const xmp = await deflated(
      '<x:xmpmeta><rdf:Description exif:GPSLatitude="37,30.0N"/></x:xmpmeta>',
    );
    const ihdr = pngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
    const comment = pngChunk('tEXt', ascii('Comment\0At dusk'));
    const pixels = pngChunk('IDAT', [1, 2, 3]);
    const end = pngChunk('IEND', []);
    const png = new Uint8Array([
      ...[0x89, ...ascii('PNG\r\n\x1a\n')],
      ...ihdr,
      ...pngChunk('zTXt', [...ascii('Raw profile type exif\0'), 0, ...profile]),
      ...pngChunk('iTXt', [
        ...ascii('XML:com.adobe.xmp\0'),
        1,
        0,
        0,
        0,
        ...xmp,
      ]),
      ...pngChunk('tEXt', ascii(`Raw profile type xmp\0\nxmp\n4\n${hex}`)),
      ...comment,
      ...pixels,
      ...end,
    ]);
    const blanked = bytesWithoutPlace(png);
    // What is left is the PNG without them, every other chunk as it was.
    expect([...blanked]).toEqual([
      ...[0x89, ...ascii('PNG\r\n\x1a\n')],
      ...ihdr,
      ...comment,
      ...pixels,
      ...end,
    ]);
    expect(crcsOf(blanked)).toEqual(chunksOf(blanked).map(crcOfChunk));
  });

  it('blanks a PSD’s EXIF, IPTC and XMP resources', () => {
    const resource = (id: number, data: number[] | Uint8Array) => [
      ...ascii('8BIM'),
      id >> 8,
      id & 0xff,
      0,
      0,
      ...[0, 0, data.length >> 8, data.length & 0xff],
      ...data,
      ...(data.length % 2 ? [0] : []),
    ];
    const resources = [
      ...resource(
        0x0404,
        iptc([
          [26, 'KR-26'],
          [27, 'Haeundae Beach'],
          [90, 'Seoul'],
          [120, 'At dusk'],
        ]),
      ),
      ...resource(0x0422, tiff(false)),
      ...resource(
        0x0424,
        new TextEncoder().encode(
          '<x:xmpmeta><rdf:Description photoshop:City="Busan"/></x:xmpmeta>',
        ),
      ),
    ];
    const psd = new Uint8Array([
      ...ascii('8BPS'),
      ...[0, 1, 0, 0, 0, 0, 0, 0, 0, 3],
      ...[0, 0, 0, 1, 0, 0, 0, 1, 0, 8, 0, 3],
      ...[0, 0, 0, 0],
      ...[0, 0, resources.length >> 8, resources.length & 0xff],
      ...resources,
      ...[0, 0, 0, 0, 0, 0],
    ]);
    const blanked = bytesWithoutPlace(psd);
    expect(blanked.length).toBe(psd.length);
    const exifAt = latin(psd).indexOf('MM\0*');
    expect(readExif(psd.subarray(exifAt)).gps).toBeDefined();
    expect(readExif(blanked.subarray(exifAt))).toEqual(noPlace);
    const text = latin(blanked);
    expect(text).not.toMatch(/Seoul|Busan|KR-26|Haeundae/);
    expect(text).toContain('At dusk');
  });

  it('blanks every file in a ZIP, and the ZIP still reads', async () => {
    const jpegFile = new Blob([jpeg() as Uint8Array<ArrayBuffer>]);
    const tiffFile = new Blob([tiff() as Uint8Array<ArrayBuffer>]);
    const zip = await createZip([
      { name: 'a.jpg', blob: jpegFile },
      { name: 'pages/b.tif', blob: tiffFile },
    ]);
    const out = await fileWithoutPlace(
      new Blob([zip], { type: 'application/zip' }),
    );
    expect(out.type).toBe('application/zip');
    const files = await readZip(out);
    expect([...files.keys()]).toEqual(['a.jpg', 'pages/b.tif']);
    for (const file of files.values()) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      expect(readFileMetadata(bytes).gps).toBeUndefined();
      expect(readFileMetadata(bytes).camera).toBe('FUJIFILM X-T5');
    }
  });
});
