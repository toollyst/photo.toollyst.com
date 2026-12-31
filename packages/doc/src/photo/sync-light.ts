import { defaultValues, sameData } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import {
  ADJUST_TOOL,
  type DevelopOn,
  type DevelopValues,
  exposureOfUnits,
  exposureUnits,
  setDevelopValues,
} from './develop-values';
import { ownIndex, ownStep } from './own';
import { ownValue } from './own-values';
import { rawStep } from './raw';

/*
 * A photo's exposure and white balance as they go to another: a RAW has them
 * on its camera's data and any other photo on Adjust, so between two photos
 * both are read as Adjust's (`onAdjust`), and what a RAW gets is put on its
 * camera's data after (`onCamera`). Exposure goes in stops, white balance in
 * how far it was moved from what the camera or the file says.
 */

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The values a RAW has on its camera's data. */
export const LIGHT_KEYS = ['exposure', 'temperature', 'tint'] as const;
export type LightKey = (typeof LIGHT_KEYS)[number];

/** The id Adjust has while photos are compared: one there and one read from camera data are the same. */
const AS_ONE = 'light';

const within = (value: number) => Math.max(-100, Math.min(100, value));

/** What a photo's values come to in Adjust's units, wherever they are. */
function lightOf(photo: Layers, keys: readonly LightKey[]) {
  const camera = rawStep(photo);
  const adjust = ownStep(photo, ADJUST_TOOL);
  return Object.fromEntries(
    keys.map((key) => {
      const own = camera?.enabled ? Number(camera.values[key] ?? 0) : 0;
      const laid = adjust ? Number(ownValue(photo, ADJUST_TOOL, key) ?? 0) : 0;
      return [
        key,
        within(laid + (key === 'exposure' ? exposureUnits(own, true) : own)),
      ];
    }),
  ) as Record<LightKey, number>;
}

/**
 * A RAW as if its exposure and white balance were Adjust's: `keys` of them
 * taken off its camera data. A photo without camera data comes back as it is.
 */
export function onAdjust<Photo extends Layers>(
  photo: Photo,
  keys: readonly LightKey[] = LIGHT_KEYS,
): Photo {
  const camera = rawStep(photo);
  if (!camera || !keys.length) return photo;
  const light = lightOf(photo, keys);
  const adjust = ownStep(photo, ADJUST_TOOL);
  const none = Object.fromEntries(keys.map((key) => [key, 0]));
  const steps = photo.steps.map((step): Step => {
    if (step === camera) {
      return { ...step, values: { ...step.values, ...none } };
    }
    return step === adjust
      ? { ...step, values: { ...step.values, ...light } }
      : step;
  });
  const tool = getTool(ADJUST_TOOL);
  if (!adjust && tool && Object.values(light).some(Boolean)) {
    steps.splice(ownIndex({ ...photo, steps }, ADJUST_TOOL), 0, {
      id: AS_ONE,
      toolId: ADJUST_TOOL,
      values: { ...defaultValues(tool), ...light },
      enabled: true,
    });
  }
  return { ...photo, steps };
}

/** Two moments of one photo, read alike (`onAdjust`): its Adjust is one step in both, there or not. */
export function bothOnAdjust<Photo extends Layers>(
  before: Photo,
  after: Photo,
): [Photo, Photo] {
  if (!rawStep(before) && !rawStep(after)) return [before, after];
  const one = (photo: Photo): Photo => {
    const read = onAdjust(photo);
    const adjust = ownStep(read, ADJUST_TOOL);
    return {
      ...read,
      steps: read.steps.map((step) =>
        step === adjust ? { ...step, id: AS_ONE } : step,
      ),
    };
  };
  return [one(before), one(after)];
}

/**
 * The document `made` of a RAW read as Adjust's (`onAdjust` with `keys`),
 * with those values on its camera data again. `was`: the RAW before: an
 * Adjust it had none of goes when nothing else is on it.
 */
export function onCamera(
  was: Layers,
  made: PhotoDocument,
  keys: readonly LightKey[],
  on: DevelopOn,
): PhotoDocument {
  const light = lightOf(
    { ...made, steps: made.steps.filter(({ id }) => id !== rawStep(made)?.id) },
    keys,
  );
  const values: DevelopValues = Object.fromEntries(
    keys.map((key) => [
      key,
      key === 'exposure'
        ? Math.max(-5, Math.min(5, exposureOfUnits(light[key], true)))
        : light[key],
    ]),
  );
  const set = setDevelopValues(made, values, on);
  const next = set
    ? { ...made, steps: set.steps, groups: set.groups ?? made.groups }
    : made;
  const adjust = ownStep(next, ADJUST_TOOL);
  const tool = getTool(ADJUST_TOOL);
  if (!adjust || !tool || ownStep(was, ADJUST_TOOL)) return next;
  const defaults = defaultValues(tool);
  const isBare = Object.entries(adjust.values).every(([key, value]) =>
    sameData(value, defaults[key]),
  );
  return isBare
    ? { ...next, steps: next.steps.filter((step) => step !== adjust) }
    : next;
}
