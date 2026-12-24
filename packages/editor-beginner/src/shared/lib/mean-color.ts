/** Pixels read round a place, each way: what a dropper takes. */
export const REACH = 2;

export type Rgb = readonly [red: number, green: number, blue: number];

/** The mean of straight RGBA bytes, each pixel by how much it shows, in whole levels; null when none does. */
export function meanOf(data: Uint8ClampedArray): Rgb | null {
  const sum = [0, 0, 0];
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] * alpha;
    weight += alpha;
  }
  if (!weight) return null;
  const [red, green, blue] = sum.map((value) => Math.round(value / weight));
  return [red, green, blue];
}

let square: OffscreenCanvasRenderingContext2D | null = null;

/** The picture's color round a place (0–1), its own pixels averaged; null where nothing shows. */
export function meanAt(
  picture: ImageBitmap,
  at: { x: number; y: number },
): Rgb | null {
  const side = 2 * REACH + 1;
  square ??= new OffscreenCanvas(side, side).getContext('2d', {
    willReadFrequently: true,
  });
  if (!square) return null;
  const pixel = (share: number, size: number) =>
    Math.min(size - 1, Math.floor(share * size));
  square.clearRect(0, 0, side, side);
  square.drawImage(
    picture,
    REACH - pixel(at.x, picture.width),
    REACH - pixel(at.y, picture.height),
  );
  return meanOf(square.getImageData(0, 0, side, side).data);
}
