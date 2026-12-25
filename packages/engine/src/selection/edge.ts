import { type Affine, invertAffine } from '../core/affine';
import type { Rect, Size } from '../core/types';

/*
 * The line round a selection as the screen shows it (marching ants): where
 * its mask crosses half, found for the pixels of the screen, whatever the
 * zoom. Zoomed in, along the corners of the picture's pixels; zoomed out,
 * where the pixels under one of the screen's are not all in or all out, so
 * a line a pixel thin on a large photo still shows. What it costs is the
 * screen's size, never how many pieces the selection is in. Pure: the
 * selection worker runs it, Vitest checks it in Node.
 */

/** A pixel (or a square of them) has some in the selection, from half on. */
const IN = 1;
/** … and some out of it. */
const OUT = 2;
const BOTH = IN | OUT;

/** A selection's mask, ready to look at from any distance. */
export type MaskLevels = {
  width: number;
  height: number;
  /**
   * Whether each pixel is in or out, a byte each; then each square of two
   * by two of the level before, in, out or both, up to one square.
   */
  levels: Uint8Array[];
  /** The box round what is in, in pixels; null when nothing is by half or more. */
  bounds: Rect | null;
  /** The same round what is out. */
  outside: Rect | null;
  /** Nothing is out: every pixel is in by half or more. */
  full: boolean;
};

/** The box round what is found, a row after another. */
class Bounds {
  private left = Number.POSITIVE_INFINITY;
  private right = -1;
  private top = -1;
  private bottom = -1;

  row(y: number, from: number, to: number) {
    if (from < this.left) this.left = from;
    if (to > this.right) this.right = to;
    if (this.top < 0) this.top = y;
    this.bottom = y;
  }

  get box(): Rect | null {
    const { left, right, top, bottom } = this;
    return right < 0
      ? null
      : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
  }
}

/** Reads a mask, a byte a pixel (0 none of it, 255 all of it); `mask` is taken over. */
export function maskLevels(
  mask: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): MaskLevels {
  const first = new Uint8Array(mask.buffer, mask.byteOffset, mask.byteLength);
  const [within, without] = [new Bounds(), new Bounds()];
  for (let y = 0, p = 0; y < height; y++) {
    let from = -1;
    let to = -1;
    let [out, last] = [-1, -1];
    for (let x = 0; x < width; x++, p++) {
      if (first[p] >= 128) {
        first[p] = IN;
        if (from < 0) from = x;
        to = x;
      } else {
        first[p] = OUT;
        if (out < 0) out = x;
        last = x;
      }
    }
    if (to >= 0) within.row(y, from, to);
    if (last >= 0) without.row(y, out, last);
  }
  const levels = [first];
  let [w, h] = [width, height];
  while (w > 1 || h > 1) {
    const under = levels[levels.length - 1];
    const [across, down] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    const over = new Uint8Array(across * down);
    for (let y = 0; y < down; y++) {
      const a = 2 * y * w;
      const b = 2 * y + 1 < h ? a + w : a;
      const at = y * across;
      for (let x = 0; x < w >> 1; x++) {
        const i = 2 * x;
        over[at + x] =
          under[a + i] | under[a + i + 1] | under[b + i] | under[b + i + 1];
      }
      if (w & 1) over[at + across - 1] = under[a + w - 1] | under[b + w - 1];
    }
    levels.push(over);
    [w, h] = [across, down];
  }
  return {
    width,
    height,
    levels,
    full: levels[levels.length - 1][0] === IN,
    bounds: within.box,
    outside: without.box,
  };
}

/** Whether a pixel is in the selection; one off the picture is not. */
export const maskHolds = (
  { width, height, levels }: Pick<MaskLevels, 'width' | 'height' | 'levels'>,
  x: number,
  y: number,
): boolean =>
  x >= 0 &&
  y >= 0 &&
  x < width &&
  y < height &&
  levels[0][Math.floor(y) * width + Math.floor(x)] === IN;

/** What of the picture the screen shows, and where, in the screen's own pixels. */
export type EdgeView = {
  /** The size of what is drawn on. */
  width: number;
  height: number;
  /** Where the picture's top left falls on it. */
  left: number;
  top: number;
  /** The screen's pixels to one of the picture's. */
  scaleX: number;
  scaleY: number;
  /** How thick the line is, an even number. */
  line: number;
  /** The selection pushed by this many of the picture's pixels since the mask was made. */
  by?: { x: number; y: number };
  /** Or moved, scaled and turned since: a map of the picture's pixels. */
  map?: Affine;
};

/** A view's pixels are halved this often at most. */
export const HALVINGS = 2;

/** The same view in pixels twice as wide, so many times: each a quarter of the work, for while a hand moves. */
export function halved(view: EdgeView, times = 1): EdgeView {
  if (!times) return view;
  const width = Math.ceil(view.width / 2 ** times);
  const height = Math.ceil(view.height / 2 ** times);
  const [x, y] = [width / view.width, height / view.height];
  return {
    ...view,
    width,
    height,
    left: view.left * x,
    top: view.top * y,
    scaleX: view.scaleX * x,
    scaleY: view.scaleY * y,
  };
}

/** The view of a mask of the screen's own pixels, or of larger ones. */
export const onScreen = (view: EdgeView, mask: Size = view): EdgeView => ({
  ...view,
  left: 0,
  top: 0,
  scaleX: view.width / mask.width,
  scaleY: view.height / mask.height,
  by: undefined,
  map: undefined,
});

/** What of a mask a view at its own size, or larger, goes by. */
type OwnLevel = Pick<MaskLevels, 'width' | 'height' | 'levels'>;

/** A mask as a view shows it once it went through the view's map: one of the screen's own pixels, seen as they are (`onScreen`). */
export function mappedMask(mask: MaskLevels, view: EdgeView): OwnLevel {
  const { width, height, left, top, scaleX, scaleY, map } = view;
  const back = map && invertAffine(map);
  const seen = new Uint8Array(width * height).fill(OUT);
  const mapped = { width, height, levels: [seen] };
  if (!back) return mapped;
  const [a, b, c, d, e, f] = back;
  const pixels = mask.levels[0];
  // Where each of a row's falls, but for how far down the row is.
  const across = new Float64Array(width);
  const down = new Float64Array(width);
  for (let x = 0; x < width; x++) {
    const px = (x + 0.5 - left) / scaleX;
    across[x] = a * px + e;
    down[x] = b * px + f;
  }
  for (let y = 0, p = 0; y < height; y++) {
    const py = (y + 0.5 - top) / scaleY;
    const [right, under] = [c * py, d * py];
    for (let x = 0; x < width; x++, p++) {
      const at = across[x] + right;
      const row = down[x] + under;
      if (!(at >= 0 && row >= 0 && at < mask.width && row < mask.height)) {
        continue;
      }
      seen[p] = pixels[Math.trunc(row) * mask.width + Math.trunc(at)];
    }
  }
  return mapped;
}

/** One axis of the view: which of the mask's pixels each of the screen's shows. */
function axis(
  count: number,
  start: number,
  scale: number,
  size: number,
  by: number,
) {
  /** The pixel under the middle; −1 off the picture or the mask. */
  const middle = new Int32Array(count);
  /** The first, and the one past the last, that touch it, on both. */
  const from = new Int32Array(count);
  const to = new Int32Array(count);
  /** Whether it is partly off them: that part is out. */
  const off = new Uint8Array(count);
  const least = Math.max(0, by);
  const most = Math.min(size, size + by);
  for (let i = 0; i < count; i++) {
    const m = Math.floor((i + 0.5 - start) / scale);
    middle[i] = m >= least && m < most ? m - by : -1;
    const a = Math.floor((i - start) / scale + 1e-6);
    const b = Math.max(a + 1, Math.ceil((i + 1 - start) / scale - 1e-6));
    const kept = Math.max(a, least);
    const end = Math.min(b, most);
    off[i] = kept > a || end < b ? 1 : 0;
    from[i] = kept < end ? kept - by : 0;
    to[i] = kept < end ? end - by : 0;
  }
  return { middle, from, to, off };
}

/**
 * The line round the selection for one view: 255 on it, 0 elsewhere, a byte
 * for each of the screen's pixels. Along the picture's edge too where the
 * selection reaches it.
 */
export function edgeOf(mask: OwnLevel, view: EdgeView): Uint8Array {
  const { width, height, scaleX, scaleY, by = { x: 0, y: 0 } } = view;
  const across = axis(width, view.left, scaleX, mask.width, by.x);
  const down = axis(height, view.top, scaleY, mask.height, by.y);
  const reach = Math.max(1, Math.round(view.line / 2));

  // What is under each one's middle, and the line where in meets out.
  const middle = new Uint8Array(width * height);
  const pixels = mask.levels[0];
  for (let y = 0; y < height; y++) {
    const row = down.middle[y];
    const at = y * width;
    if (row < 0) {
      middle.fill(OUT, at, at + width);
      continue;
    }
    // Zoomed in, rows of the same pixels are the same.
    if (y > 0 && down.middle[y - 1] === row) {
      middle.copyWithin(at, at - width, at);
      continue;
    }
    const start = row * mask.width;
    for (let x = 0; x < width; x++) {
      const column = across.middle[x];
      middle[at + x] = column < 0 ? OUT : pixels[start + column];
    }
  }
  const near = around(middle, width, height, reach, reach);
  const edge = new Uint8Array(width * height);
  for (let i = 0; i < edge.length; i++) if (near[i] === BOTH) edge[i] = 255;

  // One of the picture's pixels to one of the screen's or more: that is all.
  if (scaleX >= 1 && scaleY >= 1) return edge;

  // Several under one: what its middle doesn't tell of (thin as a line).
  const lost = new Uint8Array(width * height);
  let any = false;
  const zoom = Math.max(scaleX, scaleY);
  // Squares at most half as wide as what one of the screen's pixels shows.
  const level = Math.min(
    mask.levels.length - 1,
    Math.max(0, Math.floor(Math.log2(1 / zoom)) - 1),
  );
  const squares = mask.levels[level];
  const wide = Math.ceil(mask.width / 2 ** level);
  const column = new Uint8Array(wide);
  const first = across.from.reduce(
    (least, value, i) =>
      across.to[i] > value ? Math.min(least, value >> level) : least,
    wide,
  );
  const last = across.to.reduce(
    (most, value) => Math.max(most, Math.ceil(value / 2 ** level)),
    0,
  );
  for (let y = 0; y < height; y++) {
    if (down.to[y] <= down.from[y]) continue;
    column.fill(down.off[y] ? OUT : 0, first, last);
    const end = Math.ceil(down.to[y] / 2 ** level);
    for (let row = down.from[y] >> level; row < end; row++) {
      const start = row * wide;
      for (let x = first; x < last; x++) column[x] |= squares[start + x];
    }
    const at = y * width;
    for (let x = 0; x < width; x++) {
      if (edge[at + x] || across.to[x] <= across.from[x]) continue;
      let seen = across.off[x] ? OUT : 0;
      const stop = Math.ceil(across.to[x] / 2 ** level);
      for (let k = across.from[x] >> level; k < stop; k++) seen |= column[k];
      if (seen === BOTH) {
        lost[at + x] = 1;
        any = true;
      }
    }
  }
  if (!any) return edge;
  const thick = around(lost, width, height, reach - 1, reach);
  for (let i = 0; i < edge.length; i++) if (thick[i]) edge[i] = 255;
  return edge;
}

/** Everything within `before` to the left and above and `after` to the right and below, together. */
export function around(
  of: Uint8Array,
  width: number,
  height: number,
  before: number,
  after: number,
): Uint8Array {
  const rows = new Uint8Array(of.length);
  for (let y = 0; y < height; y++) {
    const at = y * width;
    for (let x = 0; x < width; x++) {
      let seen = 0;
      const end = Math.min(width - 1, x + after);
      for (let k = Math.max(0, x - before); k <= end; k++) seen |= of[at + k];
      rows[at + x] = seen;
    }
  }
  const out = new Uint8Array(of.length);
  for (let y = 0; y < height; y++) {
    const at = y * width;
    const end = Math.min(height - 1, y + after);
    for (let k = Math.max(0, y - before); k <= end; k++) {
      const from = k * width;
      for (let x = 0; x < width; x++) out[at + x] |= rows[from + x];
    }
  }
  return out;
}
