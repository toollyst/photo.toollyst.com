import {
  GAIN_MAP_XMP,
  type GainMapNumbers,
  gainMapXmp,
  hdrInFront,
  isoMetadata,
  readGainMapXmp,
  readIsoMetadata,
} from './gain-map';
import {
  type JpegSegment,
  joined,
  jpegSegment,
  jpegSegments,
  latin1,
  mpfOf,
  mpfSegment,
  mpfSet,
  startsWith,
} from './jpeg-segments';

/*
 * A JPEG with a gain map: the ordinary picture, and after its end a second
 * JPEG that is the gain map, which programs that don't know it never look
 * at. Where it is and how to read it are said both ways: ISO 21496-1
 * (APP2) and Ultra HDR (XMP), as Google asks of who writes one, and MPF
 * for the place. Read from either, ISO first; a file whose marks are
 * broken, or of a version this doesn't know, has no gain map: it opens as
 * its front picture. Pure, on the file's bytes.
 */

type Bytes = Uint8Array<ArrayBuffer>;

export const ISO_MARK = 'urn:iso:std:iso:ts:21496:-1\0';
export const XMP_MARK = 'http://ns.adobe.com/xap/1.0/\0';
const CONTAINER = 'http://ns.google.com/photos/1.0/container/';
const ITEM = `${CONTAINER}item/`;

/** A JPEG's XMP, or null. */
export function jpegXmp(
  bytes: Uint8Array,
  segments: readonly JpegSegment[],
): { segment: JpegSegment; text: string } | null {
  const segment = segments.find(
    (each) => each.marker === 0xe1 && startsWith(bytes, each, XMP_MARK),
  );
  if (!segment) return null;
  const text = new TextDecoder().decode(
    bytes.subarray(segment.body + XMP_MARK.length, segment.end),
  );
  return { segment, text };
}

/** What the front picture's XMP says for Ultra HDR: a gain map of `length` bytes follows it. */
export const containerDescription = (length: number) =>
  `<rdf:Description rdf:about="" xmlns:Container="${CONTAINER}" xmlns:Item="${ITEM}" xmlns:hdrgm="${GAIN_MAP_XMP}" hdrgm:Version="1.0"><Container:Directory><rdf:Seq><rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/></rdf:li><rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${length}"/></rdf:li></rdf:Seq></Container:Directory></rdf:Description>`;

const xmpSegment = (text: string) =>
  jpegSegment(0xe1, latin1(XMP_MARK), new TextEncoder().encode(text));

/** A JPEG with `segments` put after its JFIF header (or its start). */
function withSegments(jpeg: Uint8Array, segments: Uint8Array[]): Bytes {
  const own = jpegSegments(jpeg)?.segments ?? [];
  const at = own[0]?.marker === 0xe0 ? own[0].end : 2;
  return joined([jpeg.subarray(0, at), ...segments, jpeg.subarray(at)]);
}

/** One JPEG of the front picture `base` and its gain map `gain`, both JPEGs. */
export function gainMapJpeg(
  base: Uint8Array,
  gain: Uint8Array,
  numbers: GainMapNumbers,
): Bytes {
  const iso = isoMetadata(numbers);
  const second = withSegments(gain, [
    xmpSegment(gainMapXmp(numbers)),
    jpegSegment(0xe2, latin1(ISO_MARK), iso),
  ]);
  const first = withSegments(base, [
    xmpSegment(
      `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${containerDescription(second.length)}</rdf:RDF></x:xmpmeta>`,
    ),
    // Its versions alone: the numbers are the gain map's.
    jpegSegment(0xe2, latin1(ISO_MARK), iso.subarray(0, 4)),
    mpfSegment(second.length),
  ]);
  mpfSet(first, first.length);
  return joined([first, second]);
}

/** The numbers a gain map JPEG says of itself: ISO's, else Ultra HDR's; null when it says none it can be read by. */
function numbersOf(gain: Uint8Array): GainMapNumbers | null {
  const segments = jpegSegments(gain)?.segments;
  if (!segments) return null;
  const iso = segments.find(
    (each) =>
      each.marker === 0xe2 &&
      startsWith(gain, each, ISO_MARK) &&
      each.end - each.body > ISO_MARK.length + 4,
  );
  if (iso) {
    const read = readIsoMetadata(
      gain.subarray(iso.body + ISO_MARK.length, iso.end),
    );
    if (read) return read;
  }
  const xmp = jpegXmp(gain, segments);
  return xmp && readGainMapXmp(xmp.text);
}

/** Whether the front picture's own marks say there is a gain map: nothing more of an ordinary JPEG is read. */
function saysGainMap(
  head: Uint8Array,
  segments: readonly JpegSegment[],
): boolean {
  if (
    segments.some(
      (each) => each.marker === 0xe2 && startsWith(head, each, ISO_MARK),
    )
  ) {
    return true;
  }
  const xmp = jpegXmp(head, segments);
  return !!xmp?.text.includes(GAIN_MAP_XMP);
}

/** Where the pictures after the first are said to be, as places in the file. */
function secondsOf(
  head: Uint8Array,
  segments: readonly JpegSegment[],
  size: number,
): { start: number; end: number }[] {
  const mpf = mpfOf(head);
  const said = (mpf?.entries.slice(1) ?? []).map(({ size: length, place }) => {
    const start = (mpf?.origin ?? 0) + place;
    return { start, end: start + length };
  });
  // Without MPF, Ultra HDR's list: its pictures are the file's end, in order.
  const items = [
    ...(jpegXmp(head, segments)?.text ?? '').matchAll(
      /<[\w.-]+:Item\b[^>]*?>/g,
    ),
  ];
  let end = size;
  for (const [item] of items.reverse()) {
    const length = Number(/:Length\s*=\s*["'](\d+)["']/.exec(item)?.[1] ?? 0);
    if (!length || /:Semantic\s*=\s*["']Primary["']/.test(item)) continue;
    said.push({ start: end - length, end });
    end -= length;
  }
  return said.filter(({ start, end }) => start > 0 && end <= size);
}

/** A JPEG file's gain map: a JPEG of its own, and how to read it. */
export type JpegGainMap = { gain: Blob; numbers: GainMapNumbers };

/** The bytes a file's start is read by. */
const HEAD = 64 * 1024;

/** A JPEG's start, up to its picture's data; null when `file` is none. */
export async function jpegHead(
  file: Blob,
): Promise<{ head: Bytes; segments: JpegSegment[] } | null> {
  let length = HEAD;
  for (;;) {
    const head = new Uint8Array(await file.slice(0, length).arrayBuffer());
    const read = jpegSegments(head);
    if (!read) return null;
    if (!read.needs || head.length >= file.size) {
      return { head, segments: read.segments };
    }
    length = Math.max(length * 2, read.needs + HEAD);
  }
}

/** The gain map in a JPEG file, or null: none, or marks that can't be read, or a front picture that is HDR itself. */
export async function jpegGainMap(file: Blob): Promise<JpegGainMap | null> {
  const start = await jpegHead(file);
  if (!start || !saysGainMap(start.head, start.segments)) return null;
  for (const { start: at, end } of secondsOf(
    start.head,
    start.segments,
    file.size,
  )) {
    const gain = file.slice(at, end, 'image/jpeg');
    const own = await jpegHead(gain);
    const numbers = own && numbersOf(own.head);
    if (numbers) return hdrInFront(numbers) ? null : { gain, numbers };
  }
  return null;
}

/** The turn a JPEG's Exif says a viewer gives it: 1 (none) to 8. */
export function jpegOrientation(
  bytes: Uint8Array,
  segments: readonly JpegSegment[],
): number {
  const exif = segments.find(
    (each) => each.marker === 0xe1 && startsWith(bytes, each, 'Exif\0\0'),
  );
  if (!exif) return 1;
  const origin = exif.body + 6;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (origin + 8 > exif.end) return 1;
  const little = bytes[origin] === 0x49;
  const directory = origin + view.getUint32(origin + 4, little);
  if (directory + 2 > exif.end) return 1;
  const count = view.getUint16(directory, little);
  for (let i = 0; i < count; i++) {
    const at = directory + 2 + i * 12;
    if (at + 12 > exif.end) return 1;
    if (view.getUint16(at, little) !== 0x0112) continue;
    const turn = view.getUint16(at + 8, little);
    return turn >= 1 && turn <= 8 ? turn : 1;
  }
  return 1;
}

const ICC_MARK = 'ICC_PROFILE\0';

/** The profile a JPEG embeds, put together from its segments; null when it has none, or not all of it. */
export function jpegIcc(
  bytes: Uint8Array,
  segments: readonly JpegSegment[],
): Uint8Array | null {
  const parts = segments
    .filter((each) => each.marker === 0xe2 && startsWith(bytes, each, ICC_MARK))
    .map((each) => {
      const at = each.body + ICC_MARK.length;
      return {
        number: bytes[at],
        count: bytes[at + 1],
        data: bytes.subarray(at + 2, each.end),
      };
    })
    .sort((a, b) => a.number - b.number);
  return parts.length && parts.length === parts[0].count
    ? joined(parts.map(({ data }) => data))
    : null;
}
