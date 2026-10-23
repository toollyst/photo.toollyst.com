import type { Rect, Size } from './types';

/*
 * What part of a picture a model with a square input looks at (its view),
 * and the way between the view's units and the picture's. A model's input
 * is a fixed square: a picture drawn to it whole is stretched, a long one
 * into a strip a few of its cells across, its answer then smeared across
 * rows. So the view is the part asked about with room round it, widened
 * until the model stretches it no more than it takes (`stretch`: 1 for a
 * model trained on pictures padded to a square, more for one trained on
 * pictures squeezed to it), inside the picture where it fits and centred
 * on it where it doesn't; past its edges there is nothing. Views are in
 * 0–1 units of the picture, so a preview and the full size see the same.
 * Plain arithmetic.
 */

type Point = { x: number; y: number };

export type ModelViewOptions = {
  /** The most the model's square may stretch the view (its longer side over its shorter, in pixels). */
  stretch?: number;
  /** Room round the box, a share of its longer side each side. */
  room?: number;
  /** A view taking this share of the picture's longer side or more is the whole picture. */
  whole?: number;
};

/**
 * Where a model with a square input looks for what is in `box` (0–1 of a
 * `size` picture): the box with `room` round it, widened to at most
 * `stretch` long, or the whole picture so widened when it would take
 * `whole` of it. In 0–1 units of the picture; it may reach past its edges.
 */
export function modelView(
  box: Rect,
  { width, height }: Size,
  {
    stretch = 1,
    room = 0,
    whole = Number.POSITIVE_INFINITY,
  }: ModelViewOptions = {},
): Rect {
  const long = Math.max(width, height);
  const asked = Math.max(box.width * width, box.height * height, 1);
  const pad = 2 * room * asked;
  const all = asked + pad >= long * whole;
  let w = all ? width : box.width * width + pad;
  let h = all ? height : box.height * height + pad;
  // No longer than the model stretches: the shorter side widened.
  w = Math.max(w, h / stretch);
  h = Math.max(h, w / stretch);
  const along = (start: number, side: number, length: number) =>
    all || side >= length
      ? (length - side) / 2
      : Math.min(length - side, Math.max(0, start));
  const x = along((box.x + box.width / 2) * width - w / 2, w, width);
  const y = along((box.y + box.height / 2) * height - h / 2, h, height);
  return { x: x / width, y: y / height, width: w / width, height: h / height };
}

/** A box (0–1 of the picture) in 0–1 units of the `view` of it. */
export function inView(box: Rect, view: Rect): Rect {
  return {
    x: (box.x - view.x) / view.width,
    y: (box.y - view.y) / view.height,
    width: box.width / view.width,
    height: box.height / view.height,
  };
}

/** A point (0–1 of the picture) in 0–1 units of the `view` of it. */
export const pointInView = ({ x, y }: Point, view: Rect): Point => ({
  x: (x - view.x) / view.width,
  y: (y - view.y) / view.height,
});

/** A box in 0–1 units of the `view`, in the picture's. */
export function fromView(box: Rect, view: Rect): Rect {
  return {
    x: view.x + box.x * view.width,
    y: view.y + box.y * view.height,
    width: box.width * view.width,
    height: box.height * view.height,
  };
}

/**
 * The cells over the picture of a `width` × `height` grid over `view`
 * (`planes` of them one after another): a grid over the picture alone.
 */
export function gridOverPicture(
  data: Float32Array,
  planes: number,
  width: number,
  height: number,
  view: Rect,
): { width: number; height: number; data: Float32Array } {
  const x0 = Math.max(0, Math.round((-view.x / view.width) * width));
  const y0 = Math.max(0, Math.round((-view.y / view.height) * height));
  const x1 = Math.min(width, Math.round(((1 - view.x) / view.width) * width));
  const y1 = Math.min(
    height,
    Math.round(((1 - view.y) / view.height) * height),
  );
  if (x0 === 0 && y0 === 0 && x1 === width && y1 === height) {
    return { width, height, data };
  }
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  const out = new Float32Array(planes * w * h);
  for (let p = 0; p < planes; p++) {
    for (let y = 0; y < h; y++) {
      const from = p * width * height + (y0 + y) * width + x0;
      out.set(data.subarray(from, from + w), p * w * h + y * w);
    }
  }
  return { width: w, height: h, data: out };
}
