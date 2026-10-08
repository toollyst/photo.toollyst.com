/*
 * The magic wand: pixels like the one picked. Plain arithmetic on RGBA
 * bytes, so the worker runs it on a canvas's pixels and tests run it on
 * arrays.
 */

/**
 * A mask (RGBA, black, opaque where chosen) of the pixels whose every
 * channel, alpha too, is within `tolerance` (0–255) of the pixel at
 * `x`, `y` (whole pixels). Contiguous: only those joined to it side by side.
 */
export function selectColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  tolerance: number,
  contiguous: boolean,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(width * height * 4);
  if (!width || !height) return out;
  const px = Math.min(width - 1, Math.max(0, Math.floor(x)));
  const py = Math.min(height - 1, Math.max(0, Math.floor(y)));
  const at = (py * width + px) * 4;
  const [r, g, b, a] = [data[at], data[at + 1], data[at + 2], data[at + 3]];
  const like = (index: number) => {
    const i = index * 4;
    return (
      Math.abs(data[i] - r) <= tolerance &&
      Math.abs(data[i + 1] - g) <= tolerance &&
      Math.abs(data[i + 2] - b) <= tolerance &&
      Math.abs(data[i + 3] - a) <= tolerance
    );
  };
  const choose = (index: number) => {
    out[index * 4 + 3] = 255;
  };
  if (!contiguous) {
    for (let index = 0; index < width * height; index++) {
      if (like(index)) choose(index);
    }
    return out;
  }
  // A flood fill from the picked pixel, four ways.
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  let top = 0;
  stack[top++] = py * width + px;
  seen[py * width + px] = 1;
  const visit = (next: number) => {
    if (seen[next]) return;
    seen[next] = 1;
    stack[top++] = next;
  };
  while (top) {
    const index = stack[--top];
    if (!like(index)) continue;
    choose(index);
    const cx = index % width;
    if (cx > 0) visit(index - 1);
    if (cx < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index + width < width * height) visit(index + width);
  }
  return out;
}
