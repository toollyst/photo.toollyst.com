/*
 * RGBA bytes as a 32-bit BMP file: a picture file made at once, without
 * waiting for an encoder, for the benches' assets (a Pixels layer's
 * pixels). A BITMAPV4HEADER with bit fields (alpha too), rows from the
 * top, sRGB. Pure.
 */

const FILE_HEADER = 14;
const INFO_HEADER = 108;

/** The file of a `width` × `height` picture, `rgba` straight, row by row. */
export function bmpOf(
  width: number,
  height: number,
  rgba: ArrayLike<number>,
): Uint8Array<ArrayBuffer> {
  const pixels = width * height * 4;
  const file = new Uint8Array(FILE_HEADER + INFO_HEADER + pixels);
  const view = new DataView(file.buffer);
  file[0] = 0x42;
  file[1] = 0x4d;
  view.setUint32(2, file.length, true);
  view.setUint32(10, FILE_HEADER + INFO_HEADER, true);
  const info = FILE_HEADER;
  view.setUint32(info, INFO_HEADER, true);
  view.setInt32(info + 4, width, true);
  view.setInt32(info + 8, -height, true);
  view.setUint16(info + 12, 1, true);
  view.setUint16(info + 14, 32, true);
  // BI_BITFIELDS.
  view.setUint32(info + 16, 3, true);
  view.setUint32(info + 20, pixels, true);
  view.setUint32(info + 24, 2835, true);
  view.setUint32(info + 28, 2835, true);
  view.setUint32(info + 40, 0x00ff0000, true);
  view.setUint32(info + 44, 0x0000ff00, true);
  view.setUint32(info + 48, 0x000000ff, true);
  view.setUint32(info + 52, 0xff000000, true);
  // 'sRGB'
  view.setUint32(info + 56, 0x73524742, true);
  const start = FILE_HEADER + INFO_HEADER;
  for (let p = 0; p < width * height; p++) {
    const from = p * 4;
    const at = start + from;
    file[at] = rgba[from + 2];
    file[at + 1] = rgba[from + 1];
    file[at + 2] = rgba[from];
    file[at + 3] = rgba[from + 3];
  }
  return file;
}
