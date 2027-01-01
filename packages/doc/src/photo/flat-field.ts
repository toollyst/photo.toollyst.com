import { type FlatField, getLayerSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument } from '../document';
import { type Edit, toolStep } from '../edit';
import { setToolProp } from '../edits';
import { RAW_TOOL } from '../read';
import { ownStep } from './own';
import { LENS_TOOL } from './photo-side';

/*
 * Lightroom's Flat-Field Correction: the photo's own Lens correction with
 * how uneven a photo of white paper by the same lens came out (measured by
 * the window on `paperDocument`), and how much of its light and of its
 * color is undone. Each photo has its own, turned the way it lies.
 */

/** How much of the light's and of the color's unevenness is undone, 0–100 %. */
export type FlatAmounts = { light?: number; color?: number };

/** What evens the photo, null when nothing does. */
export const flatFieldOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): FlatField | null =>
  (ownStep(photo, LENS_TOOL)?.values.flat as FlatField | null) ?? null;

/** Stops a RAW of white paper is developed down by: no light of it is rolled off then, nor taken for white. */
const DOWN = -0.5;
/** Where the sensor's most light is in it, encoded. */
export const PAPER_WHITE_RAW = 1.055 * (2 ** DOWN) ** (1 / 2.4) - 0.055;

/**
 * The photo of white paper as it is measured: as opened, nothing done to
 * it; a RAW (`linear`, its camera data) in its own light.
 */
export function paperDocument(
  linear: string | null,
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const tool = linear && getTool(RAW_TOOL);
  return {
    steps: tool
      ? [toolStep(tool, { linear, auto: false, exposure: DOWN }, [])]
      : [],
    groups: {},
  };
}

/** Where a RAW's highlights roll off from when it has no Camera RAW: as it is opened. */
const KNEE = 0.8;

/**
 * The photo's own Lens correction with `field` (null takes it off) and the
 * amounts given, as one edit; added under its layers when it has none.
 * `raw`: the photo is a RAW. Null when nothing changes.
 */
export function setFlatField(
  photo: PhotoDocument,
  field: FlatField | null,
  { light, color }: FlatAmounts = {},
  { others = [], raw = false }: { others?: string[]; raw?: boolean } = {},
): Edit<string> | null {
  const had = ownStep(photo, LENS_TOOL)?.values;
  if (!field && !had?.flat) return null;
  const values: [string, unknown][] = [
    ['flat', field],
    ['flatKnee', field && raw ? KNEE : 0],
    ...(light === undefined ? [] : [['flatLight', light] as [string, unknown]]),
    ...(color === undefined ? [] : [['flatColor', color] as [string, unknown]]),
  ];
  const props = getLayerSpec('lens-correction')?.props;
  let now = photo;
  let stepId: string | null = null;
  for (const [key, value] of values) {
    const was = had?.[key] ?? props?.[key]?.default ?? null;
    if (JSON.stringify(was) === JSON.stringify(value)) continue;
    const set = setToolProp(now, {
      toolId: LENS_TOOL,
      path: `layer.${key}`,
      value,
      others,
    });
    if (!set) continue;
    stepId = set.result;
    now = { ...now, steps: set.steps, groups: set.groups ?? now.groups };
  }
  if (!stepId) return null;
  return {
    label: field ? 'Evened by white paper' : 'White paper off',
    steps: now.steps,
    ...(now.groups !== photo.groups ? { groups: now.groups } : {}),
    selection: photo.selection,
    result: stepId,
  };
}
