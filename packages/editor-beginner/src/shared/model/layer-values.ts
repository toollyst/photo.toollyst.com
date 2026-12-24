import { ownIndex, ownStep, type Step } from '@photo/doc';
import { type Photo, resetSettings, usePhotoStore } from '@photo/editor';
import { defaultValues, sameData, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  NO_STARTS,
  putBack,
  type Starts,
  setOwn,
  startingAt,
} from './own-values';

/**
 * One layer's values for a control of its own (levels, the curve), whether
 * they are the photo's own in its panel, the layer there or not yet, or
 * those of a layer that is selected.
 */
export type LayerValues = {
  photoId: string;
  /** As they are, or where they start. */
  values: Readonly<Record<string, unknown>>;
  /** The step whose picture comes into the layer (`source`: the photo as opened). */
  into: string;
  /** The step whose picture is the layer's result, on a photo as it is then. */
  after: (photo: Photo) => string;
  /** Sets values, together one edit; those of a drag are one undo. */
  set: (values: Readonly<Record<string, unknown>>) => void;
  /** Puts values back to where they start, one undo. */
  reset: (keys: readonly string[]) => void;
  /** Whether a value is anywhere else than where it starts. */
  changed: (key: string) => boolean;
};

const SOURCE = 'source';
/** The step before place `index` of the photo's. */
const before = ({ steps }: Photo, index: number) =>
  steps[index - 1]?.id ?? SOURCE;

const defaultsOf = (toolId: string) => {
  const tool = getTool(toolId);
  return tool ? defaultValues(tool) : {};
};

/** The photo's own layer of a kind; `starts`: what a new one has here that isn't its default. */
export function ownLayer(
  photo: Photo,
  toolId: string,
  starts: Starts = NO_STARTS,
): LayerValues {
  const tool = getTool(toolId);
  const step = ownStep(photo, toolId);
  const values =
    step && tool ? valuesOf(tool, step) : { ...defaultsOf(toolId), ...starts };
  const at = step ? photo.steps.indexOf(step) : ownIndex(photo, toolId);
  return {
    photoId: photo.id,
    values,
    into: before(photo, at),
    after: (now) =>
      ownStep(now, toolId)?.id ?? before(now, ownIndex(now, toolId)),
    set: (next) => setOwn(photo.id, toolId, next, starts),
    reset: (keys) =>
      putBack(
        photo.id,
        keys.map((key) => ({
          toolId,
          key,
          value: startingAt(toolId, key, starts),
        })),
      ),
    changed: (key) =>
      !!step && !sameData(values[key], startingAt(toolId, key, starts)),
  };
}

/** Whether the photo's own layer of a kind, and what comes into it, are the same on two photos: nothing of `ownLayer` is another. */
export function sameOwnLayer(a: Photo, b: Photo, toolId: string): boolean {
  const step = ownStep(a, toolId);
  if (a.id !== b.id || step !== ownStep(b, toolId)) return false;
  const into = (photo: Photo) =>
    before(photo, step ? photo.steps.indexOf(step) : ownIndex(photo, toolId));
  return into(a) === into(b);
}

/** A layer that is selected. */
export function selectedLayer(photo: Photo, step: Step): LayerValues {
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : {};
  const defaults = defaultsOf(step.toolId);
  return {
    photoId: photo.id,
    values,
    into: before(photo, photo.steps.indexOf(step)),
    after: () => step.id,
    set: (next) => {
      const edits = Object.entries(next).map(
        ([key, value]): [string, unknown] => [`layer.${key}`, value],
      );
      const store = usePhotoStore.getState();
      if (edits.length === 1)
        store.editStepProp(photo.id, step.id, ...edits[0]);
      else store.editStepProps(photo.id, step.id, edits);
    },
    reset: (keys) => resetSettings(photo.id, step.id, { keys: [...keys] }),
    changed: (key) => !sameData(values[key], defaults[key]),
  };
}
