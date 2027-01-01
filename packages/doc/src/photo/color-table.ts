import {
  byColor,
  getLayerSpec,
  layerKindOf,
  type StepJob,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { jobsOf } from '../jobs';
import { isThingStep } from '../layers/thing-step';
import { BOARD_TOOL, isStepOn, ownStepOf, parentOf } from '../read';
import { stepZone } from '../zone';

/*
 * What a photo's corrections make of a color, for a color table (.cube) of
 * them: the layers whose work is told by a pixel's color alone. Those that
 * also go by where it is (a mask, grain, a vignette, clarity), or by what
 * all of the photo is (its RAW's development, automatic levels), can't be
 * in one: they are told.
 */

export type ColorTablePlan = {
  /** What is drawn over every color. */
  jobs: StepJob[];
  /** The corrections left out (ids as the list has them), and whether their mask alone keeps them out. */
  left: { id: string; why: 'mask' | 'kind' }[];
};

/** Whether a step corrects the photo: what retouches it changes no color of it, what shapes it none at all. */
function corrects(step: Step): boolean {
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  if (spec?.kind === 'raw') return true;
  return stepZone(step) === 'layer' && !spec?.retouch && !spec?.moves;
}

/** The corrections of the photo that a color table can hold, and those it can't. */
export function colorTablePlan(photo: PhotoDocument): ColorTablePlan {
  const jobs = jobsOf(photo);
  const left = new Map<string, 'mask' | 'kind'>();
  /** The groups a step is in, the nearest first. */
  const groupsOf = (id: string | undefined): string[] =>
    id && photo.groups[id] ? [id, ...groupsOf(parentOf(photo.groups, id))] : [];
  /** Whether what is on a group changes what is under it, which is the photo. */
  const isOpen = (id: string) =>
    !!photo.groups[id].adjusts || !!photo.groups[id].passThrough;
  const found = photo.steps.flatMap((step, index) => {
    const job = jobs[index];
    const around = groupsOf(step.groupId);
    if (
      step.toolId === BOARD_TOOL ||
      !isStepOn(photo, step) ||
      isThingStep(step) ||
      !corrects(step) ||
      !around.every((id) => !photo.groups[id].board || isOpen(id))
    ) {
      return [];
    }
    // A mask on what it is in is its own too.
    const held = around.find(
      (id) => (ownStepOf(photo, id)?.values.mask ?? 'none') !== 'none',
    );
    const whys = job.layers.map(byColor).filter((why) => why !== true);
    const why = whys.includes('kind') ? 'kind' : held ? 'mask' : whys[0];
    if (why) {
      left.set(held && why === 'mask' ? held : step.id, why);
      return [];
    }
    return [{ id: step.id, around }];
  });
  const kept = new Set(found.map(({ id }) => id));
  const open = new Set(found.flatMap(({ around }) => around));
  return {
    jobs: photo.steps.flatMap((step, index) =>
      kept.has(step.id) ||
      (step.toolId === BOARD_TOOL && open.has(step.groupId ?? ''))
        ? [jobs[index]]
        : [],
    ),
    left: [...left].map(([id, why]) => ({ id, why })),
  };
}
