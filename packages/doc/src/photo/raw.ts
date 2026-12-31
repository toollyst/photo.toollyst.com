import type { RawDevelop } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { editStepProps } from '../edits';
import type { Flow, PhotoPorts } from '../flows';
import { RAW_TOOL } from '../read';

/*
 * Lightroom's Basic panel on a camera RAW: the photo developed again from
 * its camera data (the RAW's linear pixels, an asset the editor makes from
 * the file) by one Camera RAW step, first of all the steps, so crops and
 * every layer start from it.
 */

/** What Camera RAW sets; left out, a setting stays. */
export type RawSettings = RawDevelop;

const KEYS = ['exposure', 'auto', 'highlights', 'temperature', 'tint'] as const;

/** The photo's Camera RAW step, if it has one. */
export const rawStep = (
  photo: Pick<PhotoDocument, 'steps'>,
): Step | undefined => photo.steps.find((step) => step.toolId === RAW_TOOL);

/**
 * The photo developed from its camera data with `settings`: its Camera RAW
 * step changed, or (given `linear`, the camera data's asset) a new one
 * first of all. The step's id; null when there is nothing to do.
 */
export function developRawEdit(
  photo: PhotoDocument,
  linear: string | null,
  settings: RawSettings,
): Edit<string> | null {
  const given = KEYS.filter((key) => settings[key] !== undefined).map(
    (key): [string, unknown] => [`layer.${key}`, settings[key]],
  );
  // A slider that adds the step on its first move: one drag, one undo.
  const live = given.length
    ? { key: `raw:${given.map(([path]) => path).join(',')}`, live: true }
    : {};
  const step = rawStep(photo);
  if (step) {
    const edits = linear
      ? [...given, ['layer.linear', linear] as [string, unknown]]
      : given;
    const changed = edits.length ? editStepProps(photo, step.id, edits) : null;
    return (
      changed && { ...changed, ...live, label: 'Camera RAW', result: step.id }
    );
  }
  const tool = getTool(RAW_TOOL);
  if (!linear || !tool) return null;
  const values = Object.fromEntries([
    ['linear', linear],
    ...KEYS.filter((key) => settings[key] !== undefined).map((key) => [
      key,
      settings[key],
    ]),
  ]);
  const added = toolStep(tool, values, []);
  return {
    label: 'Camera RAW',
    steps: [added, ...photo.steps],
    selection: photo.selection,
    ...live,
    result: added.id,
  };
}

/**
 * Camera RAW as the window does it: the camera data read from the photo's
 * RAW file the first time (the window's `cameraData`), then the edit.
 */
export async function cameraRawFlow(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'cameraData'>,
  settings: RawSettings,
): Promise<Flow<string>> {
  if (rawStep(photo)) {
    return { make: (now) => developRawEdit(now, null, settings), assets: [] };
  }
  const linear = (await ports.cameraData?.()) ?? null;
  if (!linear) return { problem: 'not-raw' };
  // First of all the steps whatever was done meanwhile: a crop or a turn
  // starts from it. The window keeps the camera data itself.
  return { make: (now) => developRawEdit(now, linear, settings), assets: [] };
}
