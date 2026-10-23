/*
 * Select Sky's clean-up of what the sky model gives: a sky stands above
 * the rest, so a bright patch the model took for sky well below it (a
 * white helmet, a lit wall) goes unless it is large. Plain arithmetic on
 * the model's grid, no canvas.
 */

/** What counts as sky when the parts are told apart. */
const SKY = 0.5;
/** A part of sky that doesn't reach the top edge stays when at least this share of the picture. */
const LONE_SKY = 0.02;

/**
 * The sky's likelihood (0–1, `width` × `height`), with the parts that
 * neither reach the picture's top edge nor are large taken out. On a grid
 * over more than the picture (a model's view reaching past it), the
 * picture's top is row `top`, and it covers `cells` of the grid.
 */
export function cleanSky(
  sky: Float32Array,
  width: number,
  height: number,
  {
    top: edge = 0,
    cells = width * height,
  }: { top?: number; cells?: number } = {},
): Float32Array {
  const count = width * height;
  const part = new Int32Array(count).fill(-1);
  const keep: boolean[] = [];
  const stack: number[] = [];
  for (let start = 0; start < count; start++) {
    if (part[start] >= 0 || sky[start] < SKY) continue;
    const id = keep.length;
    let size = 0;
    let top = false;
    part[start] = id;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop() as number;
      size++;
      const x = at % width;
      const y = (at - x) / width;
      if (y <= edge) top = true;
      for (const next of [
        x > 0 ? at - 1 : -1,
        x < width - 1 ? at + 1 : -1,
        y > 0 ? at - width : -1,
        y < height - 1 ? at + width : -1,
      ]) {
        if (next >= 0 && part[next] < 0 && sky[next] >= SKY) {
          part[next] = id;
          stack.push(next);
        }
      }
    }
    keep.push(top || size >= LONE_SKY * cells);
  }
  // The soft edge round a kept part stays; round a dropped one it goes.
  const out = new Float32Array(count);
  const near = (at: number): number => {
    const x = at % width;
    const y = (at - x) / width;
    let found = -2;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const id = part[ny * width + nx];
        if (id < 0) continue;
        if (keep[id]) return id;
        found = id;
      }
    }
    return found;
  };
  for (let at = 0; at < count; at++) {
    const id = part[at] >= 0 ? part[at] : near(at);
    // Not by a part: faint sky the model wasn't sure of; it stays.
    out[at] = id === -2 || keep[id] ? sky[at] : 0;
  }
  return out;
}
