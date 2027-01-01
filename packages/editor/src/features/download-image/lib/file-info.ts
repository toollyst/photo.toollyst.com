import type { ExportedShot, KeywordEntry, PhotoInfo } from '@photo/doc';
import { avifHeadLength, avifSaying } from '@photo/engine';

import { md5, md5Hex } from '../../../shared/lib/md5';
import {
  described,
  extendedNote,
  extendedOf,
  packetOf,
  type Said,
  saidOf,
  xmpParts,
} from '../../../shared/lib/xmp';
import { crc32 } from '../../../shared/lib/zip';
import { exifOf, shotEntries } from './exif';
import { iptcRecords } from './iptc';
import { intoTiff } from './tiff-info';

/*
 * What was said about a photo, and how it was taken where that is asked for,
 * put in the file it exports, where each format keeps it: a JPEG and a TIFF
 * as XMP, as IPTC's records (picture desks and older programs read only
 * those) and as EXIF, a PNG, a WebP and an AVIF as XMP and EXIF, a PDF as
 * XMP. The picture itself is never read, whatever its size. Other formats
 * (OpenEXR) are saved as they are.
 */

/** What goes in a file: the words, null when there are none, and its EXIF. */
type Put = { said: Said | null; shot: ExportedShot };

const exifFor = ({ said, shot }: Put) =>
  exifOf(shot, { creator: said?.creator, copyright: said?.copyright });

const encoder = new TextEncoder();
const latin1 = new TextDecoder('latin1');

const ascii = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));

const u16 = (value: number) => [value >> 8, value & 0xff];
const u32 = (value: number) => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
];
const le32 = (value: number) => u32(value).reverse();

const read = async (blob: Blob, from: number, to: number) =>
  new Uint8Array(await blob.slice(from, to).arrayBuffer());

type Bytes = Uint8Array<ArrayBuffer>;

/** All of `parts`' bytes one after another. */
function joined(...parts: (Uint8Array | readonly number[])[]): Bytes {
  const out = new Uint8Array(
    parts.reduce((sum, { length }) => sum + length, 0),
  );
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// JPEG.

/** The most a segment holds after its length. */
const SEGMENT = 65_533;
const XMP_HEAD = ascii('http://ns.adobe.com/xap/1.0/\0');
const EXIF_HEAD = ascii('Exif\0\0');
const MORE_HEAD = ascii('http://ns.adobe.com/xmp/extension/\0');
const PHOTOSHOP_HEAD = ascii('Photoshop 3.0\0');

const segment = (marker: number, ...parts: (Uint8Array | number[])[]) => {
  const body = joined(...parts);
  return joined([0xff, marker, ...u16(body.length + 2)], body);
};

/** The XMP in as many segments as it takes: keywords too many for the first go in those after it. */
function xmpSegments(said: Said): Bytes[] {
  const { words, keywords } = xmpParts(said);
  const whole = encoder.encode(packetOf([...words, ...keywords]));
  if (whole.length <= SEGMENT - XMP_HEAD.length) {
    return [segment(0xe1, XMP_HEAD, whole)];
  }
  const more = encoder.encode(extendedOf(keywords));
  const guid = md5Hex(more);
  const segments = [
    segment(
      0xe1,
      XMP_HEAD,
      encoder.encode(packetOf([...words, extendedNote(guid)])),
    ),
  ];
  // Each says which it is of, how long that is, and where in it this goes.
  const room = SEGMENT - MORE_HEAD.length - 40;
  for (let at = 0; at < more.length; at += room) {
    segments.push(
      segment(
        0xe1,
        MORE_HEAD,
        ascii(guid),
        u32(more.length),
        u32(at),
        more.subarray(at, at + room),
      ),
    );
  }
  return segments;
}

/** One of Photoshop's image resources. */
const resource = (id: number, data: Uint8Array) =>
  joined(
    ascii('8BIM'),
    u16(id),
    [0, 0],
    u32(data.length),
    data,
    data.length % 2 ? [0] : [],
  );

/** The IPTC records in Photoshop's resources, with their digest: a reader sees they say what the XMP does. */
function iptcSegments(said: Said): Bytes[] {
  const records = iptcRecords(said);
  const resources = joined(
    resource(0x0404, records),
    resource(0x0425, md5(records)),
  );
  const room = SEGMENT - PHOTOSHOP_HEAD.length;
  const segments: Bytes[] = [];
  for (let at = 0; at < resources.length; at += room) {
    segments.push(
      segment(0xed, PHOTOSHOP_HEAD, resources.subarray(at, at + room)),
    );
  }
  return segments;
}

async function intoJpeg(blob: Blob, put: Put) {
  const { said } = put;
  const exif = exifFor(put);
  // After the JFIF segment when there is one, as cameras write it.
  const head = await read(blob, 2, 6);
  const at =
    head[0] === 0xff && head[1] === 0xe0 ? 4 + ((head[2] << 8) | head[3]) : 2;
  return new Blob(
    [
      blob.slice(0, at),
      ...(exif ? [segment(0xe1, EXIF_HEAD, exif)] : []),
      ...(said ? [...xmpSegments(said), ...iptcSegments(said)] : []),
      blob.slice(at),
    ],
    { type: blob.type },
  );
}

const packetFor = (said: Said) => {
  const { words, keywords } = xmpParts(said);
  return encoder.encode(packetOf([...words, ...keywords]));
};

// PNG.

async function pngChunk(kind: string, data: Uint8Array) {
  const body = joined(ascii(kind), data);
  return joined(u32(data.length), body, u32(await crc32(new Blob([body]))));
}

async function intoPng(blob: Blob, put: Put) {
  const exif = exifFor(put);
  const chunks = [
    ...(exif ? [await pngChunk('eXIf', exif)] : []),
    ...(put.said
      ? [
          // Keyword, no compression, no language or translated keyword: then the text.
          await pngChunk(
            'iTXt',
            joined(
              ascii('XML:com.adobe.xmp\0'),
              [0, 0, 0, 0],
              packetFor(put.said),
            ),
          ),
        ]
      : []),
  ];
  // Right after IHDR (8 + 25 bytes), before the pixels.
  return new Blob([blob.slice(0, 33), ...chunks, blob.slice(33)], {
    type: blob.type,
  });
}

// WebP.

/** The flags of an extended WebP's header. */
const HAS_XMP = 0x04;
const HAS_EXIF = 0x08;
const HAS_ALPHA = 0x10;

/** The header an extended WebP needs, for one that is only a picture; null when it can't be told. */
async function extendedHeader(blob: Blob): Promise<Bytes | null> {
  const bytes = await read(blob, 12, 12 + 8 + 10);
  const kind = latin1.decode(bytes.subarray(0, 4));
  const data = bytes.subarray(8);
  let width: number;
  let height: number;
  let flags = 0;
  if (kind === 'VP8 ') {
    // After its frame tag and start code.
    width = (data[6] | (data[7] << 8)) & 0x3fff;
    height = (data[8] | (data[9] << 8)) & 0x3fff;
  } else if (kind === 'VP8L') {
    const bits = data[1] | (data[2] << 8) | (data[3] << 16) | (data[4] << 24);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
    if ((bits >> 28) & 1) flags |= HAS_ALPHA;
  } else return null;
  return joined(
    ascii('VP8X'),
    le32(10),
    [flags, 0, 0, 0],
    le32(width - 1).slice(0, 3),
    le32(height - 1).slice(0, 3),
  );
}

async function intoWebp(blob: Blob, put: Put) {
  const chunkOf = (kind: string, data: Uint8Array) =>
    joined(ascii(kind), le32(data.length), data, data.length % 2 ? [0] : []);
  const exif = exifFor(put);
  // After the picture, the EXIF before the XMP.
  const chunks = [
    ...(exif ? [chunkOf('EXIF', exif)] : []),
    ...(put.said ? [chunkOf('XMP ', packetFor(put.said))] : []),
  ];
  let first: Bytes;
  let rest: number;
  const head = await read(blob, 12, 30);
  if (latin1.decode(head.subarray(0, 4)) === 'VP8X') {
    first = head;
    rest = 30;
  } else {
    const made = await extendedHeader(blob);
    if (!made) return null;
    first = made;
    rest = 12;
  }
  first[8] |= (exif ? HAS_EXIF : 0) | (put.said ? HAS_XMP : 0);
  const size =
    4 +
    first.length +
    (blob.size - rest) +
    chunks.reduce((sum, { length }) => sum + length, 0);
  return new Blob(
    [
      ascii('RIFF'),
      Uint8Array.from(le32(size)),
      ascii('WEBP'),
      first,
      blob.slice(rest),
      ...chunks,
    ],
    { type: blob.type },
  );
}

// AVIF.

async function intoAvif(blob: Blob, put: Put) {
  const length = avifHeadLength(await read(blob, 0, 64));
  if (!length) return null;
  const { head, tail } = avifSaying(await read(blob, 0, length), blob.size, {
    exif: exifFor(put),
    xmp: put.said && packetFor(put.said),
  });
  return new Blob([head, blob.slice(length), tail], { type: blob.type });
}

// TIFF.

const intoTiffOf = (blob: Blob, { said, shot }: Put) =>
  intoTiff(blob, (form) => {
    const entries = shotEntries(shot, form, {
      creator: said?.creator,
      copyright: said?.copyright,
    });
    if (!said) return entries;
    const packet = packetFor(said);
    const records = iptcRecords(said);
    return [
      ...entries,
      { tag: 700, type: 1, count: packet.length, value: packet },
      { tag: 33_723, type: 7, count: records.length, value: records },
    ];
  });

// PDF.

/** Text in a PDF's own dictionary: UTF-16 with its mark, in hex. */
const pdfText = (text: string) =>
  `<FEFF${[...Array(text.length).keys()]
    .map((i) => text.charCodeAt(i).toString(16).padStart(4, '0'))
    .join('')}>`;

/** A PDF of ours read at its end: where its objects are, and what its trailer says. */
async function pdfEnd(blob: Blob) {
  const tail = latin1.decode(
    await read(blob, Math.max(0, blob.size - 2048), blob.size),
  );
  const found = [
    ...tail.matchAll(/trailer\s*<<([\s\S]*?)>>\s*startxref\s+(\d+)\s+%%EOF/g),
  ].at(-1);
  if (!found) return null;
  const [, trailer, at] = found;
  const xref = Number(at);
  const root = Number(trailer.match(/\/Root (\d+) 0 R/)?.[1]);
  const size = Number(trailer.match(/\/Size (\d+)/)?.[1]);
  const start = latin1.decode(await read(blob, xref, xref + 40));
  const table = start.match(/^xref\s+0 \d+\s?\n/);
  if (!root || !size || !table) return null;
  /** An object's dictionary, and its stream when it has one. */
  const object = async (id: number) => {
    const row = xref + table[0].length + id * 20;
    const place = Number(latin1.decode(await read(blob, row, row + 10)));
    const text = latin1.decode(await read(blob, place, place + 65_536));
    const body = text.match(
      /^\d+ 0 obj\s*<<([\s\S]*?)>>\s*(stream\r?\n|endobj)/,
    );
    if (!body) return null;
    const length = Number(body[1].match(/\/Length (\d+)/)?.[1] ?? 0);
    const from = place + body[0].length;
    return {
      entries: body[1].trim(),
      stream:
        body[2] === 'endobj' ? null : await read(blob, from, from + length),
    };
  };
  return { trailer, xref, root, size, object };
}

/** Writes over a PDF at its end, as the format lets a file be changed: what it was stays as it is. */
async function intoPdf(blob: Blob, said: Said) {
  const end = await pdfEnd(blob);
  const catalog = end && (await end.object(end.root));
  if (!end || !catalog) return null;
  const { words, keywords } = xmpParts(said);
  let packet = packetFor(said);
  // One that has its own (PDF/X) keeps what it says: ours beside it, its title in its place.
  const own = Number(catalog.entries.match(/\/Metadata (\d+) 0 R/)?.[1] ?? 0);
  const before = own ? await end.object(own) : null;
  if (before?.stream) {
    const parts = words.filter((part) => !part.startsWith('<dc:title>'));
    packet = encoder.encode(
      new TextDecoder()
        .decode(before.stream)
        .replace(
          '</rdf:RDF>',
          () => `${described([...parts, ...keywords])}</rdf:RDF>`,
        ),
    );
  }
  const metadata = own || end.size;
  let size = own ? end.size : end.size + 1;
  const objects = new Map<number, Uint8Array>();
  objects.set(
    metadata,
    joined(
      ascii(
        `${metadata} 0 obj\n<< /Type /Metadata /Subtype /XML /Length ${packet.length} >>\nstream\n`,
      ),
      packet,
      ascii('\nendstream\nendobj\n'),
    ),
  );
  if (!own) {
    objects.set(
      end.root,
      ascii(
        `${end.root} 0 obj\n<< ${catalog.entries} /Metadata ${metadata} 0 R >>\nendobj\n`,
      ),
    );
  }
  let trailer = end.trailer.replace(/\/Size \d+/, '').trim();
  if (!trailer.includes('/Info')) {
    const info = [
      said.title && `/Title ${pdfText(said.title)}`,
      said.creator && `/Author ${pdfText(said.creator)}`,
      said.caption && `/Subject ${pdfText(said.caption)}`,
      said.keywords.length && `/Keywords ${pdfText(said.keywords.join(', '))}`,
    ].filter(Boolean);
    if (info.length) {
      objects.set(
        size,
        ascii(`${size} 0 obj\n<< ${info.join(' ')} >>\nendobj\n`),
      );
      trailer += ` /Info ${size} 0 R`;
      size += 1;
    }
  }
  let at = blob.size;
  const parts: Uint8Array[] = [];
  let table = 'xref\n';
  for (const [id, bytes] of [...objects].sort(([a], [b]) => a - b)) {
    parts.push(bytes);
    table += `${id} 1\n${String(at).padStart(10, '0')} 00000 n \n`;
    at += bytes.length;
  }
  return new Blob(
    [
      blob,
      ...(parts as BlobPart[]),
      `${table}trailer\n<< /Size ${size} ${trailer} /Prev ${end.xref} >>\nstartxref\n${at}\n%%EOF\n`,
    ],
    { type: blob.type },
  );
}

/**
 * The exported file with what was said about the photo in it, and how it
 * was taken (`shot`), where its format holds it (JPEG, PNG, WebP, AVIF,
 * TIFF, PDF); the file as it was otherwise.
 */
export async function withInfo(
  blob: Blob,
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[] = [],
  shot: ExportedShot = {},
): Promise<Blob> {
  const put = { said: saidOf(info, keywordList), shot };
  const { said } = put;
  if (!said && !exifFor(put)) return blob;
  const head = await read(blob, 0, 12);
  const is = latin1.decode(head);
  const made =
    head[0] === 0xff && head[1] === 0xd8
      ? intoJpeg(blob, put)
      : head[0] === 0x89 && is.slice(1, 4) === 'PNG'
        ? intoPng(blob, put)
        : is.startsWith('RIFF') && is.endsWith('WEBP')
          ? intoWebp(blob, put)
          : is.startsWith('%PDF')
            ? said && intoPdf(blob, said)
            : is.endsWith('ftypavif')
              ? intoAvif(blob, put)
              : is.startsWith('II') || is.startsWith('MM')
                ? intoTiffOf(blob, put)
                : null;
  return (await made) ?? blob;
}
