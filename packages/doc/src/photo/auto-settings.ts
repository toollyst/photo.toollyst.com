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
import { guarded } from '../flow-reads';
import type { FlowProblem, Prepared } from '../flows';
import { stepZone } from '../read';
import {
  type DevelopKey,
  type DevelopOn,
  type DevelopValues,
  developOn,
  exposureOfUnits,
  heldFor,
  setDevelopValues,
  withDevelopValues,
} from './develop-values';
import { type ExposurePorts, MEASURE_SIDE } from './exposure';
import {
  type HeldOwn,
  measuredSettings,
  ownSettings,
  withoutOwnColor,
} from './own';
import { cameraWhiteBalance } from './white-balance';

/*
 * Lightroom's Auto (Basic › Auto, and White Balance › Auto): the photo's own
 * light and color set from what it shows, each value a slider to change by
 * hand, where that slider is (on a RAW exposure and white balance are its
 * camera data's: `develop-values.ts`). The picture is measured as the
 * photo's own settings show it with what Auto sets back at zero (so Auto
 * twice is Auto once, and syncing Auto to other photos measures each) and
 * without its own color steps (Black & white, the mixer …), on a small copy the window renders (`measure`); exposure is found by rendering
 * a few times, as Match Total Exposures does. The values are the engine's
 * (`autoWhiteBalance`, `autoTone`); the edit is pure and one undo.
 */

/** What Auto sets: white balance, and tone (exposure and color too). */
export const AUTO_PARTS = ['white-balance', 'tone'] as const;
export type AutoPart = (typeof AUTO_PARTS)[number];

/** The values Auto sets, each a slider. On a RAW exposure is in stops. */
export type AutoValues = DevelopValues;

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

/** What Auto for `parts` (both when none) sets, all at zero. */
const zerosOf = (parts: readonly AutoPart[]): AutoValues =>
  Object.assign({}, ...parts.map((part) => ZEROS[part]));

/** The photo's own layers Auto would change that are hidden or locked: it then does nothing. */
export const autoHeld = (
  photo: PhotoDocument,
  raw: boolean,
  parts: readonly AutoPart[] = AUTO_PARTS,
): HeldOwn[] =>
  heldFor(photo, Object.keys(zerosOf(parts)) as DevelopKey[], raw);

/** Auto's exposure stays this far from the ends, as Lightroom's does: 3.75 stops on a RAW. */
const MOST_EXPOSURE = 75;

/** Renders after the first ones, at most, to find the exposure. */
const RETRIES = 3;

/** A cast smaller than this, in the slider's units, is noise. */
const NOISE = 2;

/** The photo's light and color set to what Auto found, as one edit; null when they already are. */
export function setAutoValues(
  photo: PhotoDocument,
  values: AutoValues,
  others: string[] = [],
  on?: DevelopOn,
): Edit<AutoValues> | null {
  const set = setDevelopValues(photo, values, on, others);
  return set && { ...set, label: 'Auto' };
}

/**
 * Auto for `parts` (both when none): the values measured on the photo, and
 * the edit that sets them. `raw`: they are of its camera data, exposure in
 * stops.
 */
export async function autoSettingsFlow(
  photo: PhotoDocument,
  ports: ExposurePorts,
  parts: readonly AutoPart[] = AUTO_PARTS,
): Promise<
  (Prepared<AutoValues> & { values: AutoValues; raw: boolean }) | FlowProblem
> {
  const values = zerosOf(parts);
  const on = await developOn(photo, ports);
  const held = autoHeld(photo, on.raw, parts);
  if (held.length) return { problem: 'held', held };
  // Without its own color steps: Black & white has no cast to read, a
  // tint would be read as one, and Auto is the same in gray and in color.
  const drawn = (set: AutoValues) =>
    withoutOwnColor(measuredSettings(withDevelopValues(photo, set, on)));
  const statsOf = async (document: ReturnType<typeof drawn>) =>
    pictureStats((await ports.measure(document, MEASURE_SIDE)).data);
  const measure = (set: AutoValues) => statsOf(drawn(set));
  // A RAW's cast is in its camera's light, before anything else is set.
  if (on.raw && parts.includes('white-balance')) {
    const { steps } = drawn(values);
    const camera = await statsOf({
      steps: steps.filter((step) => stepZone(step) === 'canvas'),
      groups: {},
    });
    if (!camera) return { problem: 'nothing' };
    const { temperature, tint } = cameraWhiteBalance(camera.gray);
    Object.assign(values, {
      temperature: Math.abs(temperature) < NOISE ? 0 : temperature,
      tint: Math.abs(tint) < NOISE ? 0 : tint,
    });
  }
  const only = on.raw && !parts.includes('tone');
  const stats = only ? null : await measure(values);
  if (!stats && !only) return { problem: 'nothing' };
  let last = stats;
  if (stats && parts.includes('tone')) {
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
      const measured = await measure({
        ...values,
        exposure: exposureOfUnits(next, on.raw),
      });
      if (!measured) break;
      tries.push({ exposure: next, light: measured.light, stats: measured });
    }
    const best = tries.reduce((a, b) =>
      Math.abs(AUTO_LIGHT - b.light) < Math.abs(AUTO_LIGHT - a.light) ? b : a,
    );
    Object.assign(
      values,
      { exposure: exposureOfUnits(best.exposure, on.raw) },
      autoTone(best.stats),
    );
    last = best.stats;
  }
  // Last: Adjust moves red and blue after exposure and contrast, so the
  // cast is read as they leave it.
  if (!on.raw && last && parts.includes('white-balance')) {
    const toned = parts.includes('tone') ? await measure(values) : last;
    Object.assign(values, autoWhiteBalance(toned ?? last));
  }
  // Measured on the photo's own settings as they were.
  return {
    values,
    raw: on.raw,
    ...guarded(photo, { also: ownSettings }, (now, others) => {
      const set = setAutoValues(now, values, others, on);
      return set && { ...set, again: { find: 'auto', parts } };
    }),
  };
}
