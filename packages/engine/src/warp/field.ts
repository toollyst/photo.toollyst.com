import { finish, type Steps } from '../selection/edging/plane';

/*
 * A displacement field: how far each spot of a picture reads from, on a
 * grid across the whole picture whatever its size, so a quick preview and
 * the full-size result bend the same. Liquify's brushes make one
 * (`brush.ts`), so do a puppet's pins, planes, a face and a body, and the
 * picture is read through it (`read.ts`). Pure.
 */

/** The field's longer side, in its own cells. */
export const FIELD_SIDE = 1024;

/** How far each spot reads from, in cells of the field (`width` × `height`). */
export type LiquifyField = {
  width: number;
  height: number;
  dx: Float32Array;
  dy: Float32Array;
  /** The cells any stroke touched: left, top, right, bottom (inclusive). */
  touched: [number, number, number, number];
};

/**
 * The field's size for an image: its shape, `side` cells across whatever
 * the image's size, so a preview and the full-size result get the same
 * field.
 */
export function fieldSize(width: number, height: number, side = FIELD_SIDE) {
  const scale = side / Math.max(width, height);
  return {
    width: Math.max(2, Math.round(width * scale)),
    height: Math.max(2, Math.round(height * scale)),
  };
}

/** Cells between the spots a smooth field is worked out at. */
const STEP = 4;

/** Which squares between the spots are farther than `within` from what filling them in says, told by how the spots round them bend. */
function tooFar(
  gx: Float32Array,
  gy: Float32Array,
  columns: number,
  rows: number,
  within: number,
): Uint8Array {
  const bends = new Uint8Array(columns * rows);
  const most = 8 * within;
  const at = (k: number, by: number) =>
    Math.hypot(
      gx[k - by] - 2 * gx[k] + gx[k + by],
      gy[k - by] - 2 * gy[k] + gy[k + by],
    );
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const k = j * columns + i;
      const across = i > 0 && i < columns - 1 ? at(k, 1) : 0;
      const down = j > 0 && j < rows - 1 ? at(k, columns) : 0;
      if (across + down <= most) continue;
      // The four squares it is a corner of.
      for (const [di, dj] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        if (i >= di && j >= dj) bends[k - di - dj * columns] = 1;
      }
    }
  }
  return bends;
}

/**
 * The field of a smooth displacement (`at`: how far the spot at a point,
 * in px of an image of `width` × `height`, reads from, in px) within
 * `bounds` (px), zero elsewhere. Smooth (its narrowest part spans dozens of
 * cells), so it is worked out every few cells and filled in between. Null
 * when the bounds miss the image.
 */
export function* smoothSteps(
  width: number,
  height: number,
  bounds: { left: number; top: number; right: number; bottom: number },
  at: (q: { x: number; y: number }) => { x: number; y: number },
  {
    side,
    sharply = [],
    within = Number.POSITIVE_INFINITY,
  }: {
    side?: number;
    /** No farther than about this from what it is, in cells: worked out at every cell where it bends too much to be filled in. */
    within?: number;
    /** Places (px) it turns sharply at: worked out at every cell round them, and right there what it is there. */
    sharply?: readonly { x: number; y: number }[];
  } = {},
): Steps<LiquifyField | null> {
  const step = STEP;
  const size = fieldSize(width, height, side);
  const kx = size.width / width;
  const ky = size.height / height;
  const dx = new Float32Array(size.width * size.height);
  const dy = new Float32Array(size.width * size.height);
  const left = Math.max(0, Math.floor(bounds.left * kx));
  const right = Math.min(size.width - 1, Math.ceil(bounds.right * kx));
  const top = Math.max(0, Math.floor(bounds.top * ky));
  const bottom = Math.min(size.height - 1, Math.ceil(bounds.bottom * ky));
  if (left > right || top > bottom) return null;
  const columns = Math.ceil((right - left) / step) + 1;
  const rows = Math.ceil((bottom - top) / step) + 1;
  const gx = new Float32Array(columns * rows);
  const gy = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = left + i * step;
      const y = top + j * step;
      const d = at({ x: (x + 0.5) / kx, y: (y + 0.5) / ky });
      gx[j * columns + i] = d.x * kx;
      gy[j * columns + i] = d.y * ky;
    }
    yield;
  }
  // Where each column falls between the spots.
  const spots = Array.from({ length: right - left + 1 }, (_, i) => {
    const i0 = Math.min(columns - 1, Math.floor(i / step));
    return { i0, i1: Math.min(columns - 1, i0 + 1), u: i / step - i0 };
  });
  for (let y = top; y <= bottom; y++) {
    const fy = (y - top) / step;
    const j0 = Math.min(rows - 1, Math.floor(fy));
    const v = fy - j0;
    const above = j0 * columns;
    const below = Math.min(rows - 1, j0 + 1) * columns;
    let o = y * size.width + left;
    for (const { i0, i1, u } of spots) {
      dx[o] =
        (gx[above + i0] * (1 - u) + gx[above + i1] * u) * (1 - v) +
        (gx[below + i0] * (1 - u) + gx[below + i1] * u) * v;
      dy[o] =
        (gy[above + i0] * (1 - u) + gy[above + i1] * u) * (1 - v) +
        (gy[below + i0] * (1 - u) + gy[below + i1] * u) * v;
      o++;
    }
  }
  if (within < Number.POSITIVE_INFINITY) {
    const bends = tooFar(gx, gy, columns, rows, within);
    for (let k = 0; k < bends.length; k++) {
      if (!(k % columns)) yield;
      if (!bends[k]) continue;
      const x0 = left + (k % columns) * step;
      const y0 = top + Math.floor(k / columns) * step;
      for (let y = y0; y < Math.min(bottom + 1, y0 + step); y++) {
        for (let x = x0; x < Math.min(right + 1, x0 + step); x++) {
          if (x === x0 && y === y0) continue;
          const d = at({ x: (x + 0.5) / kx, y: (y + 0.5) / ky });
          dx[y * size.width + x] = d.x * kx;
          dy[y * size.width + x] = d.y * ky;
        }
      }
    }
  }
  for (const each of sharply) {
    const [cx, cy] = [Math.floor(each.x * kx), Math.floor(each.y * ky)];
    const far = 2 * step;
    for (
      let y = Math.max(top, cy - far);
      y <= Math.min(bottom, cy + far);
      y++
    ) {
      for (
        let x = Math.max(left, cx - far);
        x <= Math.min(right, cx + far);
        x++
      ) {
        // The four cells it lies between have what it is at itself.
        const there =
          Math.abs(x + 0.5 - each.x * kx) < 1 &&
          Math.abs(y + 0.5 - each.y * ky) < 1;
        const d = at(there ? each : { x: (x + 0.5) / kx, y: (y + 0.5) / ky });
        dx[y * size.width + x] = d.x * kx;
        dy[y * size.width + x] = d.y * ky;
      }
    }
  }
  return { ...size, dx, dy, touched: [left, top, right, bottom] };
}

/** The same, in one go. */
export const smoothField = (
  ...of: Parameters<typeof smoothSteps>
): LiquifyField | null => finish(smoothSteps(...of));

/** Reads a field bilinearly at (x, y) in cells, edges held. */
export function readCells(
  values: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
): number {
  const fx = Math.min(width - 1, Math.max(0, x - 0.5));
  const fy = Math.min(height - 1, Math.max(0, y - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const u = fx - x0;
  const v = fy - y0;
  return (
    (values[y0 * width + x0] * (1 - u) + values[y0 * width + x1] * u) *
      (1 - v) +
    (values[y1 * width + x0] * (1 - u) + values[y1 * width + x1] * u) * v
  );
}

/**
 * The pixels of a `width` × `height` picture a field's strokes may have
 * moved (`left`–`right`, `top`–`bottom`, inclusive).
 */
export function fieldBounds(
  field: Pick<LiquifyField, 'width' | 'height' | 'touched'>,
  width: number,
  height: number,
) {
  const kx = field.width / width;
  const ky = field.height / height;
  const [l, t, r, b] = field.touched;
  return {
    left: Math.max(0, Math.floor(l / kx) - 1),
    right: Math.min(width - 1, Math.ceil((r + 1) / kx) + 1),
    top: Math.max(0, Math.floor(t / ky) - 1),
    bottom: Math.min(height - 1, Math.ceil((b + 1) / ky) + 1),
  };
}

/** A field that moves everything `amount` (0–1) of the way. */
export function eased(field: LiquifyField, amount: number): LiquifyField {
  if (amount >= 1) return field;
  const less = (values: Float32Array) => values.map((v) => v * amount);
  return { ...field, dx: less(field.dx), dy: less(field.dy) };
}
