/*
 * Photoshop's Quick Selection: brush over a thing, and the selection runs
 * out from the brush until it meets the thing's edges. A geodesic grow:
 * stepping from pixel to pixel costs what the color changes beyond the
 * noise seen under the brush, and every pixel reached for less than a
 * threshold is in. On a copy at most 1024 across (the caller scales it),
 * so a preview selects the same. Pure.
 */

/** The brush's marks: 0–1 points (x, y, x, y …) and a size in % of the short side. */
export type QuickStroke = { points: readonly number[]; size: number };

/** A small binary heap of pixels, or other numbers, by cost. */
export class Heap {
  private items = new Int32Array(1024);
  private costs = new Float32Array(1024);
  size = 0;
  push(item: number, cost: number) {
    if (this.size === this.items.length) {
      const items = new Int32Array(this.size * 2);
      items.set(this.items);
      const costs = new Float32Array(this.size * 2);
      costs.set(this.costs);
      this.items = items;
      this.costs = costs;
    }
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.costs[parent] <= cost) break;
      this.items[i] = this.items[parent];
      this.costs[i] = this.costs[parent];
      i = parent;
    }
    this.items[i] = item;
    this.costs[i] = cost;
  }
  pop(): [number, number] {
    const item = this.items[0];
    const cost = this.costs[0];
    const lastItem = this.items[--this.size];
    const lastCost = this.costs[this.size];
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= this.size) break;
      if (child + 1 < this.size && this.costs[child + 1] < this.costs[child])
        child++;
      if (this.costs[child] >= lastCost) break;
      this.items[i] = this.items[child];
      this.costs[i] = this.costs[child];
      i = child;
    }
    this.items[i] = lastItem;
    this.costs[i] = lastCost;
    return [item, cost];
  }
}

/** The pixels under the strokes, as a mask. */
export function strokeMask(
  strokes: readonly QuickStroke[],
  width: number,
  height: number,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  const short = Math.min(width, height);
  for (const { points, size } of strokes) {
    const r = Math.max(1, (short * size) / 200);
    for (let i = 0; i + 1 < points.length; i += 2) {
      const ax = points[i] * width;
      const ay = points[i + 1] * height;
      const bx = (i + 3 < points.length ? points[i + 2] : points[i]) * width;
      const by =
        (i + 3 < points.length ? points[i + 3] : points[i + 1]) * height;
      const steps = Math.max(
        1,
        Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, r / 2)),
      );
      for (let s = 0; s <= steps; s++) {
        const cx = ax + ((bx - ax) * s) / steps;
        const cy = ay + ((by - ay) * s) / steps;
        for (
          let y = Math.max(0, Math.floor(cy - r));
          y <= Math.min(height - 1, cy + r);
          y++
        ) {
          for (
            let x = Math.max(0, Math.floor(cx - r));
            x <= Math.min(width - 1, cx + r);
            x++
          ) {
            if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) mask[y * width + x] = 1;
          }
        }
      }
    }
  }
  return mask;
}

/** One alpha byte a pixel: 255 where the quick selection reaches. */
export function quickSelect(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  strokes: readonly QuickStroke[],
): Uint8ClampedArray {
  const count = width * height;
  const seeds = strokeMask(strokes, width, height);
  const diff = (p: number, q: number) =>
    Math.max(
      Math.abs(pixels[p * 4] - pixels[q * 4]),
      Math.abs(pixels[p * 4 + 1] - pixels[q * 4 + 1]),
      Math.abs(pixels[p * 4 + 2] - pixels[q * 4 + 2]),
    );
  // The noise under the brush: most steps between brushed pixels are within it.
  const steps: number[] = [];
  for (let p = 0; p < count; p++) {
    if (!seeds[p]) continue;
    if (p % width < width - 1 && seeds[p + 1]) steps.push(diff(p, p + 1));
    if (p + width < count && seeds[p + width]) steps.push(diff(p, p + width));
  }
  steps.sort((a, b) => a - b);
  const noise = Math.max(6, steps[Math.floor(steps.length * 0.9)] ?? 6);
  const threshold = 40;
  const cost = new Float32Array(count).fill(Number.POSITIVE_INFINITY);
  const heap = new Heap();
  for (let p = 0; p < count; p++) {
    if (seeds[p]) {
      cost[p] = 0;
      heap.push(p, 0);
    }
  }
  while (heap.size) {
    const [p, c] = heap.pop();
    if (c > cost[p]) continue;
    const x = p % width;
    const next = [
      x > 0 ? p - 1 : -1,
      x < width - 1 ? p + 1 : -1,
      p >= width ? p - width : -1,
      p + width < count ? p + width : -1,
    ];
    for (const q of next) {
      if (q < 0) continue;
      const step = c + Math.max(0, diff(p, q) - noise);
      if (step < cost[q] && step < threshold) {
        cost[q] = step;
        heap.push(q, step);
      }
    }
  }
  const out = new Uint8ClampedArray(count);
  for (let p = 0; p < count; p++) if (cost[p] < threshold) out[p] = 255;
  return out;
}
