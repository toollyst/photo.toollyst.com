import {
  exportedKeywords,
  type KeywordEntry,
  type PhotoInfo,
} from '@photo/doc';
import {
  avifWithXmp,
  jpegSegment,
  jpegSegments,
  jpegSpliced,
  jpegXmp,
} from '@photo/engine';

import { crc32 } from '../../../shared/lib/zip';

/*
 * What the person said about a photo, carried in the file it exports as
 * Lightroom does: title, caption, creator, copyright and keywords as XMP
 * (Dublin Core) in a JPEG's APP1 segment, a PNG's iTXt chunk or an AVIF's
 * item, the keywords with what the Keyword List puts them under and their
 * synonyms, and their paths as Lightroom's hierarchical subject. Only what
 * they wrote; never the camera, date or place (a file we draw has none;
 * an unedited photo's is the file it was opened from, with its own, kept
 * from an AI told none by `fileWithoutPlace`). Other formats are saved as
 * they are.
 */

const escapeXml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const alt = (name: string, text: string) =>
  `<dc:${name}><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(text)}</rdf:li></rdf:Alt></dc:${name}>`;

const list = (
  name: string,
  kind: 'Seq' | 'Bag',
  items: string[],
  space = 'dc',
) =>
  `<${space}:${name}><rdf:${kind}>${items
    .map((item) => `<rdf:li>${escapeXml(item)}</rdf:li>`)
    .join('')}</rdf:${kind}></${space}:${name}>`;

/** The XMP packet for what was said; null when nothing a file carries was. */
export function xmpPacket(
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[] = [],
): string | null {
  if (!info) return null;
  const { subjects, paths } = exportedKeywords(keywordList, info.keywords);
  const parts = [
    info.title && alt('title', info.title),
    info.caption && alt('description', info.caption),
    info.creator && list('creator', 'Seq', [info.creator]),
    info.copyright && alt('rights', info.copyright),
    subjects.length > 0 && list('subject', 'Bag', subjects),
    paths.length > 0 && list('hierarchicalSubject', 'Bag', paths, 'lr'),
  ].filter(Boolean);
  if (!parts.length) return null;
  return [
    '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"${
      paths.length ? ' xmlns:lr="http://ns.adobe.com/lightroom/1.0/"' : ''
    }>`,
    ...parts,
    '</rdf:Description></rdf:RDF></x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('');
}

const ascii = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0));

/** The longest XMP a JPEG segment holds. */
const JPEG_ROOM = 65_533 - 29;

/** What the packet says: gone from what a file said before, so it says each once. */
const SAID = [
  'dc:title',
  'dc:description',
  'dc:creator',
  'dc:rights',
  'dc:subject',
  'lr:hierarchicalSubject',
];

/**
 * A file's XMP with the packet's description put in: what the file says
 * besides (that a gain map follows, a camera's words) stays. The packet
 * alone when the file's can't be read.
 */
function mergedXmp(before: string, packet: string): string {
  const end = before.lastIndexOf('</rdf:RDF>');
  const own = /<rdf:Description[\s\S]*<\/rdf:Description>/.exec(packet)?.[0];
  if (end < 0 || !own) return packet;
  const kept = SAID.filter((name) => own.includes(`<${name}>`)).reduce(
    (text, name) =>
      text
        .replace(
          new RegExp(`<${name}\\b[^>]*?(?:/>|>[\\s\\S]*?</${name}>)`, 'g'),
          '',
        )
        .replace(new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'g'), ''),
    before.slice(0, end),
  );
  return `${kept}${own}${before.slice(end)}`;
}

/** The JPEG with the packet in its one XMP segment; a picture kept after it (a gain map) is still found. */
function intoJpeg(bytes: Uint8Array<ArrayBuffer>, packet: string) {
  const segments = jpegSegments(bytes)?.segments ?? [];
  const before = jpegXmp(bytes, segments);
  const xmp = new TextEncoder().encode(
    before ? mergedXmp(before.text, packet) : packet,
  );
  if (xmp.length > JPEG_ROOM) return null;
  // Where it was; else after the JFIF segment when there is one, as cameras write it.
  const [first] = segments;
  const after = first?.marker === 0xe0 ? first.end : 2;
  const { start, end } = before?.segment ?? { start: after, end: after };
  return new Blob(
    [
      jpegSpliced(
        bytes,
        start,
        end,
        jpegSegment(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0'), xmp),
      ),
    ],
    { type: 'image/jpeg' },
  );
}

/** A PNG with the packet in it, its pixels not read: they may be larger than a buffer. */
async function intoPng(file: Blob, packet: Uint8Array<ArrayBuffer>) {
  // Keyword, no compression, no language or translated keyword: then the text.
  const body = new Uint8Array([
    ...ascii('iTXtXML:com.adobe.xmp\0'),
    0,
    0,
    0,
    0,
    ...packet,
  ]);
  const chunk = new Uint8Array(body.length + 8);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, body.length - 4);
  chunk.set(body, 4);
  view.setUint32(body.length + 4, await crc32(new Blob([body])));
  // Right after IHDR (8 + 25 bytes), before the pixels.
  const at = 33;
  return new Blob([file.slice(0, at), chunk, file.slice(at)], {
    type: 'image/png',
  });
}

/** An AVIF with the packet as its one XMP item; its pictures, and a gain map, as they were. */
function intoAvif(bytes: Uint8Array, packet: string) {
  const file = avifWithXmp(bytes, (before) =>
    before === null ? packet : mergedXmp(before, packet),
  );
  return file && new Blob([file], { type: 'image/avif' });
}

/** The bytes `withInfo` puts in an AVIF, or a few more: the packet, and that it is there. */
export function avifInfoBytes(
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[],
): number {
  const packet = xmpPacket(info, keywordList);
  return packet ? new TextEncoder().encode(packet).length + 200 : 0;
}

/** The formats it is put in, as their files say they are. */
const HOLDS_XMP = new Set(['image/jpeg', 'image/png', 'image/avif']);

/**
 * The exported file with what was said about the photo in it, where its
 * format holds XMP (JPEG, PNG, AVIF); the file as it was, not read,
 * otherwise.
 */
export async function withInfo(
  blob: Blob,
  info: PhotoInfo | undefined,
  keywordList: readonly KeywordEntry[] = [],
): Promise<Blob> {
  const packet = xmpPacket(info, keywordList);
  if (!packet) return blob;
  // Another format says it is one: not read at all.
  if (blob.type && !HOLDS_XMP.has(blob.type)) return blob;
  if (blob.type === 'image/avif') {
    return intoAvif(new Uint8Array(await blob.arrayBuffer()), packet) ?? blob;
  }
  const [first, second] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (first === 0x89 && second === 0x50) {
    return intoPng(blob, new TextEncoder().encode(packet));
  }
  if (first !== 0xff || second !== 0xd8) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return intoJpeg(bytes, packet) ?? blob;
}
