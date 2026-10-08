import {
  type FaceShape,
  type FormValues,
  faceBox,
  layerKindOf,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { insertStep } from './edits';
import type { Flow, PhotoPorts } from './flows';
import { stepZone } from './read';

/*
 * Reshaping a face as an edit. The face's points come from a model the
 * window runs (the `faces` port); the edit keeps them in a face layer under
 * every other layer (so text and shapes on top are not bent) and sets its
 * settings. A face that already has a layer is changed there.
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

/** A face layer's settings as they are now. */
export function faceShapeOf(step: Step): FaceShape {
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : {};
  return Object.fromEntries(
    FACE_SETTINGS.map((key) => [key, Number(values[key]) || 0]),
  ) as FaceShape;
}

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

const clampSetting = (n: number) =>
  Math.round(Math.min(100, Math.max(-100, n)));

/**
 * Sets a face's settings: `set` to these values, `by` this much more than
 * they are (−100–100 each). In its face layer if it has one (its points
 * renewed), or in a new one under every other layer. The result is the face
 * layer's id; null when nothing would change.
 */
export function reshapeFace(
  photo: PhotoDocument,
  {
    face,
    set = {},
    by = {},
  }: { face: FoundFace; set?: Partial<FaceShape>; by?: Partial<FaceShape> },
  others: string[],
): Edit<string> | null {
  const step = faceStepFor(photo, face);
  const now = step
    ? faceShapeOf(step)
    : (Object.fromEntries(FACE_SETTINGS.map((key) => [key, 0])) as FaceShape);
  const next: Partial<FaceShape> = {};
  for (const key of FACE_SETTINGS) {
    const value = clampSetting((set[key] ?? now[key]) + (by[key] ?? 0));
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
 * (1 is the leftmost). The result is the face layer's id.
 */
export async function faceFlow(
  photo: PhotoDocument,
  change: { face: number; set?: Partial<FaceShape>; by?: Partial<FaceShape> },
  ports: FacePorts,
): Promise<Flow<string>> {
  const faces = orderFaces(await ports.faces());
  const face = faces[change.face - 1];
  if (!face) return { problem: 'no-face', count: faces.length };
  return {
    make: (now, others) =>
      reshapeFace(now, { face, set: change.set, by: change.by }, others),
    assets: [],
  };
}
