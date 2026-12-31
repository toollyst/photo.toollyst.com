import {
  halfOf,
  type ProjectionKeeps,
  projectionFor,
  projectionPlan,
  type Size,
  stretchAt,
  stretchOfLens,
} from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { editStepProps, insertStep } from '../edits';
import type { PhotoPorts } from '../flows';
import { foundBy } from '../history/again';
import { orderFaces } from './face';
import { heldOwn, ownStep } from './own';
import { ownValue } from './own-values';
import { LENS_TOOL } from './photo-side';

/*
 * How much of what a wide lens stretches near the photo's edges is taken
 * back (`projection`, of the photo's own Lens correction), by the faces in
 * it: the least that brings the most stretched of them back. The faces only
 * say how much; the photo is bent as a whole, by one formula.
 */

/** What there is to say of what the faces asked for. */
export type EdgesSaid =
  /** No face was found. */
  | 'none'
  /** None is stretched to be seen: they are near the middle, or the lens isn't wide. */
  | 'fine'
  /** One in a corner stays stretched, as walls and floors are kept straight. */
  | 'corners';

export type EdgesFound = {
  /** The slider's value; null: nothing is to be done. */
  projection: number | null;
  said: EdgesSaid | null;
  /** The file doesn't say how wide its lens is: taken for `USUAL_MM`. */
  guessed?: true;
};

/** What a photo that doesn't say was likely taken at: the wide end of a kit lens, a phone's main camera. */
export const USUAL_MM = 24;
/** A face still stretched this much more than another way is seen to be. */
const SEEN = 1.12;

export type EdgesPorts = Pick<PhotoPorts, 'faces'> & {
  /** The 35 mm equivalent its file says it was taken at; null when it doesn't. */
  focal35(): Promise<number | null>;
};

/** What the photo keeps as it is while its edges are taken back. */
export const edgesKeep = (photo: PhotoDocument): ProjectionKeeps =>
  ownValue(photo, LENS_TOOL, 'projectionKeeps') === 'faces' ? 'faces' : 'lines';

/** What the faces of a `size` photo ask for. */
export async function findEdges(
  size: Size,
  keeps: ProjectionKeeps,
  ports: EdgesPorts,
): Promise<EdgesFound> {
  const [faces, says] = await Promise.all([
    ports.faces('photo').then(orderFaces),
    ports.focal35().catch(() => null),
  ]);
  if (!faces.length) return { projection: null, said: 'none' };
  const focal = says || USUAL_MM;
  const guessed = says ? {} : ({ guessed: true } as const);
  const half = halfOf(size);
  const places = faces.map(
    ({ box }) =>
      [
        (box.x + box.width / 2 - 0.5) * 2 * half.x,
        (box.y + box.height / 2 - 0.5) * 2 * half.y,
      ] as const,
  );
  const projection = projectionFor(places, focal, keeps, half);
  if (projection === null) {
    return { projection: null, said: 'fine', ...guessed };
  }
  const plan = projectionPlan(projection, keeps, half);
  const lens = stretchOfLens(focal);
  const left = Math.max(...places.map(([x, y]) => stretchAt(plan, lens, x, y)));
  return {
    projection: projection || null,
    said: left > SEEN ? 'corners' : null,
    ...guessed,
  };
}

/** Sets how much is taken back, and what is kept, as one edit; null when it is so already, or the photo's lens is hidden or locked. */
export function setEdges(
  photo: PhotoDocument,
  projection: number,
  others: string[] = [],
  keeps: ProjectionKeeps = edgesKeep(photo),
): Edit<string> | null {
  if (
    heldOwn(photo, [LENS_TOOL]).length ||
    (Number(ownValue(photo, LENS_TOOL, 'projection') ?? 0) === projection &&
      edgesKeep(photo) === keeps)
  ) {
    return null;
  }
  const { selection } = photo;
  const step = ownStep(photo, LENS_TOOL);
  const values = { projection, projectionKeeps: keeps };
  let made: Edit<string> | null;
  if (step) {
    const set = editStepProps(
      photo,
      step.id,
      Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
    );
    made = set && { ...set, result: step.id };
  } else {
    made = insertStep(
      { ...photo, selection: { kind: 'output' } },
      { toolId: LENS_TOOL, index: 0, values, others },
    );
  }
  if (!made) return null;
  const { key: _key, live: _live, ...edit } = made;
  return foundBy(
    { ...edit, label: 'Edge stretch', selection },
    { find: 'edges', keeps },
  );
}
