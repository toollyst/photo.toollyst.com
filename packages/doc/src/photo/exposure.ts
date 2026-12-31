import {
  type ExposureTry,
  lightKey,
  MATCHED_STOPS,
  nextExposure,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { FlowProblem, PhotoPorts, Prepared } from '../flows';
import {
  type DevelopOn,
  developOn,
  exposureOfUnits,
  exposureUnits,
  heldFor,
  setDevelopValues,
  toolOfValue,
  withDevelopValues,
} from './develop-values';
import { measuredSettings, ownSettings, withoutOwnColor } from './own';
import { ownValue } from './own-values';
import { rawStep } from './raw';

/*
 * Lightroom's Match Total Exposures: the other photos' exposure set so each
 * comes out as bright as the one chosen. Brightness is measured on what the
 * photo's own settings show (its develop settings, not what is on its
 * layers, which Lightroom has none of): a small copy the window renders,
 * read in light as it is (`lightKey`). Exposure is Adjust's, the photo's
 * own, on a RAW its camera data's in stops (`develop-values.ts`); the
 * layers after it (curves, tone) and clipping bend its effect, so the flow
 * tries again from what it measured, a few renders at most. The edit is
 * pure and one undo per photo.
 */

/** The long side, in pixels, of the copy measured: the same for preview and full size. */
export const MEASURE_SIDE = 256;

/** Renders after the first, at most. */
const RETRIES = 3;

/** What measuring takes from the window. */
export type ExposurePorts = Pick<PhotoPorts, 'measure' | 'cameraData'>;

/**
 * How bright a photo comes out with its own settings (`lightKey`: stops of
 * mean light), or null when nothing shows. Not those of its colors: among
 * photos in color, one in black and white is as bright as it would be.
 */
export async function photoLight(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  ports: Pick<ExposurePorts, 'measure'>,
): Promise<number | null> {
  const { data } = await ports.measure(
    withoutOwnColor(measuredSettings(photo)),
    MEASURE_SIDE,
  );
  return lightKey(data);
}

/** The photo's own exposure, 0 when it has none: Adjust's, or a RAW's in stops. */
export const exposureOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  raw = !!rawStep(photo),
): number =>
  Number(ownValue(photo, toolOfValue('exposure', raw), 'exposure') ?? 0);

/**
 * The photo's own exposure set (its layer added when it has none), as one
 * edit; null when it already is that.
 */
export function setExposure(
  photo: PhotoDocument,
  exposure: number,
  others: string[] = [],
  on?: DevelopOn,
): Edit | null {
  const set = setDevelopValues(photo, { exposure }, on, others);
  return set && { ...set, label: 'Match total exposure', result: undefined };
}

/** What matching found for a photo. */
export type MatchedExposure = {
  /** The exposure it had, and the one that matches. */
  from: number;
  exposure: number;
  /** They are stops of a RAW's camera data, not Adjust's −100–100. */
  stops?: true;
  /** Stops it is still brighter (+) or darker (−) than the target: the range ran out. */
  off: number;
};

/**
 * The exposure that brings the photo's light to `light` (the reference's
 * `photoLight`), worked out by rendering it a few times; the edit sets it.
 * `matched` says what was found even when nothing changes.
 */
export async function matchExposureFlow(
  photo: PhotoDocument,
  light: number,
  ports: ExposurePorts,
): Promise<
  (Prepared<MatchedExposure> & { matched: MatchedExposure }) | FlowProblem
> {
  const on = await developOn(photo, ports);
  const held = heldFor(photo, ['exposure'], on.raw);
  if (held.length) return { problem: 'held', held };
  const from = exposureOf(photo, on.raw);
  const tries: ExposureTry[] = [];
  // In the units exposure is searched for in.
  const measure = async (units: number) => {
    const exposure = exposureOfUnits(units, on.raw);
    const measured = await photoLight(
      withDevelopValues(photo, { exposure }, on),
      ports,
    );
    if (measured !== null) tries.push({ exposure: units, light: measured });
    return measured;
  };
  if ((await measure(exposureUnits(from, on.raw))) === null) {
    return { problem: 'nothing' };
  }
  for (let retry = 0; retry < RETRIES; retry++) {
    const last = tries[tries.length - 1];
    if (Math.abs(light - last.light) < MATCHED_STOPS) break;
    const next = nextExposure(tries, light);
    if (tries.some((each) => each.exposure === next)) break;
    await measure(next);
  }
  const best = tries.reduce((a, b) =>
    Math.abs(light - b.light) < Math.abs(light - a.light) ? b : a,
  );
  const matched: MatchedExposure = {
    from,
    exposure: exposureOfUnits(best.exposure, on.raw),
    ...(on.raw ? { stops: true } : {}),
    off: Math.round((best.light - light) * 100) / 100,
  };
  // Measured on the photo's own settings as they were.
  return {
    matched,
    ...guarded(photo, { also: ownSettings }, (now, others) => {
      const made = setExposure(now, matched.exposure, others, on);
      return made && { ...made, result: matched };
    }),
  };
}
