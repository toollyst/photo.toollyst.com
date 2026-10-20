import type { PixelBox } from './pixels';

/*
 * The separate parts of a hole to fill, as Photoshop's Remove fills each
 * thing brushed over on its own: people far apart on a path are each filled
 * from what is round them, at their own size, not all at once from a picture
 * shrunk to hold them all. Parts close together (a couple side by side) stay
 * one. Distances are shares of the parts' own sizes, so a preview and the
 * full photo split the same way. Pure.
 */

/** How far apart, in shares of the larger part's longer side, parts stay one. */
const NEAR = 0.25;
/** Past this many parts (a speckled hole), the hole is filled as one. */
const MOST = 64;

/**
 * The hole's parts (8-connected, then those near each other together):
 * each part's box in order of where it starts, and for each pixel its part,
 * from 1 (0 outside the hole).
 */
export function holeRegions(
  hole: Uint8Array,
  width: number,
  height: number,
): { boxes: PixelBox[]; labels: Int32Array } {
  const labels = new Int32Array(width * height);
  const found: { left: number; top: number; right: number; bottom: number }[] =
    [];
  const stack: number[] = [];
  for (let start = 0; start < hole.length; start++) {
    if (!hole[start] || labels[start]) continue;
    const label = found.length + 1;
    const box = { left: width, top: height, right: -1, bottom: -1 };
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop() as number;
      const x = at % width;
      const y = (at - x) / width;
      if (x < box.left) box.left = x;
      if (x > box.right) box.right = x;
      if (y < box.top) box.top = y;
      if (y > box.bottom) box.bottom = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const next = ny * width + nx;
          if (hole[next] && !labels[next]) {
            labels[next] = label;
            stack.push(next);
          }
        }
      }
    }
    found.push(box);
  }

  // Parts whose boxes, each grown by a share of its size, meet are one.
  const group = found.map((_, i) => i);
  const root = (i: number): number => {
    while (group[i] !== i) {
      group[i] = group[group[i]];
      i = group[i];
    }
    return i;
  };
  if (found.length > MOST) {
    for (let i = 1; i < found.length; i++) group[i] = 0;
  } else {
    const reach = found.map(
      (box) =>
        NEAR * Math.max(box.right - box.left + 1, box.bottom - box.top + 1),
    );
    for (let i = 0; i < found.length; i++) {
      for (let j = i + 1; j < found.length; j++) {
        const a = found[i];
        const b = found[j];
        const gap = Math.max(reach[i], reach[j]);
        const apart =
          a.left > b.right + gap ||
          b.left > a.right + gap ||
          a.top > b.bottom + gap ||
          b.top > a.bottom + gap;
        if (!apart) group[root(i)] = root(j);
      }
    }
  }

  // Each group's box, numbered in order of its first part.
  const number = new Map<number, number>();
  const boxes: { left: number; top: number; right: number; bottom: number }[] =
    [];
  const partOf = found.map((box, i) => {
    const key = root(i);
    let n = number.get(key);
    if (n === undefined) {
      n = boxes.length + 1;
      number.set(key, n);
      boxes.push({ ...box });
    } else {
      const merged = boxes[n - 1];
      merged.left = Math.min(merged.left, box.left);
      merged.top = Math.min(merged.top, box.top);
      merged.right = Math.max(merged.right, box.right);
      merged.bottom = Math.max(merged.bottom, box.bottom);
    }
    return n;
  });
  for (let i = 0; i < labels.length; i++) {
    if (labels[i]) labels[i] = partOf[labels[i] - 1];
  }
  return {
    boxes: boxes.map((box) => ({
      x: box.left,
      y: box.top,
      width: box.right - box.left + 1,
      height: box.bottom - box.top + 1,
    })),
    labels,
  };
}
