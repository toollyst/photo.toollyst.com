import type { ProfileSpec } from '../color/icc';
import {
  D65_XY,
  primariesOf,
  SRGB_CURVE,
  screen,
  type Xy,
} from '../color/profiles';
import { pngChunks } from './apng';
import { type FloatPicture, inflate as platformInflate } from './float-picture';
import type { Inflate } from './tiff';

/*
 * PNG at its full bit depth, for the 32-bit engine: 1, 2, 4, 8 and 16 bits,
 * gray, gray and alpha, RGB, RGBA and palette (its tRNS as alpha), the
 * single-color tRNS of gray and RGB, Adam7 interlacing and all five row
 * filters. Its colors as the file names them: the ICC profile of iCCP, else
 * sRGB when the file says sRGB, else cHRM and gAMA. Reads the default image
 * (an APNG's first frame). Pure: bytes in, floats out.
 */

/** Adam7: each pass's first column and row, and its steps across and down. */
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

/** Samples a pixel for each color type: gray, RGB, palette, gray + alpha, RGBA. */
const SAMPLES: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

const DEPTHS: Record<number, number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Undoes a row's filter in place, `previous` the row above as unfiltered (zeros for the first). */
function unfilter(
  type: number,
  row: Uint8Array,
  previous: Uint8Array,
  bpp: number,
) {
  const n = row.length;
  switch (type) {
    case 0:
      return;
    case 1:
      for (let i = bpp; i < n; i++) row[i] = (row[i] + row[i - bpp]) & 255;
      return;
    case 2:
      for (let i = 0; i < n; i++) row[i] = (row[i] + previous[i]) & 255;
      return;
    case 3:
      for (let i = 0; i < n; i++) {
        const left = i >= bpp ? row[i - bpp] : 0;
        row[i] = (row[i] + ((left + previous[i]) >> 1)) & 255;
      }
      return;
    case 4:
      for (let i = 0; i < n; i++) {
        const left = i >= bpp ? row[i - bpp] : 0;
        const upLeft = i >= bpp ? previous[i - bpp] : 0;
        row[i] = (row[i] + paeth(left, previous[i], upLeft)) & 255;
      }
      return;
    default:
      throw new Error('This PNG has a row filter that doesn’t exist.');
  }
}

/** The colors the file names without a profile; undefined when they are sRGB's (or not named). */
function namedSpace(
  chrm: Uint8Array | undefined,
  gama: Uint8Array | undefined,
): ProfileSpec | undefined {
  if (!chrm && !gama) return undefined;
  const view = (bytes: Uint8Array) =>
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const srgb: Xy[] = [D65_XY, [0.64, 0.33], [0.3, 0.6], [0.15, 0.06]];
  const points =
    chrm && chrm.length >= 32
      ? Array.from(
          { length: 4 },
          (_, i): Xy => [
            view(chrm).getUint32(i * 8) / 100000,
            view(chrm).getUint32(i * 8 + 4) / 100000,
          ],
        )
      : srgb;
  const gamma = gama && gama.length >= 4 ? view(gama).getUint32(0) / 100000 : 0;
  // PNG's own advice: gAMA 1/2.2 with sRGB's chromaticities is sRGB.
  const srgbPoints = points.every((p, i) =>
    p.every((v, k) => Math.abs(v - srgb[i][k]) <= 0.001),
  );
  if (srgbPoints && (!gamma || Math.abs(gamma - 0.45455) <= 0.00001)) {
    return undefined;
  }
  const [white, red, green, blue] = points;
  return screen(
    'PNG chromaticities',
    primariesOf(red, green, blue, white),
    gamma > 0 ? { kind: 'gamma', gamma: 1 / gamma } : SRGB_CURVE,
  );
}

/** A PNG file's default image at its full bit depth, its colors as the file holds them. */
export async function decodePngFloat(
  file: Uint8Array,
  inflate: Inflate = platformInflate,
): Promise<FloatPicture> {
  const chunks = pngChunks(file);
  const header = chunks[0]?.type === 'IHDR' ? chunks[0].data : null;
  if (!header || header.length < 13) throw new Error('Not a PNG file.');
  const view = new DataView(
    header.buffer,
    header.byteOffset,
    header.byteLength,
  );
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const depth = header[8];
  const colorType = header[9];
  const interlaced = header[12] === 1;
  if (!width || !height) throw new Error('The PNG has no picture.');
  if (!DEPTHS[colorType]?.includes(depth)) {
    throw new Error(
      'This PNG’s colors are stored in a way that doesn’t exist.',
    );
  }
  const find = (type: string) => chunks.find((c) => c.type === type)?.data;
  const samples = SAMPLES[colorType];
  const palette = find('PLTE');
  if (colorType === 3 && !palette) throw new Error('This PNG has no palette.');
  const trns = find('tRNS');

  const idat = chunks.filter((c) => c.type === 'IDAT').map((c) => c.data);
  const packed = new Uint8Array(idat.reduce((sum, d) => sum + d.length, 0));
  let at = 0;
  for (const part of idat) {
    packed.set(part, at);
    at += part.length;
  }
  const rows = await inflate(packed);

  const max = 2 ** depth - 1;
  const bitsPerPixel = samples * depth;
  const bpp = Math.max(1, bitsPerPixel >> 3);
  // tRNS for gray and RGB: the one color (raw samples) that is see-through.
  const key =
    trns && (colorType === 0 || colorType === 2)
      ? Array.from(
          { length: samples },
          (_, c) => (trns[c * 2] << 8) | trns[c * 2 + 1],
        )
      : null;
  const data = new Float32Array(width * height * 4);
  const pixel = new Array<number>(samples);
  let offset = 0;
  for (const [x0, y0, dx, dy] of interlaced ? ADAM7 : [[0, 0, 1, 1]]) {
    const across = Math.ceil((width - x0) / dx);
    const down = Math.ceil((height - y0) / dy);
    if (across <= 0 || down <= 0) continue;
    const rowBytes = Math.ceil((across * bitsPerPixel) / 8);
    let previous = new Uint8Array(rowBytes);
    for (let y = 0; y < down; y++) {
      if (offset + 1 + rowBytes > rows.length) {
        throw new Error('This PNG is cut short.');
      }
      const filter = rows[offset];
      const row = rows.slice(offset + 1, offset + 1 + rowBytes);
      offset += 1 + rowBytes;
      unfilter(filter, row, previous, bpp);
      previous = row;
      for (let x = 0; x < across; x++) {
        for (let c = 0; c < samples; c++) {
          const s = x * samples + c;
          if (depth === 16) pixel[c] = (row[s * 2] << 8) | row[s * 2 + 1];
          else if (depth === 8) pixel[c] = row[s];
          else {
            const bit = s * depth;
            pixel[c] = (row[bit >> 3] >> (8 - depth - (bit & 7))) & max;
          }
        }
        const to = ((y0 + y * dy) * width + x0 + x * dx) * 4;
        if (colorType === 3) {
          const i = pixel[0];
          const p = palette as Uint8Array;
          data[to] = (p[i * 3] ?? 0) / 255;
          data[to + 1] = (p[i * 3 + 1] ?? 0) / 255;
          data[to + 2] = (p[i * 3 + 2] ?? 0) / 255;
          data[to + 3] = (trns?.[i] ?? 255) / 255;
          continue;
        }
        const color = samples >= 3;
        data[to] = pixel[0] / max;
        data[to + 1] = pixel[color ? 1 : 0] / max;
        data[to + 2] = pixel[color ? 2 : 0] / max;
        const alpha = samples === 2 || samples === 4;
        data[to + 3] = alpha
          ? pixel[samples - 1] / max
          : key?.every((v, c) => v === pixel[c])
            ? 0
            : 1;
      }
    }
  }

  const picture: FloatPicture = {
    width,
    height,
    data,
    bits: colorType === 3 ? 8 : depth,
  };
  const iccp = find('iCCP');
  if (iccp) {
    // Its name (1–79 bytes), a zero, the method (0: zlib), the profile.
    const end = iccp.indexOf(0);
    if (end > 0 && iccp[end + 1] === 0) {
      // A profile that doesn't inflate is left out, as viewers do.
      const profile = await inflate(iccp.subarray(end + 2)).catch(() => null);
      if (profile) picture.profile = profile;
    }
  } else if (!find('sRGB')) {
    const space = namedSpace(find('cHRM'), find('gAMA'));
    if (space) picture.space = space;
  }
  return picture;
}
