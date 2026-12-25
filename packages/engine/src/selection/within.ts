import type { Rect } from '../core/types';
import type { Alpha } from '../style/alpha';

/*
 * A change of a selection made in one part of the picture only, as a
 * designer refines the edge along a roof with a small radius and along a
 * tree line with a large one: the change sees `margin` pixels round the
 * box (what it needs to read), and inside the box it fades in over `soft`
 * pixels from the box's edge, so there is no seam; outside, the selection
 * is as it was. A box side on the picture's edge does not fade. Pure.
 */

/**
 * Whole pixels of `rect` (0–1) on a picture, at least one each way. `slack`:
 * what a side may be past a pixel's edge, in pixels, and still be on it.
 */
function pixelBox(rect: Rect, width: number, height: number, slack: number) {
  const x0 = Math.max(
    0,
    Math.min(width - 1, Math.floor(rect.x * width + slack)),
  );
  const y0 = Math.max(
    0,
    Math.min(height - 1, Math.floor(rect.y * height + slack)),
  );
  const x1 = Math.max(
    x0 + 1,
    Math.min(width, Math.ceil((rect.x + rect.width) * width - slack)),
  );
  const y1 = Math.max(
    y0 + 1,
    Math.min(height, Math.ceil((rect.y + rect.height) * height - slack)),
  );
  return { x0, y0, x1, y1 };
}

/** The `channels`-byte pixels of a box out of a picture `width` wide. */
function cropBytes(
  data: Uint8ClampedArray,
  width: number,
  channels: number,
  box: { x0: number; y0: number; x1: number; y1: number },
): Uint8ClampedArray {
  const w = box.x1 - box.x0;
  const out = new Uint8ClampedArray(w * (box.y1 - box.y0) * channels);
  for (let y = box.y0; y < box.y1; y++) {
    const from = (y * width + box.x0) * channels;
    out.set(
      data.subarray(from, from + w * channels),
      (y - box.y0) * w * channels,
    );
  }
  return out;
}

/**
 * `alpha` with `change` made inside `within` only. `pixels` (RGBA the
 * alpha's size), when the change reads the picture, is cut to the same
 * part. `margin` and `soft` are pixels, and so is `slack` (`pixelBox`): a
 * crop leaves a box a hair off its pixels.
 */
export function changeWithin(
  alpha: Alpha,
  pixels: Uint8ClampedArray | null,
  within: Rect,
  margin: number,
  soft: number,
  change: (alpha: Alpha, pixels: Uint8ClampedArray | null) => Alpha,
  slack = 0,
): Alpha {
  const { width, height } = alpha;
  // Wholly off the picture, as a crop may leave it, there is nothing to change.
  if (
    within.x >= 1 ||
    within.y >= 1 ||
    within.x + within.width <= 0 ||
    within.y + within.height <= 0
  ) {
    return alpha;
  }
  const inner = pixelBox(within, width, height, slack);
  const reach = Math.max(0, Math.ceil(margin));
  const outer = {
    x0: Math.max(0, inner.x0 - reach),
    y0: Math.max(0, inner.y0 - reach),
    x1: Math.min(width, inner.x1 + reach),
    y1: Math.min(height, inner.y1 + reach),
  };
  const w = outer.x1 - outer.x0;
  const h = outer.y1 - outer.y0;
  const changed = change(
    { data: cropBytes(alpha.data, width, 1, outer), width: w, height: h },
    pixels ? cropBytes(pixels, width, 4, outer) : null,
  );
  const fade = Math.max(1, soft);
  // Sides on the picture's edge reach on for ever: nothing past them to meet.
  const from = (at: number, side: number, open: boolean) =>
    open ? Infinity : at + 0.5 - side;
  const to = (at: number, side: number, open: boolean) =>
    open ? Infinity : side - at - 0.5;
  const data = alpha.data.slice();
  for (let y = inner.y0; y < inner.y1; y++) {
    const dy = Math.min(
      from(y, inner.y0, inner.y0 === 0),
      to(y, inner.y1, inner.y1 === height),
    );
    for (let x = inner.x0; x < inner.x1; x++) {
      const dx = Math.min(
        from(x, inner.x0, inner.x0 === 0),
        to(x, inner.x1, inner.x1 === width),
      );
      const weight = Math.min(1, Math.min(dx, dy) / fade);
      const p = y * width + x;
      const now = changed.data[(y - outer.y0) * w + (x - outer.x0)];
      data[p] = Math.round(data[p] + (now - data[p]) * weight);
    }
  }
  return { data, width, height };
}
