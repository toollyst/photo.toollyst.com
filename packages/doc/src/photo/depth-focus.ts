import {
  type AnswerJob,
  type AreaAnswer,
  type DepthFocus,
  type DepthMap,
  depthNear,
  focusAt,
  focusIn,
  getLayerSpec,
  type Rect,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { chained, type Edit, settle } from '../edit';
import { editStepProps } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { jobOf } from '../jobs';
import { BOARD_TOOL, boardPath, groupSteps } from '../read';

/*
 * What a blur by depth has in focus, found in the photo: where a person or
 * an agent points, what is in a box they draw, or, with nothing said, the
 * nearest thing toward the middle. The window says how far things are
 * (`ports.answer`, asked as the layer's own drawing asks), and the edit
 * keeps numbers, so nothing is looked for again. One way for the hand and
 * for an agent.
 */

export const BLUR_TOOL = 'layer:blur';

const METHOD = 'layer.method';

/** The three values, by what each is of what is in focus. */
const PROPS = {
  focus: 'focalDepth',
  range: 'depthRange',
  fade: 'depthFade',
} as const satisfies Record<keyof DepthFocus, string>;

export const isDepthBlur = (step: Pick<Step, 'toolId' | 'values'>) =>
  step.toolId === BLUR_TOOL && step.values.method === 'depth';

const startOf = (prop: string) =>
  Number(getLayerSpec('blur')?.props[prop].default);

/** What a blur has in focus, as its values say. */
export const depthFocusOf = ({ values }: Pick<Step, 'values'>): DepthFocus => {
  const read = (prop: string) => Number(values[prop] ?? startOf(prop));
  return {
    focus: read(PROPS.focus),
    range: read(PROPS.range),
    fade: read(PROPS.fade),
  };
};

/** Whether what a blur by depth has in focus was never set: it is as the layer starts. */
export const isUnfocused = (step: Pick<Step, 'toolId' | 'values'>) =>
  isDepthBlur(step) && isUnset(step);

const isUnset = (step: Pick<Step, 'values'>) =>
  Object.values(PROPS).every(
    (prop) => Number(step.values[prop] ?? startOf(prop)) === startOf(prop),
  );

/** A blur by depth as another has it in focus; `of` null: not said yet, as the layer starts. */
export function withFocusOf(step: Step, of: Pick<Step, 'values'> | null): Step {
  const values = { ...step.values };
  for (const prop of Object.values(PROPS)) {
    if (of && prop in of.values) values[prop] = of.values[prop];
    else delete values[prop];
  }
  return { ...step, values };
}

/** What is in focus as the layer's values. */
export const depthFocusProps = (
  focus: Partial<DepthFocus>,
): [path: string, value: number][] =>
  (Object.keys(focus) as (keyof DepthFocus)[]).map((key) => [
    `layer.${PROPS[key]}`,
    focus[key] as number,
  ]);

/** The steps under a layer that make the picture it is drawn on, and the layer it is on, if any. */
function under(photo: Pick<PhotoDocument, 'steps' | 'groups'>, stepId: string) {
  const index = photo.steps.findIndex(({ id }) => id === stepId);
  if (index < 0) return null;
  const board = boardPath(photo, photo.steps[index]).at(-1);
  if (!board) return { steps: photo.steps.slice(0, index), board };
  const inside = groupSteps(photo, board);
  return {
    // The layer's own step says how it lies on the photo, not what is on it.
    steps: inside
      .slice(
        0,
        inside.findIndex(({ id }) => id === stepId),
      )
      .filter(
        ({ groupId, toolId }) => !(groupId === board && toolId === BOARD_TOOL),
      ),
    board,
  };
}

/**
 * How far things are, asked as the blur asks as it is drawn: of the photo
 * itself, however it is cropped, or of what is on the layer it is on. Null
 * when there is no such step. `isNew`: one not in the photo yet.
 */
export function depthJob(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  stepId: string,
  isNew = false,
): AnswerJob | null {
  const found = under(photo, stepId);
  if (!found) return null;
  const { steps, board } = found;
  const jobs = steps.map((step) => jobOf(photo, step, undefined, board));
  const step = isNew ? {} : { step: stepId };
  return {
    ask: { kind: 'depth', ...(board ? {} : { scene: true }), ...step },
    look: board ? { jobs } : { under: jobs },
    shown: [],
  };
}

const mapOf = (answer: AreaAnswer): DepthMap => {
  if (answer.kind !== 'depth') throw new Error('No depth was answered.');
  return answer.map;
};

/** Where to focus: on what is at a place, and what is in focus already with it (`widen`); on what is in a box; null: on what is nearest toward the middle. */
export type FocusOn =
  | { at: { x: number; y: number }; widen?: boolean }
  | { box: Rect }
  | null;

/** What a layer sees, for the guard. */
const looks = (photo: PhotoDocument, stepId: string) =>
  depthJob(photo, stepId)?.look;

/**
 * Focuses a blur by depth. The result is what is in focus then. `nothing`
 * when it is no such blur, `clear` where nothing of the photo is.
 */
export async function depthFocusFlow(
  photo: PhotoDocument,
  stepId: string,
  on: FocusOn,
  { answer }: Pick<PhotoPorts, 'answer'>,
): Promise<Flow<DepthFocus>> {
  const step = photo.steps.find(({ id }) => id === stepId);
  const job = step && isDepthBlur(step) ? depthJob(photo, stepId) : null;
  if (!job) return { problem: 'nothing' };
  const map = mapOf(await answer(job));
  const depth = on && 'at' in on ? depthNear(map, on.at) : null;
  if (on && 'at' in on && depth === null) return { problem: 'clear' };
  return guarded(photo, { also: (now) => looks(now, stepId) }, (now) => {
    const own = now.steps.find(({ id }) => id === stepId);
    if (!own || !isDepthBlur(own)) return null;
    const focus =
      depth === null
        ? focusIn(map, on && 'box' in on ? on.box : undefined)
        : focusAt(
            map,
            depthFocusOf(own),
            depth,
            on !== null && 'at' in on && on.widen,
          );
    return focused(now, stepId, focus);
  });
}

function focused(
  photo: PhotoDocument,
  stepId: string,
  focus: DepthFocus,
): Edit<DepthFocus> | null {
  const edit = editStepProps(photo, stepId, depthFocusProps(focus));
  // On its own in undo: not the drag of a value the person was at before.
  return edit && { ...edit, label: 'Focus', key: undefined, result: focus };
}

/**
 * A blur by depth put on the photo by `make` (whose result is its id), or
 * a blur made one, focused on what is nearest toward the middle of what
 * shows: one edit. One whose focus was set before keeps it.
 */
export async function depthBlurFlow(
  photo: PhotoDocument,
  make: (now: PhotoDocument, others: string[]) => Edit<string> | null,
  { answer }: Pick<PhotoPorts, 'answer'>,
  others: string[] = [],
): Promise<Flow<string>> {
  const draft = make(photo, others);
  if (!draft) return { problem: 'nothing' };
  const id = draft.result;
  const isNew = !photo.steps.some((step) => step.id === id);
  const jobIn = (now: PhotoDocument) => {
    const edit = make(now, others);
    return edit && depthJob(settle(now, edit), edit.result, isNew);
  };
  const job = jobIn(photo);
  const step = draft.steps.find((each) => each.id === id);
  if (!job || !step) return { problem: 'nothing' };
  const map = isUnset(step) ? mapOf(await answer(job)) : null;
  return guarded(photo, { also: (now) => jobIn(now)?.look }, (now, others) => {
    const own = make(now, others);
    if (!own || !map) return own;
    const both = chained(now, [
      () => own,
      (then) => focused(then, own.result, focusIn(map)),
    ]);
    return both && { ...both, label: own.label, result: own.result };
  });
}

/** A blur of another way made one by depth, for `depthBlurFlow`. */
export const byDepth =
  (stepId: string) =>
  (now: PhotoDocument): Edit<string> | null => {
    const edit = editStepProps(now, stepId, [[METHOD, 'depth']]);
    return edit && { ...edit, key: undefined, result: stepId };
  };
