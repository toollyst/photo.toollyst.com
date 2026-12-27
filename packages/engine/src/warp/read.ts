import type { Steps } from '../selection/edging/plane';
import type { LiquifyField } from './field';

/*
 * A picture read through a displacement field: each pixel shows the
 * picture where the field says. Older layers read it between four pixels,
 * which leaves what is moved softer than it was (0.82 of its fine texture
 * half a pixel on); newer ones between sixteen (Catmull and Rom's curve,
 * 0.94, and even gradients stay even), and of many where the picture is
 * drawn together, so that nothing jags. Rows by rows, so a large picture is
 * read in parts, on several threads. Pure.
 */

/** A part of a picture: `data` has its pixels (RGBA) from (`left`, `top`) on, `wide` a row. */
export type PartOfPicture = {
  data: Uint8ClampedArray | Float32Array;
  left: number;
  top: number;
  wide: number;
  high: number;
};

/** Whole rows or parts of them: left and top in it, right and bottom past it. */
export type ReadBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type ReadBy = {
  /** Between sixteen pixels, not four. */
  sharp?: boolean;
  /** Past the picture is nothing; its edge goes on there when left out. */
  clear?: boolean;
  /** Where the picture lies when it isn't all of `size`, from its first pixel: a view of it. */
  view?: ReadView;
};

/** A view of a picture: cells of the field to one of its pixels, where they begin, and what of it the picture is on. */
export type ReadView = {
  kx: number;
  ky: number;
  /** The field's place at the view's first corner, in cells. */
  x: number;
  y: number;
  /** The pixels the picture is on, whole ones: past them its edge goes on. */
  within: ReadBox;
};

/** Moved less than this many pixels, one stays as it is. */
const STILL = 1e-3;
/** Drawn together more than this, a pixel is read in several places. */
const TOGETHER = 1.5;
const MOST = 4;

/** Catmull and Rom's weights of the four pixels round a place, `GRAIN` places between two. */
const GRAIN = 1024;
const WEIGHTS = new Float32Array((GRAIN + 1) * 4);
for (let i = 0; i <= GRAIN; i++) {
  const t = i / GRAIN;
  WEIGHTS[i * 4] = ((-0.5 * t + 1) * t - 0.5) * t;
  WEIGHTS[i * 4 + 1] = (1.5 * t - 2.5) * t * t + 1;
  WEIGHTS[i * 4 + 2] = ((-1.5 * t + 2) * t + 0.5) * t;
  WEIGHTS[i * 4 + 3] = (0.5 * t - 0.5) * t * t;
}

/** The part of a `width` × `height` picture that `box` of the result reads, with what is read round a place. */
export function readFrom(
  field: LiquifyField,
  width: number,
  height: number,
  box: ReadBox,
): ReadBox {
  const kx = field.width / width;
  const ky = field.height / height;
  const [l, t, r, b] = field.touched;
  const from = (at: number, k: number, least: number) =>
    Math.max(least, Math.floor((at + 0.5) * k - 0.5));
  const to = (at: number, k: number, most: number) =>
    Math.min(most, Math.ceil((at + 0.5) * k - 0.5));
  let [left, top, right, bottom] = [0, 0, 0, 0];
  for (let y = from(box.top, ky, t); y <= to(box.bottom - 1, ky, b); y++) {
    const row = y * field.width;
    for (let x = from(box.left, kx, l); x <= to(box.right - 1, kx, r); x++) {
      const dx = field.dx[row + x];
      const dy = field.dy[row + x];
      if (dx < left) left = dx;
      else if (dx > right) right = dx;
      if (dy < top) top = dy;
      else if (dy > bottom) bottom = dy;
    }
  }
  const held = (at: number, most: number) => Math.min(most, Math.max(0, at));
  return {
    left: held(Math.floor(box.left + left / kx) - 3, width - 1),
    top: held(Math.floor(box.top + top / ky) - 3, height - 1),
    right: held(Math.ceil(box.right + right / kx) + 3, width),
    bottom: held(Math.ceil(box.bottom + bottom / ky) + 3, height),
  };
}

/**
 * `box` of a `width` × `height` picture read through a field, into `out`
 * (RGBA, `box` alone). `part` has at least what `readFrom` says of it.
 */
export function* readSteps(
  part: PartOfPicture,
  field: LiquifyField,
  { width, height }: { width: number; height: number },
  box: ReadBox,
  out: Uint8ClampedArray | Float32Array,
  { sharp = false, clear = false, view }: ReadBy = {},
): Steps<void> {
  const { data, wide } = part;
  const fw = field.width;
  const fh = field.height;
  const kx = view?.kx ?? fw / width;
  const ky = view?.ky ?? fh / height;
  const [ox, oy] = [view?.x ?? 0, view?.y ?? 0];
  const {
    left: least,
    top: highest,
    right: most,
    bottom: lowest,
  } = view?.within ?? { left: 0, top: 0, right: width, bottom: height };
  const count = box.right - box.left;
  // Where each column falls between the field's.
  const cells = new Int32Array(count);
  const next = new Int32Array(count);
  const shares = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const at = Math.min(
      fw - 1,
      Math.max(0, (box.left + i + 0.5) * kx + ox - 0.5),
    );
    cells[i] = Math.floor(at);
    next[i] = Math.min(fw - 1, cells[i] + 1);
    shares[i] = at - cells[i];
  }
  const { dx, dy } = field;
  const stride = wide * 4;
  /** Where pixel (x, y) of the picture is in `data`. */
  const at = (x: number, y: number) =>
    ((y - part.top) * wide + x - part.left) * 4;
  /** Which columns' pixels are drawn together, and how many places each is read in. */
  const many = sharp ? new Uint8Array(fw) : null;
  let manyOf = -1;
  // Told once: what is solid all over needn't be asked at every place.
  let solid = sharp;
  for (let row = 0; solid && row < part.high; row++) {
    const end = (row + 1) * stride;
    for (let i = row * stride + 3; i < end; i += 4) {
      if (data[i] !== 255) {
        solid = false;
        break;
      }
    }
    if (row % 64 === 63) yield;
  }
  const sum = new Float64Array(4);
  /** Adds what is at (sx, sy) between four pixels, by how solid each is. */
  const add = (sx: number, sy: number) => {
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const u = sx - x0;
    const v = sy - y0;
    for (let k = 0; k < 4; k++) {
      let x = x0 + (k & 1);
      let y = y0 + (k >> 1);
      if (x < least || y < highest || x >= most || y >= lowest) {
        if (clear) continue;
        x = Math.min(most - 1, Math.max(least, x));
        y = Math.min(lowest - 1, Math.max(highest, y));
      }
      const i = at(x, y);
      const share = (k & 1 ? u : 1 - u) * (k >> 1 ? v : 1 - v);
      const a = data[i + 3] * share;
      sum[0] += data[i] * a;
      sum[1] += data[i + 1] * a;
      sum[2] += data[i + 2] * a;
      sum[3] += a;
    }
  };
  const put = (o: number, times: number) => {
    const a = sum[3];
    if (a > 0) {
      out[o] = sum[0] / a;
      out[o + 1] = sum[1] / a;
      out[o + 2] = sum[2] / a;
    }
    out[o + 3] = a / times;
  };
  for (let y = box.top; y < box.bottom; y++) {
    const fy = Math.min(fh - 1, Math.max(0, (y + 0.5) * ky + oy - 0.5));
    const j = Math.floor(fy);
    const v = fy - j;
    const above = j * fw;
    const below = Math.min(fh - 1, j + 1) * fw;
    if (many && manyOf !== j) {
      manyOf = j;
      const from = cells[0];
      const to = cells[count - 1];
      for (let i = from; i <= to; i++) {
        const right = Math.min(fw - 1, i + 1);
        // How far apart in the picture two neighbors of the result read.
        const across = Math.hypot(
          1 + dx[above + right] - dx[above + i],
          dy[above + right] - dy[above + i],
        );
        const down = Math.hypot(
          dx[below + i] - dx[above + i],
          1 + dy[below + i] - dy[above + i],
        );
        const by = Math.max(across, down);
        many[i] = by > TOGETHER ? Math.min(MOST, Math.ceil(by)) : 1;
      }
    }
    let o = (y - box.top) * count * 4;
    for (let n = 0; n < count; n++, o += 4) {
      const x = box.left + n;
      const i = cells[n];
      const i1 = next[n];
      const u = shares[n];
      const ddx =
        ((dx[above + i] * (1 - u) + dx[above + i1] * u) * (1 - v) +
          (dx[below + i] * (1 - u) + dx[below + i1] * u) * v) /
        kx;
      const ddy =
        ((dy[above + i] * (1 - u) + dy[above + i1] * u) * (1 - v) +
          (dy[below + i] * (1 - u) + dy[below + i1] * u) * v) /
        ky;
      if (Math.abs(ddx) < STILL && Math.abs(ddy) < STILL) {
        const k = at(x, y);
        out[o] = data[k];
        out[o + 1] = data[k + 1];
        out[o + 2] = data[k + 2];
        out[o + 3] = data[k + 3];
        continue;
      }
      let sx = x + ddx;
      let sy = y + ddy;
      if (!clear) {
        sx = Math.min(most - 1, Math.max(least, sx));
        sy = Math.min(lowest - 1, Math.max(highest, sy));
      }
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const times = many ? many[i] : 1;
      if (times > 1) {
        // Read all over what falls on the pixel.
        const [ax, ay, bx, by] = [
          1 + dx[above + i1] - dx[above + i],
          dy[above + i1] - dy[above + i],
          dx[below + i] - dx[above + i],
          1 + dy[below + i] - dy[above + i],
        ];
        sum.fill(0);
        for (let q = 0; q < times; q++) {
          const down = (q + 0.5) / times - 0.5;
          for (let p = 0; p < times; p++) {
            const across = (p + 0.5) / times - 0.5;
            add(sx + ax * across + bx * down, sy + ay * across + by * down);
          }
        }
        put(o, times * times);
        continue;
      }
      if (
        sharp &&
        x0 > least &&
        y0 > highest &&
        x0 < most - 2 &&
        y0 < lowest - 2
      ) {
        let k = at(x0 - 1, y0 - 1);
        const p = Math.round((sx - x0) * GRAIN) * 4;
        const q = Math.round((sy - y0) * GRAIN) * 4;
        const w0 = WEIGHTS[p];
        const w1 = WEIGHTS[p + 1];
        const w2 = WEIGHTS[p + 2];
        const w3 = WEIGHTS[p + 3];
        let r = 0;
        let g = 0;
        let b = 0;
        let whole = solid;
        if (!whole) {
          whole = true;
          for (let row = 0; row < 4; row++) {
            const a = k + row * stride + 3;
            if (
              data[a] !== 255 ||
              data[a + 4] !== 255 ||
              data[a + 8] !== 255 ||
              data[a + 12] !== 255
            ) {
              whole = false;
              break;
            }
          }
        }
        for (let row = 0; whole && row < 4; row++, k += stride) {
          const w = WEIGHTS[q + row];
          r +=
            w *
            (data[k] * w0 +
              data[k + 4] * w1 +
              data[k + 8] * w2 +
              data[k + 12] * w3);
          g +=
            w *
            (data[k + 1] * w0 +
              data[k + 5] * w1 +
              data[k + 9] * w2 +
              data[k + 13] * w3);
          b +=
            w *
            (data[k + 2] * w0 +
              data[k + 6] * w1 +
              data[k + 10] * w2 +
              data[k + 14] * w3);
        }
        // Where something ends, between four: no light goes past its edge.
        if (whole) {
          out[o] = r;
          out[o + 1] = g;
          out[o + 2] = b;
          out[o + 3] = 255;
          continue;
        }
      }
      sum.fill(0);
      add(sx, sy);
      put(o, 1);
    }
    yield;
  }
}
