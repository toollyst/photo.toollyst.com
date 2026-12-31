import type { PathData } from '../path/vector-path';
import {
  eyeOf,
  fittingInset,
  insetLoops,
  pivotOf,
  type ThreeDSettings,
  towardLight,
} from '../three-d';
import type { Size } from '../types';
import {
  drawSolid,
  type SeenSolid,
  type SolidArt,
  type SolidPart,
  type SolidView,
  seenSolid,
} from './draw';
import { type SolidMesh, solidMesh } from './mesh';

/*
 * A 3D object by its values, put together: made of its outline, seen from
 * where its values say, drawn part by part. Pure.
 */

/** An outline and how it is made a 3D object, in pixels round its box's middle. */
export type SolidShape = {
  path: PathData;
  box: Size;
  settings: ThreeDSettings;
  /** Its color, and the one its shade goes to, 0–255. */
  color: readonly number[];
  shade: readonly number[];
};

export const meshOfSolid = ({ path, box, settings }: SolidShape): SolidMesh =>
  solidMesh(path, box, settings, { by: insetLoops, fits: fittingInset });

/** Seen where `place` puts the box: it turns about its middle, a revolve about its axis. */
export function seeSolid(
  { box, settings }: SolidShape,
  mesh: SolidMesh,
  place: SolidView['place'],
): SeenSolid {
  const pivot = pivotOf(box, settings);
  return seenSolid(mesh, {
    rotateX: settings.rotateX,
    rotateY: settings.rotateY,
    rotateZ: settings.rotateZ,
    eye: eyeOf(box, settings),
    place: {
      ...place,
      e: place.e + place.a * pivot,
      f: place.f + place.b * pivot,
    },
  });
}

/** Draws it in a picture `size`, lit as its values say, a part at a time. */
export function putSolid(
  { settings, color, shade }: SolidShape,
  seen: SeenSolid,
  size: Size,
  art: readonly (SolidArt | null)[],
  put: (part: SolidPart) => void,
) {
  drawSolid(
    seen,
    size,
    {
      color,
      shade,
      light: {
        toward: towardLight(settings),
        intensity: settings.intensity,
        ambient: settings.ambient,
        highlight: settings.highlight,
      },
      art,
    },
    put,
  );
}

/** The object alone, as large as fits in the middle of a square `side` pixels across: RGBA. */
export function solidPicture(
  shape: SolidShape,
  side: number,
): Uint8ClampedArray | null {
  const mesh = meshOfSolid(shape);
  const flat = seeSolid(shape, mesh, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
  if (!flat.box) return null;
  const { left, top, right, bottom } = flat.box;
  const by = side / Math.max(right - left, bottom - top);
  const seen = seeSolid(shape, mesh, {
    a: by,
    b: 0,
    c: 0,
    d: by,
    e: side / 2 - ((left + right) / 2) * by,
    f: side / 2 - ((top + bottom) / 2) * by,
  });
  const data = new Uint8ClampedArray(side * side * 4);
  putSolid(shape, seen, { width: side, height: side }, [], (part) => {
    for (let y = 0; y < part.height; y++) {
      const from = y * part.width * 4;
      data.set(
        part.data.subarray(from, from + part.width * 4),
        ((y + part.y) * side + part.x) * 4,
      );
    }
  });
  return data;
}
