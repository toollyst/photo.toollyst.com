import {
  FULL_PLACEMENT,
  type Placement,
  type Size,
  withCorners,
} from '@photo/engine';

import type { PsdLayer, PsdLinkedFile, PsdPlacedWarp } from './psd';

/*
 * Photoshop's smart objects, as a layer that holds a file (a Photoshop
 * file, or a picture) placed by its four corners. One comes in as a layer
 * whose transform is those corners (a board's `placement`, Photoshop's
 * Free Transform and Distort) with the file's own picture on it at full
 * size, so it scales, turns and bends again without loss. Warped ones,
 * ones with smart filters and ones holding vector art or linked from
 * outside come in as their pixels, as before.
 */

/** What a smart object holds that comes in: a Photoshop file's picture, or a picture's bytes. */
export type PsdSmart = {
  data: Uint8Array;
  type: 'psd' | 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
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

/**
 * Whether a warp leaves the smart object flat: none, a named one bending
 * nothing, or a custom mesh still the even grid over its bounds (what
 * Photoshop writes for one never warped).
 */
function unwarped(warp: PsdPlacedWarp | undefined): boolean {
  if (!warp?.style || warp.style === 'none') return true;
  if (warp.style !== 'custom') {
    return !warp.value && !warp.perspective && !warp.perspectiveOther;
  }
  const points = warp.customEnvelopeWarp?.meshPoints;
  const { bounds } = warp;
  if (!points || !bounds) return false;
  const columns = warp.uOrder ?? 4;
  const rows = warp.vOrder ?? 4;
  if (points.length !== columns * rows) return false;
  const left = bounds.left.value;
  const top = bounds.top.value;
  const width = bounds.right.value - left;
  const height = bounds.bottom.value - top;
  const near = (a: number, b: number, size: number) =>
    Math.abs(a - b) <= Math.max(1e-6, size * 1e-4);
  return points.every(
    (point, i) =>
      near(point.x, left + ((i % columns) / (columns - 1)) * width, width) &&
      near(
        point.y,
        top + (Math.floor(i / columns) / (rows - 1)) * height,
        height,
      ),
  );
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
  if (!unwarped(placed.warp)) {
    skip('warped smart objects (as pixels)');
    return null;
  }
  if (placed.filter?.enabled !== false && placed.filter?.list?.length) {
    skip('smart filters (as pixels)');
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
  return { data, type };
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
