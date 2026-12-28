import { edgeBlur } from '../../filters/composite';
import { faceParts, type Point } from './points';

/*
 * What Lightroom's assisted culling reads in a photo: whether each face's
 * eyes are open (from the face model's points: how far the lids are apart
 * for how wide the eye is), and how sharp the photo is, at its eyes where
 * there are faces (the edges' blur, as a Gaussian's σ). Read on a copy
 * whose long side is CULL_SIDE, so photos of any size compare. Pure.
 */

/** The long side a photo is read at. */
export const CULL_SIDE = 1280;

/** Lids closer than this share of the eye's width: closed (open eyes read about 0.3). */
export const EYES_CLOSED = 0.14;

/** Edges blurred past this σ (px at CULL_SIDE): out of focus. */
export const OUT_OF_FOCUS = 2;

/** One face as read. */
export type FaceReading = {
  /** Its box, 0–1 of the photo. */
  box: { x: number; y: number; width: number; height: number };
  /** How open its eyes are (the more open eye): lids apart for the eye's width. */
  open: number;
  /** Its eyes' edges' blur, σ px at CULL_SIDE; null with too few edges to read. */
  blur: number | null;
};

/** A photo as read for culling. */
export type CullReading = {
  faces: FaceReading[];
  /** The whole photo's edges' blur, σ px at CULL_SIDE; null with too few edges. */
  blur: number | null;
};

/**
 * How open an eye is from its outline (MediaPipe's 16 points: the outer
 * corner, the lower lid, the inner corner, the upper lid): the lids' mean
 * distance across its middle, for the distance between its corners.
 */
export function eyeOpenness(eye: readonly Point[]): number {
  if (eye.length !== 16) return 0;
  const width = Math.hypot(eye[8].x - eye[0].x, eye[8].y - eye[0].y);
  if (width <= 0) return 0;
  let apart = 0;
  // Lower lid 2–6 against the upper lid across from it (14–10).
  for (let k = 2; k <= 6; k++) {
    const lower = eye[k];
    const upper = eye[16 - k];
    apart += Math.hypot(upper.x - lower.x, upper.y - lower.y);
  }
  return apart / 5 / width;
}

/**
 * A photo's culling reading, from its pixels (`data`, `width` × `height`,
 * RGBA) and its faces' points (the face layer's, 0–1). Each face's eye
 * blur is read round its eyes (their box, as far again round it).
 */
export function cullReading(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  faces: readonly (readonly number[])[],
): CullReading {
  const scale = CULL_SIDE / Math.max(width, height, 1);
  const told = (blur: number | null) =>
    blur === null ? null : Math.round(blur * scale * 100) / 100;
  const found: FaceReading[] = [];
  for (const points of faces) {
    const parts = faceParts(points, width, height);
    if (!parts) continue;
    const xs = parts.oval.map((p) => p.x);
    const ys = parts.oval.map((p) => p.y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    const eyes = [...parts.eyes[0], ...parts.eyes[1]];
    const ex = eyes.map((p) => p.x);
    const ey = eyes.map((p) => p.y);
    const eyeLeft = Math.min(...ex);
    const eyeRight = Math.max(...ex);
    const eyeTop = Math.min(...ey);
    const eyeBottom = Math.max(...ey);
    const padX = (eyeRight - eyeLeft) / 2;
    const padY = Math.max(eyeBottom - eyeTop, (eyeRight - eyeLeft) / 4);
    const x0 = Math.max(0, Math.floor(eyeLeft - padX));
    const x1 = Math.min(width - 1, Math.ceil(eyeRight + padX));
    const y0 = Math.max(0, Math.floor(eyeTop - padY));
    const y1 = Math.min(height - 1, Math.ceil(eyeBottom + padY));
    found.push({
      box: {
        x: round3(left / width),
        y: round3(top / height),
        width: round3((Math.max(...xs) - left) / width),
        height: round3((Math.max(...ys) - top) / height),
      },
      open: round3(
        Math.max(eyeOpenness(parts.eyes[0]), eyeOpenness(parts.eyes[1])),
      ),
      blur: told(blurIn(data, width, height, { x0, y0, x1, y1 })),
    });
  }
  return { faces: found, blur: told(edgeBlur(data, width, height)) };
}

/** As far round a box as reading its edges' blur looks: three times the most it blurs by. */
const ROUND = 50;

/** The blur of the edges in a box: only what is in reach of it is read, so a crowd takes no longer than one. */
function blurIn(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number },
): number | null {
  const left = Math.max(0, x0 - ROUND);
  const top = Math.max(0, y0 - ROUND);
  const w = Math.min(width, x1 + ROUND + 1) - left;
  const h = Math.min(height, y1 + ROUND + 1) - top;
  if (w <= 0 || h <= 0) return null;
  const near = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((top + y) * width + left) * 4;
    near.set(data.subarray(from, from + w * 4), y * w * 4);
  }
  return edgeBlur(near, w, h, (i) => {
    const x = left + (i % w);
    const y = top + Math.floor(i / w);
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  });
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
