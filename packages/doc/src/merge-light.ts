import type { CameraShot, FormValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, toolStep } from './edit';
import { updateStepValues } from './edits';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts } from './flows';
import type { OtherPhotos } from './loops';
import { developRawEdit, rawStep } from './photo/raw';
import { isStepOn, stepZone } from './read';

/*
 * Merge photos' "HDR (keeps the light)": what a merge that puts the light
 * of a bracket back together needs besides its settings. A photo opened
 * from a camera RAW file is merged from the camera's data (the picture it
 * opened as was already brought up and rolled off below white), so each
 * RAW's is read as it joins the merge, and the photo itself, when it is a
 * RAW, is developed by its Camera RAW step, past white while the merge is
 * on (`keepsLight`, which `jobOf` hands to both). One edit, one undo.
 */

export const STACK_TOOL = 'layer:stack';

/** The mode of Merge photos that keeps the light past white. */
const LIGHT = 'light';

/** Whether a step's values merge the light of other shots. */
const mergesLight = (toolId: string, values: FormValues) =>
  toolId === STACK_TOOL && values.mode === LIGHT;

/** Whether the photo has a merge on that keeps the light past white. */
export const keepsLight = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): boolean =>
  photo.steps.some(
    (step) =>
      mergesLight(step.toolId, step.values) &&
      photosOf(step.values).length > 0 &&
      isStepOn(photo, step),
  );

const photosOf = (values: FormValues): string[] =>
  Array.isArray(values.photos) ? (values.photos as string[]) : [];

const camerasOf = (values: FormValues): CameraShot[] =>
  Array.isArray(values.cameras) ? (values.cameras as CameraShot[]) : [];

/**
 * Whether setting a step (`step`; null: a new one) to `values` has to go
 * through `mergeLightFlow`: it merges light, and its shots or its mode are
 * new. Any other setting is a plain edit.
 */
export const needsLight = (
  toolId: string,
  step: Step | null,
  values: FormValues,
): boolean =>
  mergesLight(toolId, values) &&
  (!step ||
    step.values.mode !== LIGHT ||
    JSON.stringify(photosOf(step.values)) !== JSON.stringify(photosOf(values)));

/** The merge put on the photo under its other layers, so they work on the light merged. */
function lowest(
  photo: PhotoDocument,
  values: FormValues,
  others: OtherPhotos,
): Edit<string> | null {
  const tool = getTool(STACK_TOOL);
  if (!tool) return null;
  const step = toolStep(tool, values, others);
  const first = photo.steps.findIndex((each) => stepZone(each) !== 'canvas');
  const at = first < 0 ? photo.steps.length : first;
  return {
    label: `Add ${tool.name}`,
    steps: [...photo.steps.slice(0, at), step, ...photo.steps.slice(at)],
    selection: { kind: 'step', stepId: step.id },
    result: step.id,
  };
}

/**
 * The photo merged with other shots by their light: a new Merge photos
 * layer under the others, or `stepId` set to `values` (all of them), the
 * camera data of each RAW read where the step hasn't it yet, and of the
 * photo itself into its Camera RAW step. The step's id. A RAW that can't
 * be read again (`raw-gone`) changes nothing.
 */
export async function mergeLightFlow(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'cameraData' | 'forget'>,
  {
    stepId = null,
    values,
    others = [],
    add = lowest,
  }: {
    stepId?: string | null;
    values: FormValues;
    /** The other open photos, for a new merge that names none. */
    others?: OtherPhotos;
    /** Puts a new step on elsewhere than under the other layers. */
    add?: typeof lowest;
  },
): Promise<Flow<string>> {
  const tool = getTool(STACK_TOOL);
  const step = photo.steps.find((each) => each.id === stepId);
  if (!tool || (stepId && !step)) return { problem: 'nothing' };
  const all = step ? values : toolStep(tool, values, others).values;
  const photos = photosOf(all);
  const read: string[] = [];
  const known = new Map(
    [...camerasOf(step?.values ?? {}), ...camerasOf(all)].map((each) => [
      each.photo,
      each.data,
    ]),
  );
  /** A photo's camera data kept as an asset, null when it was no RAW. */
  const cameraOf = async (id: string) => {
    const data = (await ports.cameraData?.(id)) ?? null;
    if (data) read.push(data);
    return data;
  };
  let reading: string | null = null;
  let own: string | null = null;
  const cameras: CameraShot[] = [];
  try {
    if (photos.length && !rawStep(photo)) own = await cameraOf('');
    // One after another: each is a whole file decoded.
    for (const id of new Set(photos)) {
      reading = id;
      const data = known.get(id) ?? (await cameraOf(id));
      if (data) cameras.push({ photo: id, data });
    }
  } catch {
    ports.forget?.(read);
    return { problem: 'raw-gone', photo: reading };
  }
  const full = { ...all, cameras };
  return guarded(
    photo,
    { steps: step ? [step.id] : [], also: (now) => rawStep(now)?.id ?? null },
    (now, open) => {
      // The photo developed from its own data first, then the merge on it.
      const developed = own ? developRawEdit(now, own, {}) : null;
      const from = developed ? { ...now, steps: developed.steps } : now;
      if (!step) return add(from, full, open);
      const set = updateStepValues(from, step.id, full);
      return set && { ...set, result: step.id };
    },
    read,
  );
}
