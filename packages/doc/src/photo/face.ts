import {
  type FaceShape,
  type FormValues,
  faceBox,
  getLayerSpec,
  layerKindOf,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { insertStep } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { stepZone } from '../read';

/*
 * Reshaping a face and smoothing its skin as an edit. The face's points come
 * from a model the window runs (the `faces` port); the edit keeps them in a
 * face layer under every other layer (so text and shapes on top are not
 * bent) and sets its settings. A face that already has a layer is changed
 * there.
 */

/** The face layer added by hand or by reshaping. */
export const FACE_TOOL = 'layer:face';

/** The settings of a face layer, each −100–100. */
export const FACE_SETTINGS: readonly (keyof FaceShape)[] = [
  'width',
  'jawline',
  'chin',
  'forehead',
  'head',
  'eyeSize',
  'eyeDistance',
  'smile',
  'mouthWidth',
];

/** The skin settings of a face layer: how much it is smoothed (0–100) and how much texture stays (0–100). */
export type FaceSkin = { skin: number; texture: number };

export const SKIN_SETTINGS: readonly (keyof FaceSkin)[] = ['skin', 'texture'];

/** Every setting of a face layer: its shape and its skin. */
export type FaceSettings = FaceShape & FaceSkin;

const ALL_SETTINGS: readonly (keyof FaceSettings)[] = [
  ...FACE_SETTINGS,
  ...SKIN_SETTINGS,
];

/** A setting's default and range, from the face layer's spec. */
function rangeOf(key: keyof FaceSettings) {
  const spec = getLayerSpec('face')?.props[key];
  return spec?.type === 'number'
    ? { start: spec.default, min: spec.min ?? -100, max: spec.max ?? 100 }
    : { start: 0, min: -100, max: 100 };
}

/** A face layer's settings when it is new: nothing changed. */
export const FACE_DEFAULTS = Object.fromEntries(
  ALL_SETTINGS.map((key) => [key, rangeOf(key).start]),
) as FaceSettings;

export const isFaceStep = (step: Pick<Step, 'toolId'> | undefined) =>
  !!step && layerKindOf(step.toolId) === 'face';

/** A face found on the picture: its kept points (0–1 of the frame) and its box. */
export type FoundFace = {
  points: number[];
  box: { x: number; y: number; width: number; height: number };
};

/** Faces as the model gave them, numbered left to right (then top to bottom). */
export function orderFaces(found: readonly number[][]): FoundFace[] {
  return found
    .map((points) => ({ points, box: faceBox(points) }))
    .sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
}

/** A face layer's settings as they are now: its shape and its skin. */
export function faceShapeOf(step: Step): FaceSettings {
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : {};
  return Object.fromEntries(
    ALL_SETTINGS.map((key) => {
      const value = Number(values[key]);
      return [key, Number.isFinite(value) ? value : FACE_DEFAULTS[key]];
    }),
  ) as FaceSettings;
}

/** The settings that differ from a new face layer's. */
export const changedSettings = (settings: FaceSettings) =>
  Object.fromEntries(
    ALL_SETTINGS.filter((key) => settings[key] !== FACE_DEFAULTS[key]).map(
      (key) => [key, settings[key]],
    ),
  ) as Partial<FaceSettings>;

const middle = (box: FoundFace['box']) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** The face layer kept for this face: the one whose face's middle is in its box. */
export function faceStepFor(
  photo: PhotoDocument,
  face: FoundFace,
): Step | undefined {
  return photo.steps.find((step) => {
    if (!isFaceStep(step)) return false;
    const points = step.values.points;
    if (!Array.isArray(points) || !points.length) return false;
    const { x, y } = middle(faceBox(points as number[]));
    const { box } = face;
    return (
      x >= box.x &&
      x <= box.x + box.width &&
      y >= box.y &&
      y <= box.y + box.height
    );
  });
}

const clampSetting = (key: keyof FaceSettings, n: number) => {
  const { min, max } = rangeOf(key);
  return Math.round(Math.min(max, Math.max(min, n)));
};

/**
 * Sets a face's settings: `set` to these values, `by` this much more than
 * they are (shape −100–100, skin 0–100). In its face layer if it has one
 * (its points renewed), or in a new one under every other layer. The result
 * is the face layer's id; null when nothing would change.
 */
export function reshapeFace(
  photo: PhotoDocument,
  {
    face,
    set = {},
    by = {},
  }: {
    face: FoundFace;
    set?: Partial<FaceSettings>;
    by?: Partial<FaceSettings>;
  },
  others: string[],
): Edit<string> | null {
  const step = faceStepFor(photo, face);
  const now = step ? faceShapeOf(step) : FACE_DEFAULTS;
  const next: Partial<FaceSettings> = {};
  for (const key of ALL_SETTINGS) {
    const value = clampSetting(key, (set[key] ?? now[key]) + (by[key] ?? 0));
    if (value !== now[key]) next[key] = value;
  }
  if (!Object.keys(next).length) return null;
  if (step) {
    const values: FormValues = { ...step.values, ...next, points: face.points };
    return {
      label: 'Reshape face',
      steps: photo.steps.map((each) =>
        each.id === step.id ? { ...each, values } : each,
      ),
      selection: { kind: 'step', stepId: step.id },
      result: step.id,
    };
  }
  const index = photo.steps.findIndex((each) => stepZone(each) !== 'canvas');
  const edit = insertStep(photo, {
    toolId: FACE_TOOL,
    index: index < 0 ? photo.steps.length : index,
    values: { points: face.points, ...next },
    others,
  });
  return edit && { ...edit, label: 'Reshape face' };
}

/** What a face flow asks of the window: the faces on the picture the layers draw on. */
export type FacePorts = Pick<PhotoPorts, 'faces'>;

/**
 * Finds the faces (the window's model) and reshapes face number `face`
 * (1 is the leftmost) or smooths its skin. The result is the face layer's
 * id; nothing when the picture the faces were found on changed meanwhile.
 */
export async function faceFlow(
  photo: PhotoDocument,
  change: {
    face: number;
    set?: Partial<FaceSettings>;
    by?: Partial<FaceSettings>;
  },
  ports: FacePorts,
): Promise<Flow<string>> {
  const faces = orderFaces(await ports.faces());
  const face = faces[change.face - 1];
  if (!face) return { problem: 'no-face', count: faces.length };
  // Found on the picture the layers draw on: its frame is what it read.
  return guarded(photo, {}, (now, others) =>
    reshapeFace(now, { face, set: change.set, by: change.by }, others),
  );
}
