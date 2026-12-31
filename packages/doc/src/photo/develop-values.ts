import type { PhotoDocument } from '../document';
import { type Edit, settle } from '../edit';
import { setToolProp } from '../edits';
import type { PhotoPorts } from '../flows';
import { RAW_TOOL } from '../read';
import { stepLayers } from '../step-layers';
import { type HeldOwn, heldOwn, ownStepsByTool } from './own';
import { type OwnValue, ownValue, resetOwnValues } from './own-values';
import { developRawEdit, rawStep } from './raw';

/*
 * The photo's light and color, value by value: which of its own layers
 * holds each, and several set at once. One place for a value: on a photo
 * opened from a RAW file exposure and white balance are set on the camera's
 * data (Camera RAW, exposure in stops), on any other they are Adjust's. A
 * person's slider, Auto, the white balance dropper and matching exposures
 * all write there.
 */

export const ADJUST_TOOL = 'layer:adjust';
export const TONE_TOOL = 'layer:tone';

/** The values of a photo's light and color that are set from what it shows. */
export type DevelopKey =
  | 'temperature'
  | 'tint'
  | 'exposure'
  | 'contrast'
  | 'vibrance'
  | 'saturation'
  | 'highlights'
  | 'shadows'
  | 'whites'
  | 'blacks';
export type DevelopValues = Partial<Record<DevelopKey, number>>;

/** Which layer holds each value. */
const TOOL_OF: Record<DevelopKey, string> = {
  temperature: ADJUST_TOOL,
  tint: ADJUST_TOOL,
  exposure: ADJUST_TOOL,
  contrast: ADJUST_TOOL,
  vibrance: ADJUST_TOOL,
  saturation: ADJUST_TOOL,
  highlights: TONE_TOOL,
  shadows: TONE_TOOL,
  whites: TONE_TOOL,
  blacks: TONE_TOOL,
};

/** Those a RAW has on its camera's data. */
const ON_CAMERA: readonly DevelopKey[] = ['exposure', 'temperature', 'tint'];

/** The layer that holds a value of a photo; `raw`: it is developed from camera data. */
export const toolOfValue = (key: DevelopKey, raw: boolean): string =>
  raw && ON_CAMERA.includes(key) ? RAW_TOOL : TOOL_OF[key];

/** Where a RAW may have the same value a second time: from a JPEG synced, older work, an agent. */
const SECOND: Partial<Record<DevelopKey, string>> = {
  exposure: ADJUST_TOOL,
  temperature: ADJUST_TOOL,
  tint: ADJUST_TOOL,
  highlights: RAW_TOOL,
};

/**
 * The values a RAW has in a second place besides its own, those that are
 * not 0: seen and put back by the person, and by whatever sets the value
 * in its place, which would only make up for them.
 */
export function leftOvers(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  keys: readonly DevelopKey[] = Object.keys(SECOND) as DevelopKey[],
): (OwnValue & { key: DevelopKey; value: number })[] {
  const steps = ownStepsByTool(photo);
  return keys.flatMap((key) => {
    const toolId = SECOND[key];
    const step = toolId && steps.get(toolId);
    const value = Number((step && stepLayers(step)?.[0].props[key]) || 0);
    return toolId && value ? [{ toolId, key, value }] : [];
  });
}

/** What a photo's values are set on: its camera's data, and the asset its Camera RAW is still to be given. */
export type DevelopOn = { raw: boolean; linear: string | null };

/** Asks the window for a RAW's camera data; throws when it can't be read. */
export async function developOn(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'cameraData'>,
): Promise<DevelopOn> {
  const linear = (await ports.cameraData?.()) ?? null;
  const step = rawStep(photo);
  return {
    raw: !!step || !!linear,
    linear: linear === step?.values.linear ? null : linear,
  };
}

/** The photo's own layers setting `keys` would change that are hidden or locked. */
export function heldFor(
  photo: PhotoDocument,
  keys: readonly DevelopKey[],
  raw: boolean,
): HeldOwn[] {
  const seconds = raw ? leftOvers(photo, keys) : [];
  return heldOwn(photo, [
    ...new Set([
      ...keys.map((key) => toolOfValue(key, raw)),
      ...seconds.map(({ toolId }) => toolId),
    ]),
  ]);
}

/**
 * The photo's light and color set to `values`, each on its layer (added in
 * its place when there is none), and on a RAW the same ones set a second
 * time put back: one edit; null when they already are so.
 */
export function setDevelopValues(
  photo: PhotoDocument,
  values: DevelopValues,
  { raw, linear }: DevelopOn = { raw: !!rawStep(photo), linear: null },
  others: string[] = [],
): Edit<DevelopValues> | null {
  let now = photo;
  const take = (edit: Edit<unknown> | null) => {
    if (edit) now = settle(now, { ...edit, selection: photo.selection });
  };
  const changed = (Object.entries(values) as [DevelopKey, number][]).filter(
    ([key, value]) =>
      Number(ownValue(photo, toolOfValue(key, raw), key) ?? 0) !== value,
  );
  const onCamera = changed.filter(
    ([key]) => toolOfValue(key, raw) === RAW_TOOL,
  );
  if (onCamera.length) {
    take(developRawEdit(now, linear, Object.fromEntries(onCamera)));
  }
  for (const [key, value] of changed) {
    const toolId = toolOfValue(key, raw);
    if (toolId === RAW_TOOL) continue;
    take(setToolProp(now, { toolId, path: `layer.${key}`, value, others }));
  }
  if (raw) {
    const seconds = leftOvers(now, Object.keys(values) as DevelopKey[]);
    take(
      resetOwnValues(
        now,
        seconds.map((each) => ({ ...each, value: 0 })),
      ),
    );
  }
  if (now === photo) return null;
  return {
    label: 'Light and color',
    steps: now.steps,
    ...(now.groups !== photo.groups ? { groups: now.groups } : {}),
    selection: photo.selection,
    result: values,
  };
}

/** The photo with `values` set, to measure. */
export function withDevelopValues(
  photo: PhotoDocument,
  values: DevelopValues,
  on: DevelopOn,
): PhotoDocument {
  const set = setDevelopValues(photo, values, on);
  return set ? settle(photo, set) : photo;
}

/**
 * Exposure as it is searched for, in whole units of Adjust's (−100–100),
 * and as it is set: on a RAW a unit is a twentieth of a stop.
 */
export const exposureUnits = (exposure: number, raw: boolean) =>
  raw ? Math.round(exposure * 20) : exposure;
export const exposureOfUnits = (units: number, raw: boolean) =>
  raw ? units / 20 : units;
