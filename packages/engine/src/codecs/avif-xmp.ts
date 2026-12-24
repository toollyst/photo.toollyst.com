import { box, full, u16, u32 } from './heif-boxes';
import { type Box, boxesIn, type HeifItems, heifItemsOf } from './heif-items';
import { joined, latin1 } from './jpeg-segments';

/*
 * XMP put in a finished AVIF, as libavif writes it: a `mime` item beside
 * the pictures, said to be about the one the file opens as (`cdsc`). The
 * pictures, a gain map and what the file says of them stay as they are;
 * only where their data is moves. Pure, on the bytes.
 */

const XMP = 'application/rdf+xml';

/** The item that holds the XMP about the picture the file opens as. */
const xmpItemOf = ({ items, references, primary }: HeifItems) =>
  items.find(
    ({ id, content }) =>
      content === XMP &&
      references.some(
        ({ type, from, to }) =>
          type === 'cdsc' && from === id && to.includes(primary),
      ),
  );

/** The groups' ids (`grpl`): of one space with the items'. */
const groupIds = (bytes: Uint8Array, view: DataView, grpl: Box | undefined) =>
  (grpl ? boxesIn(bytes, view, grpl.start, grpl.end) : null)?.map(({ start }) =>
    view.getUint32(start + 4),
  ) ?? [];

/**
 * The AVIF with the XMP `write` gives, told what the file said before
 * (null: nothing), which it takes the place of. Null where it can't be put
 * in with the rest kept: a sequence, an item kept some way we don't read,
 * a file that can't be read.
 */
export function avifWithXmp(
  given: Uint8Array,
  write: (before: string | null) => string,
): Uint8Array<ArrayBuffer> | null {
  const bytes = given.slice();
  const view = new DataView(bytes.buffer);
  const file = heifItemsOf(bytes);
  const top = boxesIn(bytes, view, 0, bytes.length, true) ?? [];
  const metaPlace = top.findIndex(({ type }) => type === 'meta');
  const meta = top[metaPlace];
  // A sequence says where its frames are as well.
  if (!file || !meta || top.some(({ type }) => type === 'moov')) return null;
  const from = top[metaPlace - 1]?.end ?? 0;
  const parts = boxesIn(bytes, view, meta.start + 4, meta.end) ?? [];
  const part = (type: string) => parts.find((each) => each.type === type);
  const [iinf, iloc, idat, iref] = ['iinf', 'iloc', 'idat', 'iref'].map(part);
  if (!iinf || !iloc) return null;
  const located =
    bytes[iloc.start] < 2
      ? view.getUint16(iloc.start + 6)
      : view.getUint32(iloc.start + 6);
  const said = xmpItemOf(file);
  const id =
    said?.id ??
    Math.max(
      ...file.items.map((item) => item.id),
      ...groupIds(bytes, view, part('grpl')),
    ) + 1;
  if (located !== file.placesOf.size || id > 0xffff) return null;

  // What it said before is read, then gone from where it was.
  const old = file.placesOf.get(said?.id ?? 0) ?? [];
  const before = said
    ? new TextDecoder().decode(
        joined(old.map(({ start, end }) => bytes.subarray(start, end))),
      )
    : null;
  for (const { start, end } of old) bytes.fill(0, start, end);
  const xmp = new TextEncoder().encode(write(before));

  /** That the XMP is about the picture, its ids as wide as the list's (`version`). */
  const about = (version: number) =>
    version === 0
      ? box('cdsc', u16(id, 1, file.primary))
      : box('cdsc', u32(id), u16(1), u32(file.primary));

  const others = [...file.placesOf].filter(([item]) => item !== id);
  /** The `meta` box, itself and the XMP after it `moved` bytes longer than the old one. */
  const metaWith = (moved: number) => {
    const entries = others.map(([item, places]) => {
      // In the box's own data (`idat`), or anywhere in the file.
      const own = places.some(
        ({ start }) => idat && start >= idat.start && start < idat.end,
      );
      return joined([
        u16(item, own ? 1 : 0, 0, places.length),
        ...places.map(({ start, end }) =>
          u32(
            own && idat
              ? start - idat.start
              : start < from
                ? start
                : start + moved,
            end - start,
          ),
        ),
      ]);
    });
    const at = meta.end + moved - xmp.length;
    const boxes = parts.map(({ type, start, end }) => {
      const body = bytes.subarray(start, end);
      if (type === 'iloc') {
        return full(
          'iloc',
          0x01000000,
          u16(0x4400, entries.length + 1),
          ...entries,
          u16(id, 0, 0, 1),
          u32(at, xmp.length),
        );
      }
      if (type === 'iinf' && !said) {
        const short = body[0] === 0;
        return box(
          'iinf',
          body.subarray(0, 4),
          short
            ? u16(view.getUint16(start + 4) + 1)
            : u32(view.getUint32(start + 4) + 1),
          body.subarray(short ? 6 : 8),
          full('infe', 0x02000000, u16(id, 0), latin1(`mimeXMP\0${XMP}\0`)),
        );
      }
      if (type === 'iref' && !said) return box('iref', body, about(body[0]));
      return box(type, body);
    });
    return box(
      'meta',
      bytes.subarray(meta.start, meta.start + 4),
      ...boxes,
      ...(iref || said ? [] : [full('iref', 0, about(0))]),
    );
  };
  const data = box('mdat', xmp);
  const moved = metaWith(0).length + data.length - (meta.end - from);
  return joined([
    bytes.subarray(0, from),
    metaWith(moved),
    data,
    bytes.subarray(meta.end),
  ]);
}
