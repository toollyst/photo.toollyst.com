import {
  FULL_PLACEMENT,
  type Placement,
  refitPlacement,
  type Size,
  WARP_STYLES,
  type WarpMesh,
  type WarpStyle,
  warpStyle,
  withCorners,
} from '@photo/engine';

import type { PsdLayer, PsdLinkedFile, PsdPlacedWarp } from './psd';
import { smartFiltersFromPsd } from './psd-filters';

/*
 * Photoshop's smart objects, as a layer that holds a file (a Photoshop
 * file, or a picture) placed by its four corners. One comes in as a layer
 * whose transform is those corners (a board's `placement`, Photoshop's
 * Free Transform and Distort) with the file's own picture on it at full
 * size, so it scales, turns and bends again without loss; a warp is its
 * box's warp (a named one, or Photoshop's custom mesh); its smart filters
 * are filter layers round it (`psd-filters.ts`). Ones warped by a mesh of
 * more patches, ones with a smart filter this app doesn't have and ones
 * holding vector art or linked from outside come in as their pixels, as
 * before.
 */

/** What a smart object holds that comes in: a Photoshop file's picture, or a picture's bytes. */
export type PsdSmart = {
  data: Uint8Array;
  type: 'psd' | 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
  /** Its warp, in 0–1 of its box. */
  warp?: WarpMesh;
};

const starts = (data: Uint8Array, bytes: number[], at = 0) =>
  bytes.every((byte, i) => data[at + i] === byte);

/** The kind of file `data` is, by its first bytes; null for one not read. */
function kindOf(data: Uint8Array): PsdSmart['type'] | null {
  if (starts(data, [0x38, 0x42, 0x50, 0x53])) return 'psd';
  if (starts(data, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (starts(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts(data, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (
    starts(data, [0x52, 0x49, 0x46, 0x46]) &&
    starts(data, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }
  return null;
}

/** Points of a mesh this many a side, sampled from a custom warp. */
const SAMPLES = 5;

/** The four cubic Bernstein weights at `t`. */
const bernstein = (t: number) => {
  const u = 1 - t;
  return [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
};

/**
 * A smart object's warp as a mesh of its box (0–1, the points the surface
 * passes through): a named style by its bend and distortions, or a custom
 * mesh (Photoshop's one bicubic patch of 4 × 4 control points over its
 * `bounds`) sampled 5 × 5. Undefined when it bends nothing; null for one
 * not read (a mesh of more patches).
 */
export function smartWarp(
  warp: PsdPlacedWarp | undefined,
  aspect: number,
): WarpMesh | null | undefined {
  if (!warp?.style || warp.style === 'none') return undefined;
  if (warp.style !== 'custom') {
    if (!warp.value && !warp.perspective && !warp.perspectiveOther) {
      return undefined;
    }
    const style = warp.style.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    if (!(WARP_STYLES as readonly string[]).includes(style)) return null;
    return warpStyle(style as WarpStyle, warp.value ?? 0, {
      horizontal: warp.perspective ?? 0,
      vertical: warp.perspectiveOther ?? 0,
      axis: warp.rotate === 'vertical' ? 'vertical' : 'horizontal',
      aspect,
    });
  }
  const points = warp.customEnvelopeWarp?.meshPoints;
  const { bounds } = warp;
  if (
    !points ||
    !bounds ||
    (warp.uOrder ?? 4) !== 4 ||
    (warp.vOrder ?? 4) !== 4 ||
    points.length !== 16
  ) {
    return null;
  }
  const left = bounds.left.value;
  const top = bounds.top.value;
  const width = bounds.right.value - left;
  const height = bounds.bottom.value - top;
  if (!(width > 0 && height > 0)) return null;
  const mesh: number[] = [];
  for (let j = 0; j < SAMPLES; j++) {
    const bv = bernstein(j / (SAMPLES - 1));
    for (let i = 0; i < SAMPLES; i++) {
      const bu = bernstein(i / (SAMPLES - 1));
      let x = 0;
      let y = 0;
      for (let row = 0; row < 4; row++) {
        for (let column = 0; column < 4; column++) {
          const weight = bu[column] * bv[row];
          x += weight * points[row * 4 + column].x;
          y += weight * points[row * 4 + column].y;
        }
      }
      mesh.push((x - left) / width, (y - top) / height);
    }
  }
  const flat = mesh.every(
    (n, k) =>
      Math.abs(
        n -
          (k % 2 ? Math.floor(k / 2 / SAMPLES) : (k / 2) % SAMPLES) /
            (SAMPLES - 1),
      ) < 1e-4,
  );
  return flat ? undefined : { columns: SAMPLES, rows: SAMPLES, points: mesh };
}

/**
 * The file smart object `layer` shows, when it comes in as a smart
 * object; null otherwise, with why said to `skip`.
 */
export function smartObjectOf(
  layer: PsdLayer,
  files: readonly PsdLinkedFile[] | undefined,
  skip: (phrase: string) => void,
): PsdSmart | null {
  const placed = layer.placedLayer;
  if (!placed) return null;
  const [x0, y0, x1, y1, , , x3, y3] = placed.transform;
  const aspect = Math.hypot(x1 - x0, y1 - y0) / Math.hypot(x3 - x0, y3 - y0);
  const warp = smartWarp(placed.warp, Number.isFinite(aspect) ? aspect : 1);
  if (warp === null) {
    skip('warped smart objects (as pixels)');
    return null;
  }
  // Whether each filter is here; the lengths are taken where it comes in.
  if (!smartFiltersFromPsd(placed.filter, { width: 1, height: 1 })) {
    skip('smart filters this app doesn’t have (as pixels)');
    return null;
  }
  const data = files?.find((file) => file.id === placed.id)?.data;
  if (!data) {
    skip('smart objects linked to files outside (as pixels)');
    return null;
  }
  const type = kindOf(data);
  if (!type) {
    skip('smart objects holding vector art (as pixels)');
    return null;
  }
  return warp ? { data, type, warp } : { data, type };
}

/**
 * Where a smart object's picture goes, as a box with corners: its corners
 * (`transform`, or after a distort `nonAffineTransform`, in pixels of
 * the file, top left first) as 0–1 units of `file`. Null when they don't
 * make a quad that bulges out.
 */
export function smartPlacement(
  corners: readonly number[],
  file: Size,
  warp?: WarpMesh,
): Placement | null {
  const placement = cornerPlacement(corners, file);
  return placement && warp
    ? refitPlacement({ ...placement, warp }, file)
    : placement;
}

function cornerPlacement(
  corners: readonly number[],
  file: Size,
): Placement | null {
  if (corners.length !== 8 || !corners.every(Number.isFinite)) return null;
  const xs = corners.filter((_, i) => i % 2 === 0);
  const ys = corners.filter((_, i) => i % 2 === 1);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  if (width <= 0 || height <= 0) return null;
  const box: Placement = {
    ...FULL_PLACEMENT,
    x: left / file.width,
    y: top / file.height,
    width: width / file.width,
    height: height / file.height,
  };
  const [x0, y0, x1, y1, x2, y2, x3, y3] = corners;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  // Only moved and scaled: the box itself.
  if (
    near(y0, y1) &&
    near(y2, y3) &&
    near(x0, x3) &&
    near(x1, x2) &&
    x1 > x0 &&
    y3 > y0
  ) {
    return box;
  }
  return withCorners(
    box,
    corners.map((n, i) => n / (i % 2 ? file.height : file.width)),
    file,
  );
}
