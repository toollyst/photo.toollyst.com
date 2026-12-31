import { fillPolygon } from '../../core/path/fill-polygon';
import type { SkinArea } from '../../retouch/skin';
import { distanceToShape } from '../../style/alpha';
import { CHIN, type FaceParts, type Point } from './points';

/*
 * Where a face's skin is, from its points: inside the outline, but not the
 * eyes, brows, lips or nostrils, with a margin round each of them, and a
 * soft edge that lies wholly inside, so nothing past the outline or in the
 * eyes changes. Worked out on a grid the face is WORK_SIZE cells tall in
 * (or the image's own pixels, for a smaller face), which the skin is evened
 * on too. Plain arithmetic, no canvas.
 */

/** The face's height in grid cells: enough for tone and blemishes, small enough to be quick. */
const WORK_SIZE = 400;
/** The space kept round the eyes, brows, lips and nostrils, as a share of the face's size. */
const MARGIN = 0.015;
/** How far in from its edge the skin takes to reach full strength, as a share of the face's size. */
const FEATHER = 0.04;
/** Room round the outline in the box, for the filters to read, as a share of the face's size. */
const ROOM = 0.06;

/** The face's size in pixels: from the top of the forehead to the chin. */
export const faceSize = (parts: FaceParts) =>
  Math.hypot(
    parts.oval[CHIN].x - parts.oval[0].x,
    parts.oval[CHIN].y - parts.oval[0].y,
  );

const smoothstep = (n: number) => {
  const t = Math.min(1, Math.max(0, n));
  return t * t * (3 - 2 * t);
};

/**
 * The skin of a face on a `width` × `height` image: its box, the grid and
 * the mask on it. Null when the face is off the image or too small to have
 * skin worth smoothing.
 */
export function skinArea(
  parts: FaceParts,
  width: number,
  height: number,
  /** How tall the face is on the grid, at most. */
  cells = WORK_SIZE,
): SkinArea | null {
  const size = faceSize(parts);
  if (size < 8) return null;
  const xs = parts.oval.map((p) => p.x);
  const ys = parts.oval.map((p) => p.y);
  const room = ROOM * size;
  const left = Math.max(0, Math.floor(Math.min(...xs) - room));
  const top = Math.max(0, Math.floor(Math.min(...ys) - room));
  const right = Math.min(width, Math.ceil(Math.max(...xs) + room));
  const bottom = Math.min(height, Math.ceil(Math.max(...ys) + room));
  if (right - left < 2 || bottom - top < 2) return null;
  const box = { x: left, y: top, width: right - left, height: bottom - top };
  const cell = Math.max(1, size / cells);
  const grid = {
    width: Math.max(2, Math.round(box.width / cell)),
    height: Math.max(2, Math.round(box.height / cell)),
  };
  const kx = grid.width / box.width;
  const ky = grid.height / box.height;
  const toGrid = (points: readonly Point[]) =>
    points.map((p) => ({ x: (p.x - box.x) * kx, y: (p.y - box.y) * ky }));
  const count = grid.width * grid.height;
  const inside = new Uint8Array(count);
  fillPolygon(toGrid(parts.oval), grid.width, grid.height, inside);
  const holes = new Uint8Array(count);
  for (const part of [
    ...parts.eyes,
    ...parts.brows,
    parts.lips,
    parts.nostrils,
  ]) {
    fillPolygon(toGrid(part), grid.width, grid.height, holes, 255);
  }
  // Skin: inside the outline and more than the margin from every hole.
  const nearHole = distanceToShape({
    data: new Uint8ClampedArray(holes.buffer),
    ...grid,
  });
  const margin = (MARGIN * size) / cell;
  const skin = new Uint8ClampedArray(count);
  for (let i = 0; i < count; i++) {
    skin[i] = inside[i] && nearHole[i] > margin ? 0 : 255;
  }
  // `skin` is set where it is not skin: each cell's distance to it is how
  // deep in the skin the cell is.
  const depth = distanceToShape({ data: skin, ...grid });
  const feather = (FEATHER * size) / cell;
  const mask = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    mask[i] = skin[i] ? 0 : smoothstep((depth[i] - 0.5) / feather);
  }
  return { box, grid, mask, size };
}
