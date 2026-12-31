import { boxBlur } from '../../core/pixels/box-blur';
import {
  type Affine,
  affinePoint,
  invertAffine,
  multiplyAffine,
} from '../../core/place/affine';
import type { Size } from '../../core/types';
import { edgeBlur, matchGrain } from '../../filters/composite';
import type { PixelBox, Pixels } from '../../retouch/pixels';
import { EYES_CLOSED, eyeOpenness } from './culling';
import { type FaceParts, faceParts, type Point } from './points';

/*
 * The eyes of a face as they are in another picture of the same person, laid
 * on a face whose own are closed: where each goes by what a blink doesn't
 * move (its corners, the brow, the nose), what of the face they take the
 * place of, and their pixels as sharp, as grainy and about as light as what
 * is round them. What is left of the difference in light is met as the patch
 * layer draws them. Pure.
 */

/** Which of a face's two eyes, as the picture shows them. */
export type EyeSide = 'left' | 'right';
export const EYE_SIDES: readonly EyeSide[] = ['left', 'right'];

const middleOf = (points: readonly Point[]): Point => ({
  x: points.reduce((sum, { x }) => sum + x, 0) / points.length,
  y: points.reduce((sum, { y }) => sum + y, 0) / points.length,
});
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** One eye of a face with its brow, in pixels. */
type Eye = { lids: Point[]; brow: Point[]; width: number };
type Eyes = Readonly<Record<EyeSide, Eye>> & {
  nose: Point;
  nostrils: Point[];
};

/** Its corners: the outer, and the one by the nose. */
const cornersOf = ({ lids }: Pick<Eye, 'lids'>): [Point, Point] => [
  lids[0],
  lids[8],
];

function eyesOf({ eyes, brows, nose, nostrils }: FaceParts): Eyes {
  const [a, b] = eyes.map((lids, i): Eye => {
    const width = apart(lids[0], lids[8]);
    return { lids, brow: brows[i], width };
  });
  const straight = middleOf(a.lids).x <= middleOf(b.lids).x;
  return {
    left: straight ? a : b,
    right: straight ? b : a,
    nose,
    nostrils,
  };
}

/** How open each eye of a face is: its lids apart for its width (`EYES_CLOSED`). Null for points that are no face's. */
export function eyesOpen(
  points: readonly number[],
  { width, height }: Size,
): Record<EyeSide, number> | null {
  const parts = faceParts(points, width, height);
  if (!parts) return null;
  const { left, right } = eyesOf(parts);
  return { left: eyeOpenness(left.lids), right: eyeOpenness(right.lids) };
}

/** Lids this far apart are an open eye, beside one that is shut. */
const WIDE = 0.2;

/** The eyes of a face that are shut: one alone only where the other is well open, as in a wink. */
export function eyesShut(points: readonly number[], of: Size): EyeSide[] {
  const open = eyesOpen(points, of);
  if (!open || Math.min(open.left, open.right) >= EYES_CLOSED) return [];
  return EYE_SIDES.filter((side) => open[side] < WIDE);
}

/** A face in a picture: its kept points (`facePoints`, 0–1 of it) and how large the picture is. */
export type FaceIn = { points: readonly number[]; of: Size };

const partsOf = ({ points, of }: FaceIn) => {
  const parts = faceParts(points, of.width, of.height);
  return parts && eyesOf(parts);
};

/**
 * How each of a face's features is told apart from how the head is turned:
 * across, how far the nose is off the middle of the eyes, and down, how far
 * under them, for how far the eyes are apart; and the head's lean.
 */
function poseOf({ left, right, nose }: Eyes) {
  const a = middleOf(cornersOf(left));
  const b = middleOf(cornersOf(right));
  const between = Math.max(1e-6, apart(a, b));
  const [ux, uy] = [(b.x - a.x) / between, (b.y - a.y) / between];
  const [dx, dy] = [nose.x - (a.x + b.x) / 2, nose.y - (a.y + b.y) / 2];
  return {
    between,
    across: (dx * ux + dy * uy) / between,
    down: (dy * ux - dx * uy) / between,
  };
}

/** Why the eyes of a face don't go on another: turned elsewhere, lit from elsewhere, closed as well, or too few pixels of them. */
export type EyesAmiss = 'turned' | 'closed' | 'lit' | 'small';

/** Turned further than this from each other, two eyes are of different shapes. */
const TURNED = 0.22;
/** Lids at least this far apart are open enough to be looked at. */
const OPEN = 0.17;
/** Lit this much more from one side than the other face, in stops, and it shows. */
const LIT = 0.9;
/** Fewer pixels than this share of the face's own, and it shows. */
const SMALL = 0.5;

/**
 * Which side a face is lit from: how much lighter it is left of its middle
 * than right of it, in stops, of its pixels in a picture (`points` 0–1 of
 * it). Leaning with the face. Null where hardly any of it is there.
 */
export function sideLight(
  points: readonly number[],
  { data, width, height }: Pixels,
): number | null {
  const parts = faceParts(points, width, height);
  if (!parts) return null;
  const { left, right, nose } = eyesOf(parts);
  const [a, b] = [middleOf(cornersOf(left)), middleOf(cornersOf(right))];
  const between = Math.max(1, apart(a, b));
  const [ux, uy] = [(b.x - a.x) / between, (b.y - a.y) / between];
  const light = [0, 0];
  const count = [0, 0];
  // Both cheeks: from under the eyes to beside the mouth.
  for (const [side, sign] of [-1, 1].entries())
    for (let across = 0.25; across <= 0.65; across += 0.05)
      for (let down = -0.1; down <= 0.35; down += 0.05) {
        const x = Math.round(
          nose.x + between * (sign * across * ux - down * uy),
        );
        const y = Math.round(
          nose.y + between * (sign * across * uy + down * ux),
        );
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const i = (y * width + x) * 4;
        if (data[i + 3] < 128) continue;
        light[side] +=
          ((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) /
            255) **
          2.2;
        count[side]++;
      }
  if (count[0] < 20 || count[1] < 20) return null;
  return Math.log2(
    (light[0] / count[0] + 0.004) / (light[1] / count[1] + 0.004),
  );
}

/** How alike two faces are for the eyes of one to go on the other: 0 as alike as can be, and what is amiss. `lit`: which side each is lit from (`sideLight`). */
export function eyesFit(
  from: FaceIn & { lit?: number | null },
  to: FaceIn & { lit?: number | null },
  sides: readonly EyeSide[] = EYE_SIDES,
): { off: number; amiss: EyesAmiss[] } | null {
  const [theirs, own] = [partsOf(from), partsOf(to)];
  if (!theirs || !own) return null;
  const [there, here] = [poseOf(theirs), poseOf(own)];
  const turned = Math.hypot(
    there.across - here.across,
    (there.down - here.down) * 0.7,
  );
  const size = there.between / here.between;
  const open = Math.min(...sides.map((side) => eyeOpenness(theirs[side].lids)));
  const lit =
    typeof from.lit === 'number' && typeof to.lit === 'number'
      ? Math.abs(from.lit - to.lit)
      : 0;
  return {
    off:
      turned +
      lit * 0.15 +
      Math.max(0, 1 - size) * 0.3 +
      Math.max(0, 0.26 - open) * (open < OPEN ? 6 : 1),
    amiss: [
      ...(turned > TURNED ? (['turned'] as const) : []),
      ...(open < OPEN ? (['closed'] as const) : []),
      ...(lit > LIT ? (['lit'] as const) : []),
      ...(size < SMALL ? (['small'] as const) : []),
    ],
  };
}

type Anchor = readonly [from: Point, to: Point, weight: number];

/** What a blink leaves where it was, round one eye: its corners most of all. */
function anchorsOf(from: Eyes, to: Eyes, side: EyeSide): Anchor[] {
  const other = side === 'left' ? 'right' : 'left';
  const pairs = (a: readonly Point[], b: readonly Point[], weight: number) =>
    a.map((point, i): Anchor => [point, b[i], weight]);
  return [
    ...pairs(cornersOf(from[side]), cornersOf(to[side]), 8),
    ...pairs(cornersOf(from[other]), cornersOf(to[other]), 0.5),
    // A brow goes up with an eye held open: less of it.
    ...pairs(from[side].brow, to[side].brow, 0.08),
    [from.nose, to.nose, 0.4],
    ...pairs(from.nostrils, to.nostrils, 0.05),
  ];
}

/**
 * The map that takes the anchors nearest to where they go: moved, turned and
 * scaled as a whole, and slanted as far as they ask and no further (a ridge
 * holds it to the plain one).
 */
function mapOf(anchors: readonly Anchor[], width: number): Affine {
  const all = anchors.reduce((sum, [, , weight]) => sum + weight, 0);
  const mean = (at: 0 | 1): Point => ({
    x: anchors.reduce((sum, each) => sum + each[at].x * each[2], 0) / all,
    y: anchors.reduce((sum, each) => sum + each[at].y * each[2], 0) / all,
  });
  const [p, q] = [mean(0), mean(1)];
  let [xx, xy, yy, xu, yu, xv, yv] = [0, 0, 0, 0, 0, 0, 0];
  for (const [from, to, weight] of anchors) {
    const [x, y] = [from.x - p.x, from.y - p.y];
    const [u, v] = [to.x - q.x, to.y - q.y];
    xx += weight * x * x;
    xy += weight * x * y;
    yy += weight * y * y;
    xu += weight * x * u;
    yu += weight * y * u;
    xv += weight * x * v;
    yv += weight * y * v;
  }
  const norm = xx + yy || 1;
  const [a, b] = [(xu + yv) / norm, (xv - yu) / norm];
  const ridge = 3 * width * width;
  const [m, n] = [xx + ridge, yy + ridge];
  const det = m * n - xy * xy || 1;
  const row = (x: number, y: number) => [
    (x * n - y * xy) / det,
    (y * m - x * xy) / det,
  ];
  const [ax, cx] = row(xu + ridge * a, yu - ridge * b);
  const [by, dy] = row(xv + ridge * b, yv + ridge * a);
  return [ax, by, cx, dy, q.x - ax * p.x - cx * p.y, q.y - by * p.x - dy * p.y];
}

/** How far each way an eye's place reaches past it: of its width at its corners and under it, of the way to the brow over it. */
const REACH = { corner: 0.24, under: 0.3, brow: 0.6 } as const;
/** Points round an eye's place. */
const ROUND = 28;

/**
 * What of the face one eye takes the place of: both lids and their folds, as
 * it is and as it will be, under the brow. A smooth way round, in pixels.
 */
function placeOf(own: Eye, theirs: readonly Point[]): Point[] {
  const [a, b] = cornersOf(own);
  const width = Math.max(1e-6, apart(a, b));
  const [ux, uy] = [(b.x - a.x) / width, (b.y - a.y) / width];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const brow = middleOf(own.brow);
  // Up is where the brow is, however the head leans.
  const flip = ux * (brow.y - middle.y) - uy * (brow.x - middle.x) > 0 ? 1 : -1;
  const [nx, ny] = [-uy * flip, ux * flip];
  const lies = ({ x, y }: Point) => ({
    along: (x - middle.x) * ux + (y - middle.y) * uy,
    up: (x - middle.x) * nx + (y - middle.y) * ny,
  });
  const lids = [...own.lids, ...theirs].map(lies);
  const under = Math.max(0, ...lids.map(({ up }) => -up));
  const over = Math.max(0, ...lids.map(({ up }) => up));
  // Its lower edge is the first five of a brow's points.
  const edge = Math.min(...own.brow.slice(0, 5).map((each) => lies(each).up));
  const half = Math.max(width / 2, ...lids.map(({ along }) => Math.abs(along)));
  const across = half + width * REACH.corner;
  const down = under + width * REACH.under;
  const top = Math.max(
    over + width * 0.06,
    over + Math.max(0, edge - over) * REACH.brow,
  );
  const POWER = 2 / 2.3;
  const bent = (value: number) => Math.sign(value) * Math.abs(value) ** POWER;
  return Array.from({ length: ROUND }, (_, i) => {
    const angle = (i / ROUND) * 2 * Math.PI;
    const along = across * bent(Math.cos(angle));
    const s = bent(Math.sin(angle));
    const up = s >= 0 ? top * s : down * s;
    return {
      x: middle.x + along * ux + up * nx,
      y: middle.y + along * uy + up * ny,
    };
  });
}

/** Where the eyes of one face go on another: each one's map from its picture's pixels to the other's, and its place there. */
export type EyesLaid = {
  side: EyeSide;
  map: Affine;
  place: Point[];
  /** The open eye's outline there. */
  lids: Point[];
  /** The eye's width there, in pixels. */
  width: number;
}[];

export function layEyes(
  from: FaceIn,
  to: FaceIn,
  sides: readonly EyeSide[] = EYE_SIDES,
): EyesLaid | null {
  const [theirs, own] = [partsOf(from), partsOf(to)];
  if (!theirs || !own) return null;
  return sides.map((side) => {
    const map = mapOf(anchorsOf(theirs, own, side), theirs[side].width);
    const lids = theirs[side].lids.map((point) => affinePoint(map, point));
    return {
      side,
      map,
      place: placeOf(own[side], lids),
      lids,
      width: own[side].width,
    };
  });
}

/** The part of the picture the eyes' pixels are made for: their places, and round them what they are met with. */
export function boxOfEyes(laid: EyesLaid, { width, height }: Size): PixelBox {
  const all = laid.flatMap(({ place }) => place);
  const room = Math.ceil(Math.max(...laid.map((each) => each.width)) * 0.3) + 4;
  const x = Math.max(0, Math.floor(Math.min(...all.map((p) => p.x))) - room);
  const y = Math.max(0, Math.floor(Math.min(...all.map((p) => p.y))) - room);
  return {
    x,
    y,
    width: Math.max(
      1,
      Math.min(width, Math.ceil(Math.max(...all.map((p) => p.x))) + room) - x,
    ),
    height: Math.max(
      1,
      Math.min(height, Math.ceil(Math.max(...all.map((p) => p.y))) + room) - y,
    ),
  };
}

/** The part of the picture they come from that `box` is made of. */
export function sourceOfEyes(
  laid: EyesLaid,
  box: PixelBox,
  { width, height }: Size,
): PixelBox | null {
  const corners = laid.flatMap(({ map }) => {
    const back = invertAffine(map);
    if (!back) return [];
    return [
      [box.x, box.y],
      [box.x + box.width, box.y],
      [box.x, box.y + box.height],
      [box.x + box.width, box.y + box.height],
    ].map(([x, y]) => affinePoint(back, { x, y }));
  });
  if (!corners.length) return null;
  const x = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.x))) - 2);
  const y = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.y))) - 2);
  const right = Math.min(
    width,
    Math.ceil(Math.max(...corners.map((p) => p.x))) + 2,
  );
  const bottom = Math.min(
    height,
    Math.ceil(Math.max(...corners.map((p) => p.y))) + 2,
  );
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/** Pixels of a part of a picture. */
export type PartOf = Pixels & { x: number; y: number };

/** The mean of the pixels each of a box's takes up in another picture, through `back`; clear where that has none. */
function drawnThrough(
  source: PartOf,
  box: PixelBox,
  back: (x: number) => Affine,
) {
  const { width, height } = box;
  const data = new Uint8ClampedArray(width * height * 4);
  const right = source.width - 1;
  const bottom = source.height - 1;
  for (let x = 0; x < width; x++) {
    const [a, b, c, d, e, f] = back(x);
    // As many looks each way as pixels of theirs go into one here.
    const n = Math.min(
      8,
      Math.max(1, Math.round(Math.sqrt(Math.abs(a * d - b * c)))),
    );
    for (let y = 0; y < height; y++) {
      const sum = [0, 0, 0];
      let seen = 0;
      for (let k = 0; k < n * n; k++) {
        const px = box.x + x + ((k % n) + 0.5) / n;
        const py = box.y + y + (Math.floor(k / n) + 0.5) / n;
        const sx = a * px + c * py + e - source.x - 0.5;
        const sy = b * px + d * py + f - source.y - 0.5;
        if (sx < 0 || sy < 0 || sx > right || sy > bottom) continue;
        const x0 = Math.min(Math.floor(sx), Math.max(0, right - 1));
        const y0 = Math.min(Math.floor(sy), Math.max(0, bottom - 1));
        const [wx, wy] = [sx - x0, sy - y0];
        const i = (y0 * source.width + x0) * 4;
        const over = right > 0 ? 4 : 0;
        const next = bottom > 0 ? source.width * 4 : 0;
        for (let ch = 0; ch < 3; ch++)
          sum[ch] +=
            (source.data[i + ch] * (1 - wx) + source.data[i + over + ch] * wx) *
              (1 - wy) +
            (source.data[i + next + ch] * (1 - wx) +
              source.data[i + next + over + ch] * wx) *
              wy;
        seen++;
      }
      if (!seen) continue;
      const to = (y * width + x) * 4;
      for (let ch = 0; ch < 3; ch++) data[to + ch] = sum[ch] / seen;
      data[to + 3] = 255;
    }
  }
  return { width, height, data };
}

/** Whether a point is inside a way round. */
function inside(place: readonly Point[], x: number, y: number): boolean {
  let is = false;
  for (let i = 0, j = place.length - 1; i < place.length; j = i++) {
    const [p, q] = [place[i], place[j]];
    if (
      p.y > y !== q.y > y &&
      x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x
    )
      is = !is;
  }
  return is;
}

/** How far a channel's light is taken to that round it at most, down and up: a face in shade made much lighter shows its every glint. */
const GAIN = [0.35, 2] as const;
/** How wide round a place its skin's light is read: of the eye's width. */
const SHADE = 0.3;

/**
 * How light the skin is all over a box, the eyes themselves left out: the
 * mean of what is round each place, of the pixels `skin` marks.
 */
function shadeOf(
  data: Uint8ClampedArray,
  skin: Uint8Array,
  { width, height }: Size,
  sigma: number,
): Float32Array {
  const plane = new Float32Array(width * height * 4);
  for (let i = 0; i < skin.length; i++) {
    if (!skin[i]) continue;
    for (let ch = 0; ch < 3; ch++) plane[i * 4 + ch] = data[i * 4 + ch];
    plane[i * 4 + 3] = 1;
  }
  boxBlur(plane, width, height, sigma, 4);
  return plane;
}

/**
 * The eyes' pixels for `box` of the picture they go on (`own`, its pixels
 * there): brought there from `theirs`, each by its own map, as light as the
 * skin there is, and no sharper or cleaner than it. And how
 * far the two are still from each other all along the edge, in levels: what
 * is no skin in one of them (hair, a frame of glasses) crosses it when
 * that is much.
 */
export function eyePixels(
  laid: EyesLaid,
  own: PartOf,
  theirs: PartOf,
): { pixels: Pixels; edge: number } {
  const { width, height } = own;
  const backs = laid.map(({ map, place }) => ({
    back: invertAffine(map) ?? map,
    x: middleOf(place).x,
  }));
  // Between the two, whichever is nearer: no place reaches there.
  const nearest = (x: number) =>
    backs.reduce((best, each) =>
      Math.abs(each.x - x) < Math.abs(best.x - x) ? each : best,
    ).back;
  const pixels = drawnThrough(theirs, own, (x) => nearest(own.x + x));
  const { data } = pixels;

  // The skin round the places: what the two have in common.
  const within = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (
        laid.some(({ place }) =>
          inside(place, own.x + x + 0.5, own.y + y + 0.5),
        )
      )
        within[y * width + x] = 1;
  // As light as the skin of the face they go on, place by place: one side
  // of a face may be in shade, and the light may come from elsewhere.
  const skin = new Uint8Array(within.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (
        data[i * 4 + 3] === 255 &&
        !laid.some(({ lids }) => inside(lids, own.x + x + 0.5, own.y + y + 0.5))
      )
        skin[i] = 1;
    }
  const sigma = Math.max(1, ...laid.map((each) => each.width * SHADE));
  const here = shadeOf(own.data, skin, own, sigma);
  const there = shadeOf(data, skin, own, sigma);
  for (let i = 0; i < within.length; i++) {
    const seen = there[i * 4 + 3];
    if (seen < 1e-3) continue;
    for (let ch = 0; ch < 3; ch++) {
      const gain =
        (here[i * 4 + ch] / seen + 4) / (there[i * 4 + ch] / seen + 4);
      data[i * 4 + ch] *= Math.min(GAIN[1], Math.max(GAIN[0], gain));
    }
  }

  // No sharper than the face they go on, read where both show the same.
  const outside = (i: number) => !within[i] && data[i * 4 + 3] === 255;
  const [soft, sharp] = [own.data, data].map((of) =>
    edgeBlur(of, width, height, outside),
  );
  if (soft !== null && sharp !== null && soft > sharp) {
    const sigma = Math.sqrt(soft * soft - sharp * sharp);
    if (sigma >= 0.3) {
      const plane = Float32Array.from(data);
      boxBlur(plane, width, height, sigma, 4);
      for (let i = 0; i < data.length; i++) if (i % 4 !== 3) data[i] = plane[i];
    }
  }
  matchGrain(data, own.data, width, height, { amount: 1, seed: 1 });

  // Along the edge, once what changes slowly along it is met: that is
  // light, and what is left is something in one of them alone.
  const offs = laid.map(({ place }) => {
    const seen = place.flatMap((p, i) => {
      const q = place[(i + 1) % place.length];
      return Array.from({ length: 4 }, (_, k) => {
        const x = Math.round(p.x + ((q.x - p.x) * k) / 4 - own.x);
        const y = Math.round(p.y + ((q.y - p.y) * k) / 4 - own.y);
        if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return 0;
        const at = (of: Uint8ClampedArray) => {
          let sum = 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const i = ((y + dy) * width + x + dx) * 4;
              sum += 0.299 * of[i] + 0.587 * of[i + 1] + 0.114 * of[i + 2];
            }
          return sum / 9;
        };
        return at(data) - at(own.data);
      });
    });
    const n = seen.length;
    const reach = Math.round(n / 8);
    const left = seen.map((each, i) => {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += seen[(i + k + n) % n];
      return each - sum / (2 * reach + 1);
    });
    return Math.sqrt(left.reduce((sum, each) => sum + each ** 2, 0) / n);
  });
  return { pixels, edge: Math.max(0, ...offs) };
}

/** Maps of a picture that shows only a part, or a smaller copy: `laid` made on `was`, for one `now` large. */
export const eyesAt = (laid: EyesLaid, was: Size, now: Size): EyesLaid =>
  laid.map((each) => ({
    ...each,
    map: multiplyAffine(each.map, [
      was.width / now.width,
      0,
      0,
      was.height / now.height,
      0,
      0,
    ]),
  }));
