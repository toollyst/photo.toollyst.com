import {
  type ExposureTry,
  lightKey,
  MATCHED_STOPS,
  nextExposure,
} from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { ownStep, setToolProp } from '../edits';
import { guarded } from '../flow-reads';
import type { FlowProblem, PhotoPorts, Prepared } from '../flows';
import { stepZone, zoneSpans } from '../read';

/*
 * Lightroom's Match Total Exposures: the other photos' exposure set so each
 * comes out as bright as the one chosen. Brightness is measured on what the
 * photo's own settings show (its develop settings, not what is on its
 * layers, which Lightroom has none of): a small copy the window renders,
 * read in light as it is (`lightKey`). Exposure is Adjust's, the photo's
 * own; the layers after it (curves, tone) and clipping bend its effect, so
 * the flow tries again from what it measured, a few renders at most. The
 * edit is pure and one undo per photo.
 */

export const ADJUST_TOOL = 'layer:adjust';

/** The long side, in pixels, of the copy measured: the same for preview and full size. */
export const MEASURE_SIDE = 256;

/** Renders after the first, at most. */
const RETRIES = 3;

/** What measuring takes from the window. */
export type ExposurePorts = Pick<PhotoPorts, 'pixels'>;

/**
 * The photo's own settings only: its develop settings, without what is on
 * layers and without its export (a PDF or tiles are no picture to measure).
 */
export const ownSettings = (
  photo: Pick<PhotoDocument, 'steps'>,
): Pick<PhotoDocument, 'steps' | 'groups'> => ({
  steps: photo.steps.filter(
    (step) => !step.groupId && stepZone(step) !== 'export',
  ),
  groups: {},
});

/**
 * How bright a photo comes out with its own settings (`lightKey`: stops of
 * mean light), or null when nothing shows.
 */
export async function photoLight(
  photo: Pick<PhotoDocument, 'steps'>,
  ports: ExposurePorts,
): Promise<number | null> {
  const { data } = await ports.pixels(ownSettings(photo), MEASURE_SIDE);
  return lightKey(data);
}

/**
 * Where the photo's own Adjust goes when it has none: on the photo, under
 * every layer with things on it.
 */
export function ownIndex(photo: PhotoDocument): number {
  const at = photo.steps.findIndex((step) => step.groupId);
  return at < 0 ? zoneSpans(photo).layer[1] : at;
}

/** The photo's own exposure (Adjust's), 0 when it has none. */
export const exposureOf = (photo: Pick<PhotoDocument, 'steps'>): number =>
  Number(ownStep(photo, ADJUST_TOOL)?.values.exposure ?? 0);

/**
 * The photo's own exposure set (Adjust's, added under its layers when it
 * has none), as one edit; null when it already is that.
 */
export function setExposure(
  photo: PhotoDocument,
  exposure: number,
  others: string[] = [],
): Edit | null {
  if (exposureOf(photo) === exposure) return null;
  const set = setToolProp(photo, {
    toolId: ADJUST_TOOL,
    path: 'layer.exposure',
    value: exposure,
    index: ownIndex(photo),
    others,
  });
  return (
    set && {
      ...set,
      label: 'Match total exposure',
      key: undefined,
      live: undefined,
      result: undefined,
    }
  );
}

/** What matching found for a photo. */
export type MatchedExposure = {
  /** The exposure it had, and the one that matches. */
  from: number;
  exposure: number;
  /** Stops it is still brighter (+) or darker (−) than the target: Adjust's range ran out. */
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
  const from = exposureOf(photo);
  const tries: ExposureTry[] = [];
  const measure = async (exposure: number) => {
    const draft = setExposure(photo, exposure);
    const measured = await photoLight(draft ?? photo, ports);
    if (measured !== null) tries.push({ exposure, light: measured });
    return measured;
  };
  if ((await measure(from)) === null) return { problem: 'nothing' };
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
    exposure: best.exposure,
    off: Math.round((best.light - light) * 100) / 100,
  };
  // Measured on the photo's own settings as they were.
  return {
    matched,
    ...guarded(photo, { also: ownSettings }, (now, others) => {
      const made = setExposure(now, best.exposure, others);
      return made && { ...made, result: matched };
    }),
  };
}
