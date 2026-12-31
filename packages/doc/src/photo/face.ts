import {
  type Area,
  CHIN,
  type FaceShape,
  type FormValues,
  faceBox,
  faceParts,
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
import { findPerson, type PersonPorts } from './person';

/*
 * Reshaping a face and smoothing its skin as an edit. The face's points come
 * from a model the window runs (the `faces` port); the edit keeps them in a
 * face layer under every other layer (so text and shapes on top are not
 * bent) and sets its settings. A face that already has a layer is changed
 * there.
 */

/** The face layer added by hand or by reshaping. */
export const FACE_TOOL = 'layer:face';

/** A face layer's settings that are amounts. */
export type FaceAmount = Exclude<keyof FaceShape, 'eyesApart'>;

/** An eye's settings: both eyes', or while each is set by itself the left one's. */
export const EYE_SETTINGS = [
  'eyeSize',
  'eyeHeight',
  'eyeWidth',
  'eyeTilt',
] as const satisfies readonly FaceAmount[];

/** The right eye's own, in the same order. */
export const RIGHT_EYE_SETTINGS = [
  'rightEyeSize',
  'rightEyeHeight',
  'rightEyeWidth',
  'rightEyeTilt',
] as const satisfies readonly FaceAmount[];

/** The settings of a face layer, each −100–100. */
export const FACE_SETTINGS: readonly FaceAmount[] = [
  'width',
  'jawline',
  'chin',
  'forehead',
  'head',
  ...EYE_SETTINGS,
  ...RIGHT_EYE_SETTINGS,
  'eyeDistance',
  'noseHeight',
  'noseWidth',
  'smile',
  'upperLip',
  'lowerLip',
  'mouthWidth',
  'mouthHeight',
];

/** The skin settings of a face layer: how much it is smoothed (0–100) and how much texture stays (0–100). */
export type FaceSkin = { skin: number; texture: number };

export const SKIN_SETTINGS: readonly (keyof FaceSkin)[] = ['skin', 'texture'];

/** Every setting of a face layer: its shape, its skin, and whether what is behind the person stays. */
export type FaceSettings = FaceShape & FaceSkin & { background: boolean };

type Amounts = Omit<FaceSettings, 'eyesApart' | 'background'>;

const AMOUNTS: readonly (keyof Amounts)[] = [
  ...FACE_SETTINGS,
  ...SKIN_SETTINGS,
];

/** A setting's default and range, from the face layer's spec. */
function rangeOf(key: keyof Amounts) {
  const spec = getLayerSpec('face')?.props[key];
  return spec?.type === 'number'
    ? { start: spec.default, min: spec.min ?? -100, max: spec.max ?? 100 }
    : { start: 0, min: -100, max: 100 };
}

/** A face layer's settings when it is new: nothing changed. */
export const FACE_DEFAULTS = {
  ...Object.fromEntries(AMOUNTS.map((key) => [key, rangeOf(key).start])),
  eyesApart: false,
  background: true,
} as FaceSettings;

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
  return {
    ...Object.fromEntries(
      AMOUNTS.map((key) => {
        const value = Number(values[key]);
        return [key, Number.isFinite(value) ? value : FACE_DEFAULTS[key]];
      }),
    ),
    eyesApart: values.eyesApart === true,
    background: values.background !== false,
  } as FaceSettings;
}

const isRightEye = (key: string) =>
  (RIGHT_EYE_SETTINGS as readonly string[]).includes(key);

/** The settings that differ from a new face layer's: the right eye's own only while it has its own. */
export const changedSettings = (settings: FaceSettings) =>
  Object.fromEntries(
    Object.entries(settings).filter(
      ([key, value]) =>
        value !== FACE_DEFAULTS[key as keyof FaceSettings] &&
        (settings.eyesApart || !isRightEye(key)),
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

/** Which way round a face's two eyes are: the first on the picture's left, or its right once the photo was mirrored. */
function isMirrored(points: readonly number[]): boolean {
  const parts = faceParts(points, 1, 1);
  if (!parts) return false;
  const { oval, eyes } = parts;
  const down = { x: oval[CHIN].x - oval[0].x, y: oval[CHIN].y - oval[0].y };
  const [first, second] = eyes.map(([outside]) => outside);
  return (second.x - first.x) * down.y - (second.y - first.y) * down.x < 0;
}

/**
 * The settings a found face has now: its layer's, or those of a new one.
 * Found again on a photo mirrored since, what one eye had is the other's.
 */
export function faceSettingsOf(
  photo: PhotoDocument,
  face: FoundFace,
): FaceSettings {
  const step = faceStepFor(photo, face);
  if (!step) return FACE_DEFAULTS;
  const now = faceShapeOf(step);
  const was = step.values.points as number[];
  if (!now.eyesApart || isMirrored(was) === isMirrored(face.points)) return now;
  const other = { ...now };
  for (const [i, key] of EYE_SETTINGS.entries()) {
    const right = RIGHT_EYE_SETTINGS[i];
    [other[key], other[right]] = [now[right], now[key]];
  }
  return other;
}

const clampSetting = (key: keyof Amounts, n: number) => {
  const { min, max } = rangeOf(key);
  return Math.round(Math.min(max, Math.max(min, n)));
};

/**
 * What a face's settings become: `set` to these values, `by` this much
 * more. An eye given its own begins as the two were, and both together
 * again go by the left one.
 */
export function faceSettingsAfter(
  now: FaceSettings,
  set: Partial<FaceSettings>,
  by: Partial<Amounts> = {},
): FaceSettings {
  const own = Object.keys({ ...set, ...by }).some(isRightEye);
  const eyesApart = set.eyesApart ?? (now.eyesApart || own);
  const from = { ...now };
  if (eyesApart !== now.eyesApart) {
    for (const [i, key] of RIGHT_EYE_SETTINGS.entries()) {
      from[key] = eyesApart ? now[EYE_SETTINGS[i]] : FACE_DEFAULTS[key];
    }
  }
  const background = set.background ?? now.background;
  const next = { ...from, eyesApart, background };
  for (const key of AMOUNTS) {
    if (!eyesApart && isRightEye(key)) continue;
    next[key] = clampSetting(key, (set[key] ?? from[key]) + (by[key] ?? 0));
  }
  return next;
}

/**
 * Sets a face's settings: `set` to these values, `by` this much more than
 * they are (shape −100–100, skin 0–100). In its face layer if it has one
 * (its points renewed), or in a new one under every other layer. `person`:
 * who the face is of, found meanwhile, kept with it. The result is the face
 * layer's id; null when nothing would change.
 */
export function reshapeFace(
  photo: PhotoDocument,
  {
    face,
    person,
    set = {},
    by = {},
  }: {
    face: FoundFace;
    person?: Area | null;
    set?: Partial<FaceSettings>;
    by?: Partial<Amounts>;
  },
  others: string[],
): Edit<string> | null {
  const step = faceStepFor(photo, face);
  const was = step ? faceShapeOf(step) : FACE_DEFAULTS;
  const after = faceSettingsAfter(faceSettingsOf(photo, face), set, by);
  const next = Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => value !== was[key as keyof FaceSettings],
    ),
  ) as Partial<FaceSettings>;
  if (!Object.keys(next).length) return null;
  const who = person ? { person } : {};
  if (step) {
    const values: FormValues = {
      ...step.values,
      ...next,
      ...who,
      points: face.points,
    };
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
    values: { points: face.points, ...who, ...next },
    others,
  });
  return edit && { ...edit, label: 'Reshape face' };
}

/** Whether a face layer moves anyone: with its skin alone, no one does. */
export const facesMove = (settings: FaceSettings) =>
  FACE_SETTINGS.some(
    (key) => settings[key] !== 0 && (settings.eyesApart || !isRightEye(key)),
  );

/**
 * Whether a face reshaped so moves someone it isn't known who is, when what
 * is behind them is to stay: they are to be found first.
 */
export function needsPerson(
  photo: PhotoDocument,
  face: FoundFace,
  { set = {}, by = {} }: { set?: Partial<FaceSettings>; by?: Partial<Amounts> },
): boolean {
  const step = faceStepFor(photo, face);
  const after = faceSettingsAfter(faceSettingsOf(photo, face), set, by);
  return after.background && facesMove(after) && !step?.values.person;
}

/** What a face flow asks of the window: the faces on the picture the layers draw on, and who they are of. */
export type FacePorts = Pick<PhotoPorts, 'faces'> & PersonPorts;

/**
 * Finds the faces (the window's model) and reshapes face number `face`
 * (1 is the leftmost) or smooths its skin; who it is of is found with it,
 * so what is behind them stays. The result is the face layer's id; nothing
 * when the picture the faces were found on changed meanwhile.
 */
export async function faceFlow(
  photo: PhotoDocument,
  change: {
    face: number;
    set?: Partial<FaceSettings>;
    by?: Partial<Amounts>;
  },
  ports: FacePorts,
): Promise<Flow<string>> {
  const faces = orderFaces(await ports.faces());
  const face = faces[change.face - 1];
  if (!face) return { problem: 'no-face', count: faces.length };
  // Without the people's model the face is reshaped all the same.
  const who = needsPerson(photo, face, change)
    ? await findPerson(photo, { head: face.box, box: face.box }, ports).catch(
        () => null,
      )
    : null;
  const { set, by } = change;
  // Found on the picture the layers draw on: its frame is what it read.
  return guarded(
    photo,
    {},
    (now, others) =>
      reshapeFace(now, { face, person: who?.area, set, by }, others),
    [who?.asset],
  );
}
