import {
  atOnce,
  type BuiltShapes,
  buildShapes,
  type Outline,
  type PathXY,
  regionsOnLines,
  type ShapeRegion,
  type Size,
  shapeRegions,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { type Edit, replaceStep, withoutSteps } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { PATH_TOOL } from '../read';
import { madeValues } from './path-ops';
import { propsOf, shapeOutlines } from './paths';

/*
 * Shape Builder: what overlapping shapes are divided into, put together or
 * taken away. Only the shapes a touched region is in change; the rest stay
 * the live shapes they are.
 */

/** Shapes of a photo and the regions they make, worked out once for as long as the shapes stay. */
export type ShapeParts = {
  stepIds: readonly string[];
  /** In pixels of `frame`, bottom first. */
  outlines: readonly Outline[];
  regions: readonly ShapeRegion[];
  frame: Size;
};

/** What was built, in the shapes' places: a shape that lost a part where it was, what is new right over the shape it is painted as. */
function builtEdit(
  photo: PhotoDocument,
  { stepIds, frame }: ShapeParts,
  { changed, made }: BuiltShapes,
): Edit<string[]> | null {
  const ids = new Map(stepIds.map((id) => [id, id]));
  const steps = new Map(photo.steps.map((step) => [step.id, step]));
  const instead = new Map<string, Step[]>();
  const into = (step: Step, path: BuiltShapes['made'][number]['path']) => {
    const props = propsOf(step);
    return props && madeValues(props, path, frame);
  };
  const gone: string[] = [];
  for (const { from, path } of changed) {
    const step = steps.get(stepIds[from]);
    if (!step) return null;
    if (!path) {
      gone.push(step.id);
      ids.delete(step.id);
      continue;
    }
    const values = into(step, path);
    if (!values) return null;
    // A path stays the layer it is; a shape becomes one.
    const next =
      step.toolId === PATH_TOOL
        ? { ...step, values: { ...step.values, ...values } }
        : replaceStep(step, PATH_TOOL, values);
    instead.set(step.id, [next]);
    ids.set(step.id, next.id);
  }
  const added: string[] = [];
  for (const { from, path } of made) {
    const step = steps.get(stepIds[from]);
    const values = step && into(step, path);
    if (!step || !values) return null;
    const next = replaceStep(step, PATH_TOOL, values);
    instead.set(step.id, [...(instead.get(step.id) ?? [step]), next]);
    added.push(next.id);
  }
  if (!instead.size && !gone.length) return null;
  const dropped = new Set(gone);
  const all = withoutSteps(
    {
      ...photo,
      steps: photo.steps.flatMap((step) => instead.get(step.id) ?? [step]),
    },
    gone,
  );
  const ours = new Set([...ids.values(), ...added]);
  const top = added.at(-1);
  const { selection } = photo;
  return {
    label: 'Shape builder',
    steps: all,
    selection: top
      ? { kind: 'step', stepId: top }
      : selection.kind === 'step'
        ? dropped.has(selection.stepId)
          ? { kind: 'output' }
          : {
              kind: 'step',
              stepId: ids.get(selection.stepId) ?? selection.stepId,
            }
        : selection,
    result: all.filter(({ id }) => ours.has(id)).map(({ id }) => id),
  };
}

/** The edit that puts what was built of `parts` in the shapes' places; `nothing` when none was touched. */
export function builtFlow(
  photo: PhotoDocument,
  parts: ShapeParts,
  built: BuiltShapes,
): Flow<string[]> {
  if (!built.changed.length) return { problem: 'nothing' };
  return guarded(
    photo,
    { steps: built.changed.map(({ from }) => parts.stepIds[from]) },
    (now) => builtEdit(now, parts, built),
  );
}

/**
 * Illustrator's Shape Builder over the filled shapes and paths among `ids`:
 * the regions each `merge` line goes through made one, painted as the first
 * of them, those an `erase` point is in taken away (points in 0–1 of the
 * picture). The result is the ids of the shapes there are now, bottom first.
 */
export async function shapeBuilderFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  { merge = [], erase = [] }: { merge?: PathXY[][]; erase?: PathXY[] },
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const { stepIds, outlines } = shapeOutlines(photo, ids, frame);
  if (stepIds.length < 2) return { problem: 'too-few', count: stepIds.length };
  const paper = await ports.paper();
  const regions = atOnce(shapeRegions(paper, outlines));
  const px = (point: PathXY) => ({
    x: point.x * frame.width,
    y: point.y * frame.height,
  });
  const work = {
    join: regionsOnLines(
      paper,
      regions,
      merge.map((line) => line.map(px)),
    ),
    take: regionsOnLines(
      paper,
      regions,
      erase.map((point) => [px(point)]),
    ).flat(),
  };
  return builtFlow(
    photo,
    { stepIds, outlines, regions, frame },
    atOnce(buildShapes(paper, outlines, regions, work)),
  );
}
