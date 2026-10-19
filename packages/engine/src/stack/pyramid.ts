/*
 * Image pyramids for merging photos (exposure fusion, focus stacking) and
 * for aligning them coarse to fine: each level half the size of the one
 * before, blurred with the 1-4-6-4-1 kernel; a Laplacian level is what a
 * level has that the next, enlarged, does not. Pure, on interleaved floats
 * with `channels` values a pixel.
 */

export type Layer = {
  width: number;
  height: number;
  channels: number;
  data: Float32Array;
};

const KERNEL = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];

/** Half the size: blurred, then every other pixel. */
export function reduce(image: Layer): Layer {
  const { width, height, channels, data } = image;
  const w2 = Math.max(1, Math.ceil(width / 2));
  const h2 = Math.max(1, Math.ceil(height / 2));
  // Across: blur each row, keep even columns.
  const across = new Float32Array(w2 * height * channels);
  for (let y = 0; y < height; y++) {
    for (let x2 = 0; x2 < w2; x2++) {
      const x = x2 * 2;
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -2; k <= 2; k++) {
          const xx = Math.min(width - 1, Math.max(0, x + k));
          sum += data[(y * width + xx) * channels + c] * KERNEL[k + 2];
        }
        across[(y * w2 + x2) * channels + c] = sum;
      }
    }
  }
  const out = new Float32Array(w2 * h2 * channels);
  for (let y2 = 0; y2 < h2; y2++) {
    const y = y2 * 2;
    for (let x2 = 0; x2 < w2; x2++) {
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = -2; k <= 2; k++) {
          const yy = Math.min(height - 1, Math.max(0, y + k));
          sum += across[(yy * w2 + x2) * channels + c] * KERNEL[k + 2];
        }
        out[(y2 * w2 + x2) * channels + c] = sum;
      }
    }
  }
  return { width: w2, height: h2, channels, data: out };
}

/** Back up to `width` × `height`, bilinear. */
export function expand(image: Layer, width: number, height: number): Layer {
  const { channels, data } = image;
  const out = new Float32Array(width * height * channels);
  const sx = image.width / width;
  const sy = image.height / height;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(image.height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(image.height - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(image.width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(image.width - 1, x0 + 1);
      const tx = fx - x0;
      for (let c = 0; c < channels; c++) {
        const a = data[(y0 * image.width + x0) * channels + c];
        const b = data[(y0 * image.width + x1) * channels + c];
        const d = data[(y1 * image.width + x0) * channels + c];
        const e = data[(y1 * image.width + x1) * channels + c];
        const top = a + (b - a) * tx;
        out[(y * width + x) * channels + c] =
          top + (d + (e - d) * tx - top) * ty;
      }
    }
  }
  return { width, height, channels, data: out };
}

/** Levels down to about `smallest` pixels on the short side (at most `most`). */
export function levelsFor(
  width: number,
  height: number,
  smallest = 8,
  most = 10,
) {
  let levels = 1;
  let side = Math.min(width, height);
  while (side / 2 >= smallest && levels < most) {
    side /= 2;
    levels++;
  }
  return levels;
}

export function gaussianPyramid(image: Layer, levels: number): Layer[] {
  const out = [image];
  for (let i = 1; i < levels; i++) out.push(reduce(out[i - 1]));
  return out;
}

export function laplacianPyramid(image: Layer, levels: number): Layer[] {
  const gauss = gaussianPyramid(image, levels);
  return gauss.map((level, i) => {
    if (i === levels - 1) return level;
    const up = expand(gauss[i + 1], level.width, level.height);
    const data = new Float32Array(level.data.length);
    for (let k = 0; k < data.length; k++) data[k] = level.data[k] - up.data[k];
    return { ...level, data };
  });
}

/** The picture a Laplacian pyramid holds. */
export function collapse(pyramid: Layer[]): Layer {
  let image = pyramid[pyramid.length - 1];
  for (let i = pyramid.length - 2; i >= 0; i--) {
    const level = pyramid[i];
    const up = expand(image, level.width, level.height);
    const data = new Float32Array(level.data.length);
    for (let k = 0; k < data.length; k++) data[k] = level.data[k] + up.data[k];
    image = { ...level, data };
  }
  return image;
}
