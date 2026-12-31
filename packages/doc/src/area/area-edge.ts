// The selection's edge refined (Photoshop's Select and Mask), as values that
// stay: a hand's sliders and brush and an agent's `refine` change the same
// ones, and only what is given changes.

import {
  type AnswerJob,
  type Area,
  type AreaEdge,
  type AreaHair,
  type AreaModify,
  autoEdge,
  EDGE_VALUES,
  type EdgeBrush,
  type EdgeStroke,
  type EdgeValue,
  edgeLimits,
  normalizeArea,
  type Size,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { answerJob, areaEdit, sampledNow, shortOf } from './area';

/**
 * What the edge of a selection is given, the way one sees it: moved out is
 * more of what is selected, whether it was inverted or not. Lengths in % of
 * the picture's shorter side.
 */
export type EdgeNow = Record<EdgeValue, number> & {
  /** Its soft edge. */
  feather: number;
  /** The color it loses along its edge once it is a mask, 0–100. */
  decontaminate: number;
  /** What is painted on it, the first first. */
  strokes: EdgeStroke[];
};

const NOTHING: AreaEdge = {
  kind: 'edge',
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  move: 0,
};

/** The change that is the edge's: the last, when it is of all of the selection. Any other is part of its shape. */
function ownEdge({ modify }: Area): AreaEdge | null {
  const last = modify?.at(-1);
  return last?.kind === 'edge' && !last.within ? last : null;
}

/** Its changes, and the last of them that is the edge's own, apart. */
function changesOf(area: Area): { under: AreaModify[]; own: AreaEdge | null } {
  const own = ownEdge(area);
  const all = area.modify ?? [];
  return { under: own ? all.slice(0, -1) : [...all], own };
}

/** The hair found along its edge by the model, which its edge's own values go on from; null when none is. */
export function hairNow(area: Area): AreaHair | null {
  const last = changesOf(area).under.at(-1);
  return last?.kind === 'hair' && !last.within ? last : null;
}

const TURNED: Partial<Record<EdgeBrush, EdgeBrush>> = {
  add: 'take',
  take: 'add',
};
/** Strokes as they are of what an inverted selection leaves out, or back. */
const turned = (strokes: readonly EdgeStroke[]): EdgeStroke[] =>
  strokes.map((stroke) => {
    const brush = TURNED[stroke.brush];
    return brush ? { ...stroke, brush } : stroke;
  });

/** What the edge of a selection is given now. */
export function edgeNow(area: Area): EdgeNow {
  const {
    strokes = [],
    specks,
    even,
    radius,
    contrast,
    move,
  } = ownEdge(area) ?? NOTHING;
  return {
    specks,
    even,
    radius,
    contrast,
    move: area.invert && move ? -move : move,
    strokes: area.invert ? turned(strokes) : strokes,
    feather: area.feather,
    decontaminate: area.decontaminate ?? 0,
  };
}

/** The change of a selection that is its edge's, as it is kept; null when nothing of it is refined but its softness. */
export const edgeKept = (area: Area): AreaEdge | null => ownEdge(area);

/**
 * What picture the selection's edge is found again in: the one that shows
 * now (null), or another, told as the render worker takes it.
 */
export function edgePicture(photo: PhotoDocument): AnswerJob | null {
  const own = photo.area && ownEdge(photo.area);
  if (!own?.from && !own?.upTo) return null;
  const job = answerJob(photo, { kind: 'pixels' }, own);
  return job.look.under || job.look.jobs ? job : null;
}

/** Whether anything of its edge is refined. */
export const isEdgeRefined = (area: Area): boolean =>
  ownEdge(area) !== null ||
  hairNow(area) !== null ||
  area.feather > 0 ||
  !!area.decontaminate;

/** Whether it is refined otherwise than softened, so what it holds can be another. */
export const isEdgeReshaped = (area: Area): boolean => {
  const own = ownEdge(area);
  return (
    hairNow(area) !== null ||
    (!!own && (!!own.strokes?.length || EDGE_VALUES.some((key) => own[key])))
  );
};

/**
 * Changes what the edge of the selection is given: only the values named,
 * the rest as they are, over whatever made its shape. A new length is no
 * more than one can be given on the picture (`frame`, `edgeLimits`). What it
 * is found again in is the picture as it shows the first time it is.
 * Changes of one value close together are one undo. Null without a
 * selection, or when nothing changes.
 */
export function changeEdge(
  photo: PhotoDocument,
  values: Partial<EdgeNow>,
  frame?: Size,
): Edit<true> | null {
  const now = photo.area;
  if (!now) return null;
  const most = edgeLimits(shortOf(frame));
  const own = ownEdge(now);
  const edge: AreaEdge = { ...(own ?? NOTHING) };
  for (const key of EDGE_VALUES) {
    const value = values[key];
    if (value === undefined || !Number.isFinite(value)) continue;
    if (key === 'move') {
      const move = Math.min(most.move, Math.max(-most.move, value));
      edge.move = now.invert && move ? -move : move;
    } else if (key === 'contrast') {
      edge.contrast = Math.min(100, Math.max(0, value));
    } else edge[key] = Math.min(most[key], Math.max(0, value));
  }
  if (values.strokes) {
    const strokes = [...values.strokes];
    edge.strokes = now.invert ? turned(strokes) : strokes;
  }
  const { feather = now.feather, decontaminate = now.decontaminate } = values;
  // One set now is worked out as the rest is; one from before stays as it was drawn.
  if (feather !== now.feather) {
    if (feather > 0) edge.soft = true;
    else delete edge.soft;
  }
  const area = normalizeArea({
    ...now,
    feather:
      feather === now.feather ? feather : Math.min(most.feather, feather),
    decontaminate,
    modify: [
      ...(own ? (now.modify ?? []).slice(0, -1) : (now.modify ?? [])),
      sampledNow(photo, edge) ?? edge,
    ],
  });
  if (!area || JSON.stringify(area) === JSON.stringify(now)) return null;
  const names = Object.keys(values);
  return {
    ...areaEdit(photo, 'Refine edge', area),
    // A stroke is an undo of its own.
    ...(values.strokes ? {} : { key: `area:edge:${names.sort().join(' ')}` }),
  };
}

/**
 * Sets the selection's soft edge, in % of the picture's shorter side: to 50,
 * or to 1000 px on a picture (`frame`) where that is more.
 */
export function featherArea(
  photo: PhotoDocument,
  feather: number,
  frame?: Size,
): Edit<true> | null {
  const edit = changeEdge(photo, { feather: Math.max(0, feather) }, frame);
  return edit && { ...edit, label: 'Feather selection', key: 'area:feather' };
}

/**
 * Paints a stroke on the selection's edge. Where the model found its hair,
 * finding it again under a brush is the model's to do too, and putting it
 * back leaves what was there before the hair.
 */
export function paintEdge(
  photo: PhotoDocument,
  stroke: EdgeStroke,
): Edit<true> | null {
  const { area } = photo;
  if (!area) return null;
  const hair = hairNow(area);
  const { strokes } = edgeNow(area);
  if (!hair || (stroke.brush !== 'find' && stroke.brush !== 'back')) {
    return changeEdge(photo, { strokes: [...strokes, stroke] });
  }
  const { under, own } = changesOf(area);
  const painted = { ...hair, strokes: [...(hair.strokes ?? []), stroke] };
  const made = normalizeArea({
    ...area,
    modify: [...under.slice(0, -1), painted, ...(own ? [own] : [])],
  });
  if (!made) return null;
  // What was painted there before goes: it was of the edge as it was.
  const over = strokes.length
    ? changeEdge(
        { ...photo, area: made },
        { strokes: [...strokes, { ...stroke, brush: 'back' }] },
      )
    : null;
  return areaEdit(photo, 'Refine edge', over?.area ?? made);
}

/**
 * How far from a selection's edge its hair is looked for by itself, in % of
 * the picture's longer side: what an object model leaves out of a head of
 * hair, and no more, for the farther from it the more there is to take for
 * hair (docs/build/items/A-06.md). A brush says where it reaches farther.
 */
const HAIR_REACH = 3.2;

/**
 * Has the hair along the selection's edge found by the model, in place of
 * the radius it was found again in and the specks cleared for that; what is
 * painted on it and the rest of its values go on from there. Null without a
 * selection, or when it is already.
 */
export function findHair(photo: PhotoDocument, frame: Size): Edit<true> | null {
  const { area } = photo;
  if (!area || hairNow(area)) return null;
  const { under, own } = changesOf(area);
  const { width, height } = frame;
  const reach =
    (HAIR_REACH * Math.max(width, height)) / Math.min(width, height);
  const hair: AreaHair = { kind: 'hair', reach };
  const made = normalizeArea({
    ...area,
    modify: [
      ...under,
      sampledNow(photo, hair) ?? hair,
      ...(own ? [{ ...own, radius: 0, specks: 0 }] : []),
    ],
  });
  return made && areaEdit(photo, 'Find hair', made);
}

/** Leaves the selection's edge as it was before its hair was found; the rest of its values stay. */
export function dropHair(photo: PhotoDocument): Edit<true> | null {
  const { area } = photo;
  if (!area || !hairNow(area)) return null;
  const { under, own } = changesOf(area);
  const made = normalizeArea({
    ...area,
    modify: [...under.slice(0, -1), ...(own ? [own] : [])],
  });
  return made && areaEdit(photo, 'Remove found hair', made);
}

/** The radius and the specks that suit what the selection was made by (Auto), in % of the shorter side. */
export const autoEdgeOf = (area: Area, frame: Size) => autoEdge(area, frame);

const withChanges = (area: Area, changes: AreaModify[]): Area => {
  const { decontaminate: _, modify: __, ...rest } = area;
  return {
    ...rest,
    feather: 0,
    ...(changes.length ? { modify: changes } : {}),
  };
};

/** What the values of its edge go on from: the selection without them, its hair found. */
export const edgeGround = (area: Area): Area =>
  withChanges(area, changesOf(area).under);

/** The selection as it was before anything of its edge was refined. */
export const beforeEdge = (area: Area): Area => {
  const { under } = changesOf(area);
  return withChanges(area, hairNow(area) ? under.slice(0, -1) : under);
};

/** Puts the selection's edge back as it was before it was refined. */
export function clearEdge(photo: PhotoDocument): Edit<true> | null {
  const { area } = photo;
  if (!area || !isEdgeRefined(area)) return null;
  return areaEdit(photo, 'Clear refined edge', beforeEdge(area));
}
