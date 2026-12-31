import type { Lut } from '@photo/engine';

import type { AreaMask } from '../area/area';
import { layMasked } from '../area/area-work';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps, insertStep, removeStep } from '../edits';
import { isStepLocked } from '../read';
import { stepZone } from '../zone';
import { LUT_TOOL, maskOf, ownIndex, ownStep } from './own';
import { startOver } from './own-values';

/*
 * Putting a LUT on a photo: from a dropped file, the LUTs the person keeps
 * or an agent. A photo has one of its own, changed by the next one rather
 * than laid twice. A document with no photo at its bottom (`hasBlankBottom`:
 * a poster, an opened drawing) has its colors in its layers, so the LUT lies
 * on top of all of them: under the first it would tint the paper alone.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Where a LUT goes: a step there is, or a new one at an index, `laid` over what is there (picked then) or the photo's own. */
export type LutPlace =
  | { stepId: string }
  /** A new layer; `mask`: it recolors only what is selected. */
  | { index: number; laid: boolean; mask?: AreaMask };

/** Where a LUT for the whole photo goes; `blank` when there is no photo at its bottom. */
export function lutPlace(photo: Steps, blank: boolean): LutPlace {
  if (!blank) {
    const own = ownStep(photo, LUT_TOOL);
    return own
      ? { stepId: own.id }
      : { index: ownIndex(photo, LUT_TOOL), laid: false };
  }
  const { steps } = photo;
  const end = steps.findIndex((step) => stepZone(step) === 'export');
  const index = end < 0 ? steps.length : end;
  const top: Step | undefined = steps[index - 1];
  return top?.toolId === LUT_TOOL && !top.groupId && !maskOf(top)
    ? { stepId: top.id }
    : { index, laid: true };
}

/**
 * Puts a LUT there: on the step (shown again when it was hidden), whose
 * strength stays, or as a new one, on no layer. The step's id; null when
 * the step is gone or locked, or has that LUT already.
 */
export function putLut(
  photo: PhotoDocument,
  lut: Lut,
  place: LutPlace,
): Edit<string> | null {
  if ('stepId' in place) {
    const { stepId } = place;
    const step = photo.steps.find(({ id }) => id === stepId);
    if (!step || isStepLocked(photo, step)) return null;
    const edit = editStepProps(photo, stepId, [['layer.lut', lut]]);
    return (
      edit && {
        ...edit,
        steps: edit.steps.map((each) =>
          each.id === stepId ? { ...each, enabled: true } : each,
        ),
        result: stepId,
      }
    );
  }
  if (place.mask) {
    const { mask, index } = place;
    return layMasked(
      photo,
      { toolId: LUT_TOOL, values: { lut }, mask, index },
      [],
    );
  }
  // Nothing counts as selected: it joins no layer.
  const added = insertStep(
    { ...photo, selection: { kind: 'output' } },
    { toolId: LUT_TOOL, index: place.index, values: { lut }, others: [] },
  );
  return (
    added && (place.laid ? added : { ...added, selection: photo.selection })
  );
}

/** Takes a LUT off, its step with it: the photo's own as its panel's Reset does. Null when it is gone or locked. */
export function takeLutOff(photo: PhotoDocument, stepId: string): Edit | null {
  const index = photo.steps.findIndex(({ id }) => id === stepId);
  if (index < 0 || isStepLocked(photo, photo.steps[index])) return null;
  return ownStep(photo, LUT_TOOL)?.id === stepId
    ? startOver(photo, [{ toolId: LUT_TOOL, key: 'opacity', value: 100 }])
    : removeStep(photo, index);
}
