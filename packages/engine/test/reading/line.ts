import type { TextBox } from '../../src/reading/lines';
import type { Strip } from '../../src/reading/strip';

/** What a picture is at a place, RGB. */
export type Paint = (x: number, y: number) => readonly number[];

/** A picture painted, each pixel the mean of `fine` × `fine` places in it. */
export function painted(
  width: number,
  height: number,
  paint: Paint,
  fine = 4,
): Strip {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (let j = 0; j < fine; j++)
        for (let i = 0; i < fine; i++) {
          const color = paint(x + (i + 0.5) / fine, y + (j + 0.5) / fine);
          for (let c = 0; c < 3; c++) sum[c] += color[c];
        }
      const to = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) data[to + c] = sum[c] / (fine * fine);
      data[to + 3] = 255;
    }
  return { data, width, height };
}

/**
 * Whether a place is in the ink of a line of make-believe letters: posts
 * `stroke` thick and `gap` apart, every other one with a foot, which all
 * stand on one row.
 */
export const inLetters =
  (
    { x, y, width, height, angle }: TextBox,
    { stroke, gap }: { stroke: number; gap: number },
  ) =>
  (px: number, py: number) => {
    const turn = (angle * Math.PI) / 180;
    const along =
      (px - x) * Math.cos(turn) + (py - y) * Math.sin(turn) + width / 2;
    const down =
      (py - y) * Math.cos(turn) - (px - x) * Math.sin(turn) + height / 2;
    if (along < 0 || along >= width || down < 0 || down >= height) return false;
    const post = Math.floor(along / (stroke + gap));
    const foot = post % 2 === 0 && down > height - stroke;
    return along % (stroke + gap) < stroke || foot;
  };
