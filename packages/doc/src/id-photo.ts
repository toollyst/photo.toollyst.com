import { CHIN, faceParts, type Rect, type Size } from '@photo/engine';
import { type IdPhotoSpec, idPhotoSpec } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { chained, type Edit, replaceStep } from './edit';
import { insertStep } from './edits';
import { orderFaces } from './face';
import type { Flow, PhotoPorts } from './flows';
import { isStepOn, stepZone } from './read';

/*
 * An ID photo from a portrait in one edit: the passport photo step's crop
 * worked out from the face the model found, so the head has the height the
 * document's rules ask for, centred, with the room above it a third of the
 * room left (the rest under the chin, for the shoulders); the background
 * replaced with the rules' colour by the cutout model where the rules
 * allow an edited one; and the file kept under a size for online forms.
 *
 * The crown: the face's outline starts at the top of the forehead
 * (MediaPipe's landmark 10, about at the hairline), and the top of the head
 * without hair, which the rules measure to, is above it by CROWN_SHARE of
 * the face's height (forehead top to chin). That is an estimate from
 * average head proportions (head ≈ 1.35 face heights), not a measurement.
 */

export const ID_PHOTO_TOOL = 'passport-photo';
/**
 * The background: the cutout model's layer alone, the background one
 * colour. Not the Change Background Color tool, whose own JPEG settings
 * would come after the passport photo's and undo its file size limit.
 */
export const ID_BACKGROUND_TOOL = 'layer:cutout';
/** A background step from before (the ID Photo recipe's), changed into the layer. */
const OLD_BACKGROUND_TOOL = 'change-background-color';

/** How far the crown is above the top of the forehead, in face heights. */
export const CROWN_SHARE = 0.35;
/**
 * The head's share of the photo's height when the rules give no head size
 * (a résumé photo): smaller than a passport's, so the hair and shoulders fit.
 */
export const HEAD_SHARE = 0.6;
/** The room above the crown, as a share of the height the head leaves. */
const ROOM_ABOVE = 1 / 3;

/** A side of the photo the crop ran out at: the head is off its place there. */
export type IdPhotoSide = 'top' | 'bottom' | 'left' | 'right';

/** Where the crop goes, and how the head comes out on the print. */
export type IdPhotoFit = {
  /** The crop, 0–1 of the photo. */
  area: Rect;
  /** Chin to crown on the print, in the spec's unit. */
  head: number;
  /** From the crown to the top edge, in the spec's unit. */
  above: number;
  /** From the face's middle line to the print's middle, in the spec's unit; 0 when centred. */
  offCentre: number;
  /** Sides the photo ran out at: there was not enough of it to place the head. */
  short: IdPhotoSide[];
};

const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * The crop for an ID photo of `spec` from a face's kept points (0–1 of a
 * `photo`-sized picture). Where the photo is too small or the face too near
 * an edge, the crop stays on the photo: smaller (a bigger head) when it
 * can't fit, moved when it can, and `short` says where. Null when the
 * points are not a face.
 */
export function idPhotoFit(
  points: readonly number[],
  spec: IdPhotoSpec,
  photo: Size,
): IdPhotoFit | null {
  const parts = faceParts(points, photo.width, photo.height);
  if (!parts) return null;
  const top = parts.oval[0].y;
  const chin = parts.oval[CHIN].y;
  const face = chin - top;
  if (!(face > 0)) return null;
  const crown = top - CROWN_SHARE * face;
  const head = chin - crown;
  // The middle line: between the eyes.
  const middle = mean(parts.eyes.map((eye) => mean(eye.map((p) => p.x))));

  const share = spec.head
    ? (spec.head[0] + spec.head[1]) / 2 / spec.height
    : HEAD_SHARE;
  const aspect = spec.pixels.width / spec.pixels.height;
  let height = head / share;
  let width = height * aspect;
  const short = new Set<IdPhotoSide>();
  const fits = Math.min(1, photo.width / width, photo.height / height);
  if (fits < 1) {
    // Too little photo for the head at its size: as much as there is.
    if (photo.width / width <= photo.height / height) {
      short.add('left').add('right');
    } else {
      short.add('top').add('bottom');
    }
    width *= fits;
    height *= fits;
  }
  const room = Math.max(0, height - head);
  const wantX = middle - width / 2;
  const wantY = crown - room * ROOM_ABOVE;
  const x = Math.min(Math.max(0, wantX), photo.width - width);
  const y = Math.min(Math.max(0, wantY), photo.height - height);
  const off = 0.5; // pixels: rounding, not running out
  if (x > wantX + off) short.add('left');
  if (x < wantX - off) short.add('right');
  if (y > wantY + off) short.add('top');
  if (y < wantY - off) short.add('bottom');

  const unit = spec.height / height;
  return {
    area: {
      x: x / photo.width,
      y: y / photo.height,
      width: width / photo.width,
      height: height / photo.height,
    },
    head: head * unit,
    above: (crown - y) * unit,
    offCentre: (middle - (x + width / 2)) * unit,
    short: [...short],
  };
}

/** What making an ID photo gives back. */
export type IdPhotoMade = {
  /** The passport photo step. */
  stepId: string;
  /** The background step, when the background is replaced. */
  backgroundId: string | null;
  fit: IdPhotoFit;
};

export type IdPhotoRequest = {
  /** The face's kept points, 0–1 of the photo as opened. */
  points: readonly number[];
  spec: IdPhotoSpec;
  /** The photo as opened, in pixels. */
  photo: Size;
  /** The file's limit in KB; 0 for none. */
  maxKB: number;
  /** Replace the background with the spec's colour (white when it names none). */
  background: boolean;
};

const isIdStep = (step: Step) => step.toolId === ID_PHOTO_TOOL;

/** Canvas steps on besides the ID photo's own: the faces would not line up with its crop. */
export const otherCanvasSteps = (photo: PhotoDocument) =>
  photo.steps.some(
    (step) =>
      stepZone(step) === 'canvas' && !isIdStep(step) && isStepOn(photo, step),
  );

/** Right after the canvas steps: where a canvas step goes last, or a layer first. */
const canvasEnd = (photo: PhotoDocument) => {
  const index = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  return index < 0 ? photo.steps.length : index;
};

/** A step's values changed, and the step on. */
const withValues = (
  photo: PhotoDocument,
  step: Step,
  values: Step['values'],
  label: string,
): Edit<string> => ({
  label,
  steps: photo.steps.map((each) =>
    each.id === step.id
      ? { ...each, enabled: true, values: { ...each.values, ...values } }
      : each,
  ),
  selection: { kind: 'step', stepId: step.id },
  result: step.id,
});

/** An old background step as the cutout layer, in its place and on. */
function swapped(
  photo: PhotoDocument,
  step: Step,
  values: Step['values'],
): Edit<string> {
  const layer = {
    ...replaceStep(step, ID_BACKGROUND_TOOL, values),
    enabled: true,
  };
  return {
    label: 'ID photo background',
    steps: photo.steps.map((each) => (each.id === step.id ? layer : each)),
    selection: { kind: 'step', stepId: layer.id },
    result: layer.id,
  };
}

/**
 * Makes the photo an ID photo of `spec` around a face: the passport photo
 * step (the one it has, or a new one) cropped from the face, at the spec's
 * pixels, under `maxKB`; and, with `background`, the background step (the
 * one it has, or a new one under every layer) set to the spec's colour.
 * One undo. Null when the points are not a face.
 */
export function makeIdPhoto(
  photo: PhotoDocument,
  { points, spec, photo: size, maxKB, background }: IdPhotoRequest,
  others: string[],
): Edit<IdPhotoMade> | null {
  const fit = idPhotoFit(points, spec, size);
  if (!fit) return null;
  const values = { document: spec.id, area: fit.area, maxKB };
  const color = spec.background ?? '#ffffff';
  let stepId = '';
  let backgroundId: string | null = null;
  const edit = chained(photo, [
    (now) => {
      const step = now.steps.find(isIdStep);
      const made = step
        ? withValues(now, step, values, 'ID photo')
        : insertStep(now, {
            toolId: ID_PHOTO_TOOL,
            index: canvasEnd(now),
            values,
            others,
          });
      stepId = made?.result ?? '';
      return made;
    },
    (now) => {
      if (!background) return null;
      const values = { background: 'color', color };
      const step = now.steps.find(
        (each) =>
          each.toolId === ID_BACKGROUND_TOOL ||
          each.toolId === OLD_BACKGROUND_TOOL,
      );
      const made =
        step?.toolId === ID_BACKGROUND_TOOL
          ? withValues(now, step, values, 'ID photo background')
          : step
            ? swapped(now, step, values)
            : insertStep(
                { ...now, selection: { kind: 'output' } },
                {
                  toolId: ID_BACKGROUND_TOOL,
                  index: canvasEnd(now),
                  values,
                  others,
                },
              );
      backgroundId = made?.result ?? null;
      return made;
    },
  ]);
  if (!edit || !stepId) return null;
  return {
    ...edit,
    label: 'Make ID photo',
    selection: { kind: 'step', stepId },
    result: { stepId, backgroundId, fit },
  };
}

/** What an ID photo flow asks of the window: the faces on the photo as opened. */
export type IdPhotoPorts = Pick<PhotoPorts, 'faces'>;

/**
 * Finds the faces on the photo as opened (the window's model) and makes an
 * ID photo of `spec` around face number `face` (1 is the leftmost).
 * `background` null follows the rules: replaced unless they reject an
 * edited background. `maxKB` null takes the rules' limit, if any.
 */
export async function idPhotoFlow(
  {
    face,
    spec: specId,
    maxKB,
    background,
  }: {
    face: number;
    spec: string;
    maxKB: number | null;
    background: boolean | null;
  },
  photo: { document: PhotoDocument; size: Size },
  ports: IdPhotoPorts,
): Promise<Flow<IdPhotoMade>> {
  if (otherCanvasSteps(photo.document)) return { problem: 'reframed' };
  const faces = orderFaces(await ports.faces('photo'));
  const found = faces[face - 1];
  if (!found) return { problem: 'no-face', count: faces.length };
  const spec = idPhotoSpec(specId);
  const request: IdPhotoRequest = {
    points: found.points,
    spec,
    photo: photo.size,
    maxKB: maxKB ?? spec.maxKB ?? 0,
    background: background ?? !spec.noEdits,
  };
  return {
    make: (now, others) => makeIdPhoto(now, request, others),
    assets: [],
  };
}
