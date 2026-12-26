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
export const MOST_PARTS = 64;

/**
 * Which of a hole's parts are filled as one: those whose boxes, each grown
 * by a share of its size, meet, and all of them past `MOST_PARTS`. For each
 * box the index of one of its group.
 */
export function nearGroups(boxes: readonly PixelBox[]): number[] {
  if (boxes.length > MOST_PARTS) return boxes.map(() => 0);
  const group = boxes.map((_, i) => i);
  const root = (i: number): number => {
    while (group[i] !== i) {
      group[i] = group[group[i]];
      i = group[i];
    }
    return i;
  };
  const reach = boxes.map((box) => NEAR * Math.max(box.width, box.height));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const gap = Math.max(reach[i], reach[j]) - 1;
      const apart =
        a.x > b.x + b.width + gap ||
        b.x > a.x + a.width + gap ||
        a.y > b.y + b.height + gap ||
        b.y > a.y + a.height + gap;
      if (!apart) group[root(i)] = root(j);
    }
  }
  return boxes.map((_, i) => root(i));
}

export type Regions = {
  boxes: PixelBox[];
  /** For each pixel its part, from 1; 0 outside of the hole. */
  labels: Int32Array;
  /** Of so many separate things that it is one part, whatever they are. */
  speckled: boolean;
};

/**
 * The hole's parts (8-connected, then those near each other together):
 * each part's box in order of where it starts, and for each pixel its part,
 * from 1 (0 outside the hole).
 */
export function holeRegions(
  hole: Uint8Array,
  width: number,
  height: number,
): Regions {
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

  const groups = nearGroups(
    found.map(({ left, top, right, bottom }) => ({
      x: left,
      y: top,
      width: right - left + 1,
      height: bottom - top + 1,
    })),
  );

  // Each group's box, numbered in order of its first part.
  const number = new Map<number, number>();
  const boxes: { left: number; top: number; right: number; bottom: number }[] =
    [];
  const partOf = found.map((box, i) => {
    const key = groups[i];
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
    speckled: found.length > MOST_PARTS,
  };
}
