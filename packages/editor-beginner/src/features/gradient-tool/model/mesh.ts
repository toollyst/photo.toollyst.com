import { addMeshLines } from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { type ColorMesh, meshPlaceAt, normalizeColorMesh } from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  pickedNow,
  pickPoints,
} from '../../../shared/model/tools/picked-points';
import { type Graded, gradedNow, setGraded } from './on-photo';

/* The points of a gradient mesh, each a color at a place of its box (0–1). */

export const meshIn = ({ values }: Graded): ColorMesh | null =>
  normalizeColorMesh(values.mesh);

export const meshPlaces = ({ points }: ColorMesh): XY[] =>
  Array.from({ length: points.length / 2 }, (_, i) => ({
    x: points[i * 2],
    y: points[i * 2 + 1],
  }));

/** Those picked changed as said, where they are and their colors. */
export function changeMesh(
  photoId: string,
  change: (point: { at: XY; color: string; opacity: number }) => {
    at?: XY;
    color?: string;
    opacity?: number;
  },
) {
  const graded = gradedNow(photoId);
  const mesh = graded && meshIn(graded);
  if (!mesh) return;
  const points = [...mesh.points];
  const colors = [...mesh.colors];
  const opacity = mesh.opacity ? [...mesh.opacity] : colors.map(() => 100);
  const swatches = mesh.swatches && [...mesh.swatches];
  for (const index of pickedNow(graded.stepId)) {
    if (index >= colors.length) continue;
    const next = change({
      at: { x: points[index * 2], y: points[index * 2 + 1] },
      color: colors[index],
      opacity: opacity[index],
    });
    if (next.at) {
      points[index * 2] = next.at.x;
      points[index * 2 + 1] = next.at.y;
    }
    if (next.color) {
      colors[index] = next.color;
      if (swatches) swatches[index] = null;
    }
    if (next.opacity !== undefined) opacity[index] = next.opacity;
  }
  setGraded(photoId, graded, {
    mesh: { ...mesh, points, colors, opacity, ...(swatches && { swatches }) },
  });
}

/** Lines both ways through the place pressed (0–1 of the box), the point where they cross picked; false off the mesh. */
export function addLinesAt(
  photoId: string,
  graded: Graded,
  at: XY,
  reach: number,
): boolean {
  const mesh = meshIn(graded);
  if (!mesh) return false;
  const place = meshPlaceAt(mesh, at);
  if (place.away > reach) return false;
  usePhotoStore
    .getState()
    .edit(photoId, (photo) =>
      addMeshLines(photo, graded.stepId, { column: place.s, row: place.t }),
    );
  const now = gradedNow(photoId);
  const made = now && meshIn(now);
  if (!made) return false;
  // The point nearest to the press is the one the lines made.
  let best = 0;
  let least = Infinity;
  meshPlaces(made).forEach((each, index) => {
    const away = Math.hypot(each.x - at.x, each.y - at.y);
    if (away >= least) return;
    least = away;
    best = index;
  });
  pickPoints(graded.stepId, [best]);
  return true;
}
