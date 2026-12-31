import {
  AUTO_LIGHT,
  autoTone,
  autoWhiteBalance,
  type ExposureTry,
  MATCHED_STOPS,
  nextExposure,
  type PictureStats,
  pictureStats,
} from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { ownStep, setToolProp } from '../edits';
import { guarded } from '../flow-reads';
import type { FlowProblem, Prepared } from '../flows';
import {
  ADJUST_TOOL,
  type ExposurePorts,
  MEASURE_SIDE,
  ownIndex,
  ownSettings,
} from './exposure';

/*
 * Lightroom's Auto (Basic › Auto, and White Balance › Auto): the photo's own
 * Adjust and Tone set from what it shows, each value a slider to change by
 * hand. The picture is measured as the photo's own settings show it with
 * what Auto sets back at zero (so Auto twice is Auto once, and syncing Auto
 * to other photos measures each), on a small copy the window renders
 * (`pixels`); exposure is found by rendering a few times, as Match Total
 * Exposures does. The values are the engine's (`autoWhiteBalance`,
 * `autoTone`); the edit is pure and one undo.
 */

export const TONE_TOOL = 'layer:tone';

/** What Auto sets: white balance, and tone (exposure and color too). */
export const AUTO_PARTS = ['white-balance', 'tone'] as const;
export type AutoPart = (typeof AUTO_PARTS)[number];

/** The values Auto sets, each a slider of Adjust or Tone. */
export type AutoValues = Partial<
  Record<
    | 'temperature'
    | 'tint'
    | 'exposure'
    | 'contrast'
    | 'vibrance'
    | 'saturation'
    | 'highlights'
    | 'shadows'
    | 'whites'
    | 'blacks',
    number
  >
>;

/** Which layer holds each value. */
const TOOL_OF: Record<keyof AutoValues, string> = {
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

/** What each part sets, at zero. */
const ZEROS: Record<AutoPart, AutoValues> = {
  'white-balance': { temperature: 0, tint: 0 },
  tone: {
    exposure: 0,
    contrast: 0,
    vibrance: 0,
    saturation: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
  },
};

/** Auto's exposure stays this far from the ends, as Lightroom's does. */
const MOST_EXPOSURE = 75;

/** Renders after the first ones, at most, to find the exposure. */
const RETRIES = 3;

/**
 * The photo's own Adjust and Tone set to `values` (each added under its
 * layers when it has none), as one edit; null when they already are.
 */
export function setAutoValues(
  photo: PhotoDocument,
  values: AutoValues,
  others: string[] = [],
): Edit<AutoValues> | null {
  let now = photo;
  let changed = false;
  for (const [key, value] of Object.entries(values) as [
    keyof AutoValues,
    number,
  ][]) {
    const toolId = TOOL_OF[key];
    if (Number(ownStep(now, toolId)?.values[key] ?? 0) === value) continue;
    const set = setToolProp(now, {
      toolId,
      path: `layer.${key}`,
      value,
      index: ownIndex(now),
      others,
    });
    if (!set) continue;
    changed = true;
    now = {
      ...now,
      steps: set.steps,
      groups: set.groups ?? now.groups,
      selection: set.selection,
    };
  }
  if (!changed) return null;
  return {
    label: 'Auto',
    steps: now.steps,
    ...(now.groups !== photo.groups ? { groups: now.groups } : {}),
    selection: photo.selection,
    result: values,
  };
}

/** The photo with `values` set, to measure. */
const withValues = (photo: PhotoDocument, values: AutoValues) => {
  const set = setAutoValues(photo, values);
  return set
    ? { ...photo, steps: set.steps, groups: set.groups ?? photo.groups }
    : photo;
};

/**
 * Auto for `parts` (both when none): the values measured on the photo, and
 * the edit that sets them.
 */
export async function autoSettingsFlow(
  photo: PhotoDocument,
  ports: ExposurePorts,
  parts: readonly AutoPart[] = AUTO_PARTS,
): Promise<(Prepared<AutoValues> & { values: AutoValues }) | FlowProblem> {
  const values: AutoValues = Object.assign(
    {},
    ...parts.map((part) => ZEROS[part]),
  );
  const measure = async (set: AutoValues) => {
    const { data } = await ports.pixels(
      ownSettings(withValues(photo, set)),
      MEASURE_SIDE,
    );
    return pictureStats(data);
  };
  const stats = await measure(values);
  if (!stats) return { problem: 'nothing' };
  let last = stats;
  if (parts.includes('tone')) {
    const tries: (ExposureTry & { stats: PictureStats })[] = [
      { exposure: 0, light: stats.light, stats },
    ];
    for (let retry = 0; retry < RETRIES; retry++) {
      const latest = tries[tries.length - 1];
      if (Math.abs(AUTO_LIGHT - latest.light) < MATCHED_STOPS * 2) break;
      const next = Math.max(
        -MOST_EXPOSURE,
        Math.min(MOST_EXPOSURE, nextExposure(tries, AUTO_LIGHT)),
      );
      if (tries.some((each) => each.exposure === next)) break;
      const measured = await measure({ ...values, exposure: next });
      if (!measured) break;
      tries.push({ exposure: next, light: measured.light, stats: measured });
    }
    const best = tries.reduce((a, b) =>
      Math.abs(AUTO_LIGHT - b.light) < Math.abs(AUTO_LIGHT - a.light) ? b : a,
    );
    Object.assign(values, { exposure: best.exposure }, autoTone(best.stats));
    last = best.stats;
  }
  // Last: Adjust moves red and blue after exposure and contrast, so the
  // cast is read as they leave it.
  if (parts.includes('white-balance')) {
    const toned = parts.includes('tone') ? await measure(values) : last;
    Object.assign(values, autoWhiteBalance(toned ?? last));
  }
  // Measured on the photo's own settings as they were.
  return {
    values,
    ...guarded(photo, { also: ownSettings }, (now, others) =>
      setAutoValues(now, values, others),
    ),
  };
}
