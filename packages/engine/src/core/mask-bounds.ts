/*
 * Generative Fill's arithmetic, apart from any model: the part of the
 * picture a model is shown (where the mask is, with enough around it to fit
 * in), the size it works at, and what it made brought to the light and
 * color of what is around it, so where it meets the picture shows no seam.
 */

/** A box in pixels. */
export type PixelBox = { x: number; y: number; width: number; height: number };

/** The box of the pixels a mask covers (alpha over `threshold`, 0–255); null for none. */
export function maskBounds(
  alpha: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  /** Bytes per pixel and which one is the mask's (RGBA: 4, 3). */
  stride = 4,
  channel = 3,
  threshold = 8,
): PixelBox | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[(y * width + x) * stride + channel] > threshold) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  return right < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** Sizes the model works at: its long side between these, both sides multiples of 16. */
export const GENERATE_SIDE = { least: 512, most: 768 };

/**
 * The part of the picture (`frame`) shown to the model for a mask over
 * `bounds`: those bounds and as much again around them as `context` of
 * their size (at least `margin` pixels), inside the picture; and the size
 * the model works at, the part's shape kept, its long side brought between
 * `GENERATE_SIDE`'s least and most.
 */
export function generationRegion(
  bounds: PixelBox,
  frame: { width: number; height: number },
  { context = 0.5, margin = 48 } = {},
): { box: PixelBox; width: number; height: number } {
  const padX = Math.max(margin, bounds.width * context);
  const padY = Math.max(margin, bounds.height * context);
  const left = Math.max(0, Math.floor(bounds.x - padX));
  const top = Math.max(0, Math.floor(bounds.y - padY));
  const right = Math.min(
    frame.width,
    Math.ceil(bounds.x + bounds.width + padX),
  );
  const bottom = Math.min(
    frame.height,
    Math.ceil(bounds.y + bounds.height + padY),
  );
  const box = { x: left, y: top, width: right - left, height: bottom - top };
  return { box, ...workingSize(box) };
}

/** The size a model works at for a part this big: its shape kept, sides of 16. */
export function workingSize({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const long = Math.max(width, height, 1);
  const scale =
    Math.min(GENERATE_SIDE.most, Math.max(GENERATE_SIDE.least, long)) / long;
  const side = (value: number) =>
    Math.max(64, Math.round((value * scale) / 16) * 16);
  return { width: side(width), height: side(height) };
}

/**
 * What a model made (`made`, RGBA) brought to the light and color of the
 * picture it was shown (`shown`, RGBA, the same size) where it was to stay
 * the same: each channel moved by how much, on average, it changed outside
 * the mask (`mask`: its alpha, 0–255 per pixel), as smoothly as the change
 * varies across the part. What the model made inside the mask keeps its
 * own detail; only its overall cast follows. In place; returns `made`.
 */
export function matchToSurround(
  made: Uint8ClampedArray,
  shown: Uint8ClampedArray,
  mask: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  /** Cells across the part the change is averaged over. */
  cells = 6,
): Uint8ClampedArray {
  const across = Math.max(1, Math.min(cells, width));
  const down = Math.max(1, Math.min(cells, height));
  const sums = new Float64Array(across * down * 4);
  for (let y = 0; y < height; y++) {
    const cy = Math.min(down - 1, Math.floor((y * down) / height));
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      // Only where the picture was to stay.
      const keep = 1 - mask[i] / 255;
      if (keep < 0.5) continue;
      const cx = Math.min(across - 1, Math.floor((x * across) / width));
      const cell = (cy * across + cx) * 4;
      for (let c = 0; c < 3; c++) {
        sums[cell + c] += (shown[i * 4 + c] - made[i * 4 + c]) * keep;
      }
      sums[cell + 3] += keep;
    }
  }
  // The overall change, for cells with too little outside the mask.
  const all = [0, 0, 0, 0];
  for (let cell = 0; cell < across * down; cell++) {
    for (let c = 0; c < 4; c++) all[c] += sums[cell * 4 + c];
  }
  if (all[3] === 0) return made;
  const shift = new Float64Array(across * down * 3);
  for (let cell = 0; cell < across * down; cell++) {
    const weight = sums[cell * 4 + 3];
    // Leans on the overall change as a cell has less to say.
    const own = weight / (weight + (width * height) / (across * down) / 4);
    for (let c = 0; c < 3; c++) {
      const mean = weight ? sums[cell * 4 + c] / weight : 0;
      shift[cell * 3 + c] = own * mean + (1 - own) * (all[c] / all[3]);
    }
  }
  // Between cell centers, bilinearly: no steps.
  for (let y = 0; y < height; y++) {
    const fy = Math.min(
      down - 1,
      Math.max(0, ((y + 0.5) * down) / height - 0.5),
    );
    const y0 = Math.floor(fy);
    const y1 = Math.min(down - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(
        across - 1,
        Math.max(0, ((x + 0.5) * across) / width - 0.5),
      );
      const x0 = Math.floor(fx);
      const x1 = Math.min(across - 1, x0 + 1);
      const tx = fx - x0;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const at = (cx: number, cy: number) =>
          shift[(cy * across + cx) * 3 + c];
        const value =
          (at(x0, y0) * (1 - tx) + at(x1, y0) * tx) * (1 - ty) +
          (at(x0, y1) * (1 - tx) + at(x1, y1) * tx) * ty;
        made[i + c] = made[i + c] + value;
      }
    }
  }
  return made;
}
