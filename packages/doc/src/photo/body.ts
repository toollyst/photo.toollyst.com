import {
  type Area,
  type BodyShape,
  bodyBox,
  type FormValues,
  getLayerSpec,
  JOINTS,
  layerKindOf,
  type Rect,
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

/** Every setting of a body layer: its shape, and whether what is behind the person stays. */
export type BodySettings = BodyShape & { background: boolean };

/** A setting's default and range, from the body layer's spec. */
function rangeOf(key: keyof BodyShape) {
  const spec = getLayerSpec('body')?.props[key];
  return spec?.type === 'number'
    ? { start: spec.default, min: spec.min ?? -100, max: spec.max ?? 100 }
    : { start: 0, min: -100, max: 100 };
}

/** A body layer's settings when it is new: nothing changed. */
export const BODY_DEFAULTS = {
  ...Object.fromEntries(BODY_SETTINGS.map((key) => [key, rangeOf(key).start])),
  background: true,
} as BodySettings;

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
export function bodyShapeOf(step: Step): BodySettings {
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : {};
  return {
    ...Object.fromEntries(
      BODY_SETTINGS.map((key) => {
        const value = Number(values[key]);
        return [key, Number.isFinite(value) ? value : BODY_DEFAULTS[key]];
      }),
    ),
    background: values.background !== false,
  } as BodySettings;
}

/** The settings that differ from a new body layer's. */
export const changedBody = (settings: BodySettings) =>
  Object.fromEntries(
    Object.entries(settings).filter(
      ([key, value]) => value !== BODY_DEFAULTS[key as keyof BodySettings],
    ),
  ) as Partial<BodySettings>;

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

/** What a body's settings become: `set` to these values, `by` this much more. */
export function bodySettingsAfter(
  now: BodySettings,
  set: Partial<BodySettings>,
  by: Partial<BodyShape> = {},
): BodySettings {
  const next = { ...now, background: set.background ?? now.background };
  for (const key of BODY_SETTINGS) {
    next[key] = clampSetting(key, (set[key] ?? now[key]) + (by[key] ?? 0));
  }
  return next;
}

/**
 * Sets a body's settings: `set` to these values, `by` this much more than
 * they are (−100–100). In its body layer if it has one (its points
 * renewed), or in a new one under every other layer. `person`: who the body
 * is of, found meanwhile, kept with it. The result is the body layer's id;
 * null when nothing would change.
 */
export function reshapeBody(
  photo: PhotoDocument,
  {
    body,
    person,
    set = {},
    by = {},
  }: {
    body: FoundBody;
    person?: Area | null;
    set?: Partial<BodySettings>;
    by?: Partial<BodyShape>;
  },
  others: string[],
): Edit<string> | null {
  const step = bodyStepFor(photo, body);
  const now = step ? bodyShapeOf(step) : BODY_DEFAULTS;
  const next = Object.fromEntries(
    Object.entries(bodySettingsAfter(now, set, by)).filter(
      ([key, value]) => value !== now[key as keyof BodySettings],
    ),
  ) as Partial<BodySettings>;
  if (!Object.keys(next).length) return null;
  const who = person ? { person } : {};
  if (step) {
    const values: FormValues = {
      ...step.values,
      ...next,
      ...who,
      points: body.points,
    };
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
    values: { points: body.points, ...who, ...next },
    others,
  });
  return edit && { ...edit, label: 'Reshape body' };
}

/** What of a body moves the person alone: longer legs stretch what is beside them too. */
const OWN = BODY_SETTINGS.filter((key) => key !== 'legs');

/**
 * Whether a body reshaped so moves someone it isn't known who is, when what
 * is behind them is to stay: they are to be found first.
 */
export function bodyNeedsPerson(
  photo: PhotoDocument,
  body: FoundBody,
  {
    set = {},
    by = {},
  }: {
    set?: Partial<BodySettings>;
    by?: Partial<BodyShape>;
  },
): boolean {
  const step = bodyStepFor(photo, body);
  const after = bodySettingsAfter(
    step ? bodyShapeOf(step) : BODY_DEFAULTS,
    set,
    by,
  );
  return (
    after.background && OWN.some((key) => after[key]) && !step?.values.person
  );
}

/** Where a body's head is, for who it is of: round the nose, as wide as half the shoulders. */
export function headOf({ points, box }: FoundBody): Rect {
  const at = (i: number) => ({ x: points[2 * i], y: points[2 * i + 1] });
  const [nose, left, right] = [
    at(JOINTS.nose),
    at(JOINTS.leftShoulder),
    at(JOINTS.rightShoulder),
  ];
  const side = Math.max(0.05 * box.height, Math.abs(left.x - right.x) / 2);
  return {
    x: nose.x - side / 2,
    y: nose.y - side / 2,
    width: side,
    height: side,
  };
}

/** What a body flow asks of the window: the bodies on the picture the layers draw on, and who they are of. */
export type BodyPorts = Pick<PhotoPorts, 'bodies'> & PersonPorts;

/**
 * Finds the bodies (the window's model) and reshapes body number `body`
 * (1 is the leftmost); who it is of is found with it, so what is behind
 * them stays. The result is the body layer's id; nothing when the picture
 * the bodies were found on changed meanwhile.
 */
export async function bodyFlow(
  photo: PhotoDocument,
  change: {
    body: number;
    set?: Partial<BodySettings>;
    by?: Partial<BodyShape>;
  },
  ports: BodyPorts,
): Promise<Flow<string>> {
  const bodies = orderBodies(await ports.bodies());
  const body = bodies[change.body - 1];
  if (!body) return { problem: 'no-body', count: bodies.length };
  // Without the people's model the body is reshaped all the same.
  const who = bodyNeedsPerson(photo, body, change)
    ? await findPerson(
        photo,
        { head: headOf(body), box: body.box },
        ports,
      ).catch(() => null)
    : null;
  const { set, by } = change;
  // Found on the picture the layers draw on: its frame is what it read.
  return guarded(
    photo,
    {},
    (now, others) =>
      reshapeBody(now, { body, person: who?.area, set, by }, others),
    [who?.asset],
  );
}
