/*
 * Measuring, as Photoshop's Ruler tool and Analysis › Record Measurements
 * do: a line's length and angle, and a selection's area, perimeter,
 * circularity, size and the gray values inside it. In pixels; the caller
 * says them in the document's units. Pure: a mask and pixels in, numbers
 * out.
 */

export type MeasurePoint = { x: number; y: number };

export type LineMeasure = {
  /** Pixels across and down (down positive, as on screen). */
  dx: number;
  dy: number;
  length: number;
  /** Degrees counterclockwise from the horizontal, as the Ruler tool says it (−180–180). */
  angle: number;
};

const tidy = (value: number, places = 2) => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

/** A line between two points (pixels) as the Ruler tool measures it. */
export function lineMeasure(a: MeasurePoint, b: MeasurePoint): LineMeasure {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const angle = dx || dy ? (-Math.atan2(dy, dx) * 180) / Math.PI : 0;
  return {
    dx: tidy(dx),
    dy: tidy(dy),
    length: tidy(Math.hypot(dx, dy)),
    angle: tidy(angle === -180 ? 180 : angle),
  };
}

/**
 * The turn (degrees, clockwise as the canvas turns) that makes a line at
 * `angle` (the Ruler's) level, or upright when it is nearer upright, as
 * Straighten Layer does: never more than 45°.
 */
export function levelTurn(angle: number): number {
  const off = ((angle % 90) + 90) % 90;
  return tidy(off > 45 ? off - 90 : off, 4);
}

export type GrayValues = {
  mean: number;
  median: number;
  min: number;
  max: number;
};

export type AreaMeasure = {
  /** Selected pixels, a soft edge counting by how much. */
  area: number;
  /** The outline's length, along the half-selected edge. */
  perimeter: number;
  /** 4π area / perimeter²: 1 a circle, near 0 a thread. */
  circularity: number;
  /** The selection's bounds (pixels at least half selected). */
  bounds: { x: number; y: number; width: number; height: number };
  /** Photoshop's gray (0.3 red + 0.59 green + 0.11 blue) of the pixels inside, by how selected. */
  gray?: GrayValues;
  /** Area × mean gray. */
  integratedDensity?: number;
};

/** The outline's length where `level` crosses 0.5, by marching squares (outside the picture counts as 0). */
function outlineLength(
  level: (x: number, y: number) => number,
  width: number,
  height: number,
) {
  let length = 0;
  const cross = (a: number, b: number) => (0.5 - a) / (b - a);
  for (let y = -1; y < height; y++) {
    for (let x = -1; x < width; x++) {
      const tl = level(x, y);
      const tr = level(x + 1, y);
      const br = level(x + 1, y + 1);
      const bl = level(x, y + 1);
      const code =
        (tl >= 0.5 ? 8 : 0) |
        (tr >= 0.5 ? 4 : 0) |
        (br >= 0.5 ? 2 : 0) |
        (bl >= 0.5 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      // Where the edge crosses each side of the cell (0–1 along it).
      const top = { x: cross(tl, tr), y: 0 };
      const right = { x: 1, y: cross(tr, br) };
      const bottom = { x: cross(bl, br), y: 1 };
      const left = { x: 0, y: cross(tl, bl) };
      const seg = (p: MeasurePoint, q: MeasurePoint) =>
        Math.hypot(p.x - q.x, p.y - q.y);
      switch (code) {
        case 1:
        case 14:
          length += seg(left, bottom);
          break;
        case 2:
        case 13:
          length += seg(bottom, right);
          break;
        case 3:
        case 12:
          length += seg(left, right);
          break;
        case 4:
        case 11:
          length += seg(top, right);
          break;
        case 6:
        case 9:
          length += seg(top, bottom);
          break;
        case 7:
        case 8:
          length += seg(left, top);
          break;
        case 5:
        case 10:
          // A saddle: two edges.
          length += seg(left, top) + seg(bottom, right);
          break;
      }
    }
  }
  return length;
}

/**
 * A selection measured: `mask` its alpha a pixel (0–255), `rgba` the
 * picture under it when the gray values are wanted. Null when nothing is
 * selected.
 */
export function areaMeasure(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  rgba?: ArrayLike<number>,
): AreaMeasure | null {
  let area = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  const counts = rgba ? new Float64Array(256) : null;
  let graySum = 0;
  let min = 255;
  let max = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const a = mask[p] / 255;
      if (!a) continue;
      area += a;
      if (a >= 0.5) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (counts && rgba) {
        const i = p * 4;
        const gray = Math.round(
          0.3 * rgba[i] + 0.59 * rgba[i + 1] + 0.11 * rgba[i + 2],
        );
        graySum += gray * a;
        counts[gray] += a;
        if (a >= 0.5) {
          if (gray < min) min = gray;
          if (gray > max) max = gray;
        }
      }
    }
  }
  if (area <= 0) return null;
  const perimeter = outlineLength(
    (x, y) =>
      x < 0 || y < 0 || x >= width || y >= height
        ? 0
        : mask[y * width + x] / 255,
    width,
    height,
  );
  const measured: AreaMeasure = {
    area: tidy(area),
    perimeter: tidy(perimeter),
    circularity: perimeter
      ? tidy(Math.min(1, (4 * Math.PI * area) / perimeter ** 2), 3)
      : 0,
    bounds:
      maxX < 0
        ? { x: 0, y: 0, width: 0, height: 0 }
        : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
  };
  if (counts) {
    let seen = 0;
    let median = 0;
    for (let g = 0; g < 256; g++) {
      seen += counts[g];
      if (seen >= area / 2) {
        median = g;
        break;
      }
    }
    const mean = graySum / area;
    measured.gray = {
      mean: tidy(mean),
      median,
      min: max < min ? median : min,
      max: max < min ? median : max,
    };
    measured.integratedDensity = tidy(area * mean);
  }
  return measured;
}
