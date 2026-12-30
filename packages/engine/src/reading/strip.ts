import type { TextBox } from './lines';

/*
 * One line of text cut out of its picture, set level. Pure.
 */

export type Strip = { data: Uint8ClampedArray; width: number; height: number };

/** The line, level, `high` pixels tall and at most `most` wide: each pixel the mean of what it covers. */
export function stripOf(
  picture: Strip,
  line: TextBox,
  high: number,
  most = Number.POSITIVE_INFINITY,
): Strip {
  const width = Math.min(
    most,
    Math.max(1, Math.round((line.width / line.height) * high)),
  );
  const stepX = line.width / width;
  const stepY = line.height / high;
  const manyX = Math.max(1, Math.ceil(stepX));
  const manyY = Math.max(1, Math.ceil(stepY));
  const cos = Math.cos((line.angle * Math.PI) / 180);
  const sin = Math.sin((line.angle * Math.PI) / 180);
  const data = new Uint8ClampedArray(width * high * 4);
  const { data: from, width: w, height: h } = picture;
  const count = manyX * manyY;
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b] = [0, 0, 0];
      for (let j = 0; j < manyY; j++) {
        const across = (y + (j + 0.5) / manyY) * stepY - line.height / 2;
        for (let i = 0; i < manyX; i++) {
          const along = (x + (i + 0.5) / manyX) * stepX - line.width / 2;
          const px = Math.min(
            w - 1,
            Math.max(0, line.x + along * cos - across * sin - 0.5),
          );
          const py = Math.min(
            h - 1,
            Math.max(0, line.y + along * sin + across * cos - 0.5),
          );
          const [left, top] = [Math.floor(px), Math.floor(py)];
          const [fx, fy] = [px - left, py - top];
          const a = (top * w + left) * 4;
          const right = left + 1 < w ? 4 : 0;
          const down = top + 1 < h ? w * 4 : 0;
          const [wa, wb, wc, wd] = [
            (1 - fx) * (1 - fy),
            fx * (1 - fy),
            (1 - fx) * fy,
            fx * fy,
          ];
          const mean = (c: number) =>
            from[a + c] * wa +
            from[a + right + c] * wb +
            from[a + down + c] * wc +
            from[a + down + right + c] * wd;
          r += mean(0);
          g += mean(1);
          b += mean(2);
        }
      }
      const to = (y * width + x) * 4;
      data[to] = r / count;
      data[to + 1] = g / count;
      data[to + 2] = b / count;
      data[to + 3] = 255;
    }
  }
  return { data, width, height: high };
}
