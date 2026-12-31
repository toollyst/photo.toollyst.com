import {
  getLayerSpec,
  layerSchema,
  materialize,
  type Size,
  sameData,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { isStepOn } from '../read';
import { canvasChange, movingSteps } from './canvas-change';
import { canvasMap } from './canvas-map';
import { isPlaced } from './reframe';
import { turnOf } from './turn';

/*
 * What a person is told when an edit moved the photo under what is laid
 * over it, and that could not go with it (`settleOn`): a lens, walls stood
 * up, a perspective crop, a trim or a frame, put on or taken away.
 */

export type MoveNotice =
  /**
   * The photo moved where only drawing tells: something that does so came
   * on (`on`) or went (`off`), or it or what is under it was set another
   * way (`under`). `steps`: what did it.
   */
  | { kind: 'moved'; by: 'on' | 'off' | 'under'; steps: Step[] }
  /**
   * It was straightened, and these layers work in a frame along the
   * picture's sides: its middle alone went with the photo.
   */
  | { kind: 'level'; steps: Step[] };

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The steps that move the picture where a box doesn't stay a box. */
const bending = (photo: Steps): Step[] =>
  movingSteps(photo).filter((step) => {
    const made = canvasMap(photo, [step], { width: 1000, height: 1000 });
    return !made || !!made.map[6] || !!made.map[7];
  });

/** The steps that move the picture in one of two documents and not the same in the other. */
function changed(before: Steps, after: Steps): Step[] {
  const [was, is] = [movingSteps(before), movingSteps(after)];
  const isNew = (step: Step, among: Step[]) =>
    !among.some(
      ({ id, values, groupId }) =>
        id === step.id &&
        groupId === step.groupId &&
        sameData(values, step.values),
    );
  const now = is.filter((step) => isNew(step, was));
  const ids = new Set(is.map(({ id }) => id));
  return [...was.filter(({ id }) => !ids.has(id)), ...now];
}

/** Whether a layer works in a frame along the picture's sides, not a mask: a blur's, a white balance's. */
function hasFrame(step: Step): boolean {
  const tool = getTool(step.toolId);
  if (!tool) return false;
  return materialize(tool, step).some((layer) => {
    const spec = getLayerSpec(layer.kind);
    if (spec?.role !== 'pixel') return false;
    return Object.entries(layerSchema(spec)).some(
      ([key, prop]) =>
        prop.type === 'rect' &&
        !prop.elsewhere &&
        key !== 'maskArea' &&
        key !== 'source' &&
        (!prop.visible || prop.visible(layer.props)) &&
        !isAll(layer.props[key]),
    );
  });
}

/** Whether a frame is the whole picture's: nothing to lean. */
function isAll(value: unknown): boolean {
  const { x, y, width, height } = value as Record<string, number>;
  return x <= 0 && y <= 0 && x + width >= 1 && y + height >= 1;
}

/** What to say of an edit that made `after` of `before`; null when everything is where it was on the photo, or nothing is on it. */
export function moveNotice(
  before: Steps,
  after: Steps,
  source: Size,
): MoveNotice | null {
  const how = canvasChange(before, after, source);
  if (!how) return null;
  const kept = new Set(after.steps.map(({ id }) => id));
  const laid = before.steps.filter(
    (step) => kept.has(step.id) && isStepOn(before, step) && isPlaced(step),
  );
  if (!laid.length) return null;
  if (how !== 'lost') {
    if (turnOf(before).angle || !turnOf(after).angle) return null;
    const steps = laid.filter(hasFrame);
    return steps.length ? { kind: 'level', steps } : null;
  }
  const [was, is] = [bending(before), bending(after)];
  const among = (steps: Step[]) => new Set(steps.map(({ id }) => id));
  const [wasOn, isOn] = [among(was), among(is)];
  const on = is.filter(({ id }) => !wasOn.has(id));
  if (on.length) return { kind: 'moved', by: 'on', steps: on };
  const off = was.filter(({ id }) => !isOn.has(id));
  if (off.length) return { kind: 'moved', by: 'off', steps: off };
  return { kind: 'moved', by: 'under', steps: changed(before, after) };
}
