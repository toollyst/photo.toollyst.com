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

/**
 * The outline where `level` crosses 0.5, by marching squares (outside the
 * picture counts as 0), piece by piece: how long each is, and a pixel inside
 * of it.
 */
function alongOutline(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  piece: (length: number, inside: number) => void,
) {
  const level = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : mask[y * width + x] / 255;
  const cross = (a: number, b: number) => (0.5 - a) / (b - a);
  const seg = (ax: number, ay: number, bx: number, by: number) =>
    Math.hypot(ax - bx, ay - by);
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
      const inside =
        code & 8
          ? y * width + x
          : code & 4
            ? y * width + x + 1
            : code & 2
              ? (y + 1) * width + x + 1
              : (y + 1) * width + x;
      // Where the edge crosses each side of the cell (0–1 along it).
      switch (code) {
        case 1:
        case 14:
          piece(seg(0, cross(tl, bl), cross(bl, br), 1), inside);
          break;
        case 2:
        case 13:
          piece(seg(cross(bl, br), 1, 1, cross(tr, br)), inside);
          break;
        case 3:
        case 12:
          piece(seg(0, cross(tl, bl), 1, cross(tr, br)), inside);
          break;
        case 4:
        case 11:
          piece(seg(cross(tl, tr), 0, 1, cross(tr, br)), inside);
          break;
        case 6:
        case 9:
          piece(seg(cross(tl, tr), 0, cross(bl, br), 1), inside);
          break;
        case 7:
        case 8:
          piece(seg(0, cross(tl, bl), cross(tl, tr), 0), inside);
          break;
        case 5:
        case 10:
          // A saddle: two edges, both of the one part (it touches by a corner).
          piece(
            seg(0, cross(tl, bl), cross(tl, tr), 0) +
              seg(cross(bl, br), 1, 1, cross(tr, br)),
            inside,
          );
          break;
      }
    }
  }
}

const roundness = (area: number, perimeter: number) =>
  perimeter ? tidy(Math.min(1, (4 * Math.PI * area) / perimeter ** 2), 3) : 0;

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
  let perimeter = 0;
  alongOutline(mask, width, height, (length) => {
    perimeter += length;
  });
  const measured: AreaMeasure = {
    area: tidy(area),
    perimeter: tidy(perimeter),
    circularity: roundness(area, perimeter),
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

/** One of the places a selection is in apart from the others. */
export type AreaPartMeasure = Pick<
  AreaMeasure,
  'area' | 'perimeter' | 'circularity' | 'bounds'
> & {
  /** Its middle by weight, in pixels: on a thing pressed out of round, near it. */
  center: MeasurePoint;
  /** The mean gray inside it, when the picture is given. */
  gray?: number;
};

/**
 * Each place a selection is in on its own (what touches by a side or a
 * corner is one), the largest first: hundreds of cells, seeds or people
 * selected by color are so many. Those under `least` pixels are left out.
 */
export function areaParts(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  { least = 1, rgba }: { least?: number; rgba?: ArrayLike<number> } = {},
): AreaPartMeasure[] {
  // Which place each half-selected pixel is of; places met later join.
  const label = new Int32Array(width * height);
  const joined: number[] = [0];
  const rootOf = (of: number) => {
    let root = of;
    while (joined[root] !== root) root = joined[root];
    for (let at = of; joined[at] !== root; ) {
      const next = joined[at];
      joined[at] = root;
      at = next;
    }
    return root;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (mask[p] < 127.5) continue;
      let own = x ? label[p - 1] : 0;
      if (y) {
        for (let dx = x ? -1 : 0; dx <= (x < width - 1 ? 1 : 0); dx++) {
          const over = label[p - width + dx];
          if (!over) continue;
          if (!own) own = over;
          else if (own !== over) {
            const [a, b] = [rootOf(own), rootOf(over)];
            if (a !== b) joined[Math.max(a, b)] = Math.min(a, b);
          }
        }
      }
      if (!own) {
        own = joined.length;
        joined.push(own);
      }
      label[p] = own;
    }
  }
  type Sum = {
    area: number;
    x: number;
    y: number;
    gray: number;
    left: number;
    top: number;
    right: number;
    bottom: number;
    perimeter: number;
  };
  const sums = new Map<number, Sum>();
  const sumOf = (root: number) => {
    let sum = sums.get(root);
    if (!sum) {
      sum = {
        area: 0,
        x: 0,
        y: 0,
        gray: 0,
        left: width,
        top: height,
        right: -1,
        bottom: -1,
        perimeter: 0,
      };
      sums.set(root, sum);
    }
    return sum;
  };
  /** The place a soft pixel is at the edge of. */
  const besides = (x: number, y: number) => {
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (
        let nx = Math.max(0, x - 1);
        nx <= Math.min(width - 1, x + 1);
        nx++
      ) {
        const near = label[ny * width + nx];
        if (near) return near;
      }
    }
    return 0;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const a = mask[p] / 255;
      if (!a) continue;
      const own = label[p] || besides(x, y);
      if (!own) continue;
      const sum = sumOf(rootOf(own));
      sum.area += a;
      sum.x += a * (x + 0.5);
      sum.y += a * (y + 0.5);
      if (rgba) {
        const i = p * 4;
        sum.gray +=
          a * (0.3 * rgba[i] + 0.59 * rgba[i + 1] + 0.11 * rgba[i + 2]);
      }
      if (!label[p]) continue;
      if (x < sum.left) sum.left = x;
      if (x > sum.right) sum.right = x;
      if (y < sum.top) sum.top = y;
      if (y > sum.bottom) sum.bottom = y;
    }
  }
  alongOutline(mask, width, height, (length, inside) => {
    sumOf(rootOf(label[inside])).perimeter += length;
  });
  return [...sums.values()]
    .filter(({ area }) => area >= least)
    .sort((a, b) => b.area - a.area || a.top - b.top || a.left - b.left)
    .map((sum) => ({
      area: tidy(sum.area),
      perimeter: tidy(sum.perimeter),
      circularity: roundness(sum.area, sum.perimeter),
      bounds: {
        x: sum.left,
        y: sum.top,
        width: sum.right - sum.left + 1,
        height: sum.bottom - sum.top + 1,
      },
      center: { x: tidy(sum.x / sum.area), y: tidy(sum.y / sum.area) },
      ...(rgba ? { gray: tidy(sum.gray / sum.area) } : {}),
    }));
}
