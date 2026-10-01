/*
 * Reads the few EXIF fields people care about for privacy: the camera, when
 * the photo was taken, and whether it records where. JPEG only, which is where
 * cameras and phones write them.
 */

export type PhotoMetadata = {
  camera?: string;
  /** "2026-09-29 18:35" */
  taken?: string;
  /** The photo records GPS coordinates. */
  location: boolean;
};

const TAG = {
  make: 0x010f,
  model: 0x0110,
  exifIfd: 0x8769,
  gpsIfd: 0x8825,
  dateTimeOriginal: 0x9003,
  gpsLatitude: 0x0002,
} as const;

/** Bytes per value, by TIFF type. */
const TYPE_SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
};

type Entry = { type: number; count: number; at: number };

function parseTiff(view: DataView, start: number): PhotoMetadata | null {
  const little = view.getUint16(start) === 0x4949;
  const u16 = (at: number) => view.getUint16(start + at, little);
  const u32 = (at: number) => view.getUint32(start + at, little);

  const readIfd = (at: number): Map<number, Entry> => {
    const entries = new Map<number, Entry>();
    const count = u16(at);
    for (let i = 0; i < count; i++) {
      const base = at + 2 + i * 12;
      const type = u16(base + 2);
      const size = (TYPE_SIZES[type] ?? 1) * u32(base + 4);
      entries.set(u16(base), {
        type,
        count: u32(base + 4),
        at: size <= 4 ? base + 8 : u32(base + 8),
      });
    }
    return entries;
  };
  const text = (entry: Entry | undefined) => {
    if (entry?.type !== 2) return undefined;
    let out = '';
    for (let i = 0; i < entry.count; i++) {
      const code = view.getUint8(start + entry.at + i);
      if (!code) break;
      out += String.fromCharCode(code);
    }
    return out.trim() || undefined;
  };

  const ifd0 = readIfd(u32(4));
  const make = text(ifd0.get(TAG.make));
  const model = text(ifd0.get(TAG.model));
  const camera =
    make && model && !model.toLowerCase().startsWith(make.toLowerCase())
      ? `${make} ${model}`
      : (model ?? make);

  const exifAt = ifd0.get(TAG.exifIfd);
  const exif = exifAt ? readIfd(u32(exifAt.at)) : undefined;
  const date = text(exif?.get(TAG.dateTimeOriginal));
  const taken = date?.replace(
    /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}).*/,
    '$1-$2-$3 $4:$5',
  );

  const gpsAt = ifd0.get(TAG.gpsIfd);
  const location = gpsAt ? readIfd(u32(gpsAt.at)).has(TAG.gpsLatitude) : false;

  return camera || taken || location ? { camera, taken, location } : null;
}

/** The photo's metadata, or null when it has none worth showing. */
export async function readMetadata(blob: Blob): Promise<PhotoMetadata | null> {
  if (blob.type !== 'image/jpeg') return null;
  try {
    // EXIF sits near the start of the file.
    const view = new DataView(await blob.slice(0, 256 * 1024).arrayBuffer());
    if (view.getUint16(0) !== 0xffd8) return null;
    for (let at = 2; at + 10 <= view.byteLength; ) {
      const marker = view.getUint16(at);
      if (marker >> 8 !== 0xff || marker === 0xffda) break;
      const isExif = marker === 0xffe1 && view.getUint32(at + 4) === 0x45786966; // "Exif"
      if (isExif) return parseTiff(view, at + 10);
      at += 2 + view.getUint16(at + 2);
    }
  } catch {
    // Damaged or cut-off metadata: show none rather than fail.
  }
  return null;
}
