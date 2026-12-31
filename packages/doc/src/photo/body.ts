import {
  type BodyShape,
  bodyBox,
  type FormValues,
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
 * Reshaping a body as an edit, as a face is: the body's points come from a
 * model the window runs (the `bodies` port); the edit keeps them in a body
 * layer under every other layer (so text and shapes on top are not bent)
 * and sets its settings. A body that already has a layer is changed there.
 */

/** The body layer added by hand or by reshaping. */
export const BODY_TOOL = 'layer:body';

/** The settings of a body layer, each −100–100. */
export const BODY_SETTINGS: readonly (keyof BodyShape)[] = [
  'shoulders',
  'arms',
  'waist',
  'hips',
  'thighs',
  'legs',
];

/** A setting's default and range, from the body layer's spec. */
function rangeOf(key: keyof BodyShape) {
  const spec = getLayerSpec('body')?.props[key];
  return spec?.type === 'number'
    ? { start: spec.default, min: spec.min ?? -100, max: spec.max ?? 100 }
    : { start: 0, min: -100, max: 100 };
}

/** A body layer's settings when it is new: nothing changed. */
export const BODY_DEFAULTS = Object.fromEntries(
  BODY_SETTINGS.map((key) => [key, rangeOf(key).start]),
) as BodyShape;

export const isBodyStep = (step: Pick<Step, 'toolId'> | undefined) =>
  !!step && layerKindOf(step.toolId) === 'body';

/** A body found on the picture: its points (0–1 of the frame) and its box. */
export type FoundBody = {
  points: number[];
  box: { x: number; y: number; width: number; height: number };
};

/** Bodies as the model gave them, numbered left to right (then top to bottom). */
export function orderBodies(found: readonly number[][]): FoundBody[] {
  return found
    .map((points) => ({ points, box: bodyBox(points) }))
    .filter(({ box }) => box.width > 0 || box.height > 0)
    .sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
}

/** A body layer's settings as they are now. */
export function bodyShapeOf(step: Step): BodyShape {
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : {};
  return Object.fromEntries(
    BODY_SETTINGS.map((key) => {
      const value = Number(values[key]);
      return [key, Number.isFinite(value) ? value : BODY_DEFAULTS[key]];
    }),
  ) as BodyShape;
}

/** The settings that differ from a new body layer's. */
export const changedBody = (shape: BodyShape) =>
  Object.fromEntries(
    BODY_SETTINGS.filter((key) => shape[key] !== BODY_DEFAULTS[key]).map(
      (key) => [key, shape[key]],
    ),
  ) as Partial<BodyShape>;

const middle = (box: FoundBody['box']) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** The body layer kept for this body: the one whose body's middle is in its box. */
export function bodyStepFor(
  photo: PhotoDocument,
  body: FoundBody,
): Step | undefined {
  return photo.steps.find((step) => {
    if (!isBodyStep(step)) return false;
    const points = step.values.points;
    if (!Array.isArray(points) || !points.length) return false;
    const { x, y } = middle(bodyBox(points as number[]));
    const { box } = body;
    return (
      x >= box.x &&
      x <= box.x + box.width &&
      y >= box.y &&
      y <= box.y + box.height
    );
  });
}

const clampSetting = (key: keyof BodyShape, n: number) => {
  const { min, max } = rangeOf(key);
  return Math.round(Math.min(max, Math.max(min, n)));
};

/**
 * Sets a body's settings: `set` to these values, `by` this much more than
 * they are (−100–100). In its body layer if it has one (its points
 * renewed), or in a new one under every other layer. The result is the
 * body layer's id; null when nothing would change.
 */
export function reshapeBody(
  photo: PhotoDocument,
  {
    body,
    set = {},
    by = {},
  }: {
    body: FoundBody;
    set?: Partial<BodyShape>;
    by?: Partial<BodyShape>;
  },
  others: string[],
): Edit<string> | null {
  const step = bodyStepFor(photo, body);
  const now = step ? bodyShapeOf(step) : BODY_DEFAULTS;
  const next: Partial<BodyShape> = {};
  for (const key of BODY_SETTINGS) {
    const value = clampSetting(key, (set[key] ?? now[key]) + (by[key] ?? 0));
    if (value !== now[key]) next[key] = value;
  }
  if (!Object.keys(next).length) return null;
  if (step) {
    const values: FormValues = { ...step.values, ...next, points: body.points };
    return {
      label: 'Reshape body',
      steps: photo.steps.map((each) =>
        each.id === step.id ? { ...each, values } : each,
      ),
      selection: { kind: 'step', stepId: step.id },
      result: step.id,
    };
  }
  const index = photo.steps.findIndex((each) => stepZone(each) !== 'canvas');
  const edit = insertStep(photo, {
    toolId: BODY_TOOL,
    index: index < 0 ? photo.steps.length : index,
    values: { points: body.points, ...next },
    others,
  });
  return edit && { ...edit, label: 'Reshape body' };
}

/** What a body flow asks of the window: the bodies on the picture the layers draw on. */
export type BodyPorts = Pick<PhotoPorts, 'bodies'>;

/**
 * Finds the bodies (the window's model) and reshapes body number `body`
 * (1 is the leftmost). The result is the body layer's id; nothing when the
 * picture the bodies were found on changed meanwhile.
 */
export async function bodyFlow(
  photo: PhotoDocument,
  change: {
    body: number;
    set?: Partial<BodyShape>;
    by?: Partial<BodyShape>;
  },
  ports: BodyPorts,
): Promise<Flow<string>> {
  const bodies = orderBodies(await ports.bodies());
  const body = bodies[change.body - 1];
  if (!body) return { problem: 'no-body', count: bodies.length };
  // Found on the picture the layers draw on: its frame is what it read.
  return guarded(photo, {}, (now, others) =>
    reshapeBody(now, { body, set: change.set, by: change.by }, others),
  );
}
