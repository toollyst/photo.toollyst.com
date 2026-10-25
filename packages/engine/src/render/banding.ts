/*
 * How much a smooth ramp bands once it is cut to 8 bits: the measure the
 * read-back part's dithering is held to (docs/high-bit-pipeline.md G4,
 * `bench-copies.ts`). A band is a run of one level where the true value
 * keeps moving, so the eye (and any local average) sees a step instead of
 * the slope. Pure.
 */

/** How a row of 8-bit levels stands for the values it was cut from. */
export type Banding = {
  /** The longest run of one level, in pixels. */
  longestRun: number;
  /** The farthest a `window`-pixel average strays from the true values' average, in levels. */
  worstMean: number;
};

/**
 * How `levels` (0–255, one per pixel) band against `truth` (the same
 * pixels' values in levels, unrounded): the longest flat run, and the
 * worst `window`-pixel average error, windows a eighth of their width
 * apart.
 */
export function bandingOf(
  levels: ArrayLike<number>,
  truth: ArrayLike<number>,
  window = 64,
): Banding {
  let longestRun = 0;
  let run = 0;
  for (let i = 0; i < levels.length; i++) {
    run = i && levels[i] === levels[i - 1] ? run + 1 : 1;
    longestRun = Math.max(longestRun, run);
  }
  let worstMean = 0;
  const step = Math.max(1, Math.floor(window / 8));
  for (let from = 0; from + window <= levels.length; from += step) {
    let off = 0;
    for (let i = from; i < from + window; i++) off += levels[i] - truth[i];
    worstMean = Math.max(worstMean, Math.abs(off) / window);
  }
  return { longestRun, worstMean: Math.round(worstMean * 1000) / 1000 };
}

/**
 * A gray ramp in 16-bit steps, `width` × `height`, opaque, as straight
 * RGBA floats: from 16-bit level `from` to `to` (0–65535) across, each
 * pixel a whole 16-bit level, as a 16-bit file holds a sky.
 */
export function ramp16(
  width: number,
  height: number,
  from: number,
  to: number,
): Float32Array {
  const data = new Float32Array(width * height * 4);
  for (let x = 0; x < width; x++) {
    const v = Math.round(from + ((to - from) * x) / (width - 1)) / 65535;
    for (let y = 0; y < height; y++)
      data.set([v, v, v, 1], (y * width + x) * 4);
  }
  return data;
}
