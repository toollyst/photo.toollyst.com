// Keeping several photos alike, as Lightroom's Settings menu does, beyond
// copying settings once: their exposures matched to one's brightness, and
// Auto Sync, which carries each change to one photo onto others while it is
// on, and each photo's lens profile. copy_to_all_photos does them (its
// `action`), so the methods' list stays short.

import type { JsonObject, ToolContext, ToolResult } from '@photo/director-mcp';
import {
  AUTO_PARTS,
  type AutoPart,
  type AutoSync,
  autoSettingsFlow,
  developOn,
  type FlowProblem,
  foundBy,
  isFlowProblem,
  matchExposureFlow,
  NUDGE_KEYS,
  type Nudges,
  nudged,
  type Prepared,
  photoLight,
  type SyncPart,
  setFlatField,
  setLensProfile,
} from '@photo/doc';
import type { LensProfile } from '@photo/engine';

import type {
  AutoSyncing,
  Editing,
  LensProfiles,
  PhotoView,
  WindowPorts,
  WorkSyncing,
} from './deps';
import { CHANGED_MEANWHILE, type HandOver } from './hand-over';
import { heldSaid } from './held';
import { photoOf } from './target';

/** What `copy_to_all_photos` does: copy (the default), or keep photos alike. */
export const SYNC_ACTIONS = [
  'copy',
  'match_exposures',
  'auto',
  'nudge',
  'auto_sync_on',
  'auto_sync_off',
  'list_presets',
  'save_preset',
  'apply_preset',
  'remove_preset',
  'lens_profile',
  'lens_off',
  'white_paper',
  'find_lens',
  'add_lens',
  'remove_lens',
] as const;

/** Auto Sync as the agent reads it. */
export const autoSyncSaid = (sync: AutoSync | null): JsonObject | null =>
  sync && {
    from: sync.from,
    to: sync.to ?? null,
    only: sync.parts ?? null,
  };

/** Whether a photo took an edit, and how. */
export const takenOf = (result: ToolResult) => {
  const { changed, proposed } = (result.structuredContent ?? {}) as JsonObject;
  return { changed: changed ?? false, proposed: proposed ?? false };
};

/**
 * Match Total Exposures: each of `targets`' exposure (Adjust's, a RAW's on
 * its camera data) set so it comes out as bright as `photo`, measured as the window draws them; each
 * its own change. What each got.
 */
export async function matchExposures(
  deps: Editing & WindowPorts,
  edit: HandOver,
  context: ToolContext,
  photo: PhotoView,
  targets: string[],
): Promise<JsonObject[]> {
  const light = await photoLight(photo.document, deps.ports(context, photo.id));
  if (light === null) {
    throw new Error(`Photo ${photo.id} shows nothing to match to.`);
  }
  const results: JsonObject[] = [];
  for (const id of targets) {
    const { photo: target } = photoOf(deps, context, id);
    const ready = await matchExposureFlow(
      target.document,
      light,
      deps.ports(context, id),
    );
    if (isFlowProblem(ready)) {
      results.push({ photoId: id, skipped: skippedFor(ready) });
      continue;
    }
    if (changedMeanwhile(deps, context, id, ready)) {
      results.push({ photoId: id, skipped: CHANGED_MEANWHILE });
      continue;
    }
    const { from, exposure, stops, off } = ready.matched;
    results.push({
      photoId: id,
      exposure,
      was: from,
      ...(stops ? { exposureIn: STOPS } : {}),
      // Stops it is still off: Adjust's range ran out.
      ...(off ? { off } : {}),
      ...takenOf(await edit(context, id, ready.make)),
    });
  }
  return measured(results);
}

/** What a photo with nothing drawn (all clear) is left out with. */
const NOTHING_TO_MEASURE = 'It shows nothing to measure.';

const skippedFor = (problem: FlowProblem) =>
  problem.problem === 'held' ? heldSaid(problem.held) : NOTHING_TO_MEASURE;

/** How a RAW's exposure is said: not Adjust's −100–100. */
const STOPS = 'stops of its camera data (layer:raw)';

/**
 * Whether photo `id`'s settings, as measured for `ready`, changed while
 * the window drew it: that photo is left out, the rest go on.
 */
const changedMeanwhile = (
  deps: Editing,
  context: ToolContext,
  id: string,
  ready: Prepared<unknown>,
) => ready.still?.(photoOf(deps, context, id).photo.document) === false;

/**
 * What each photo got, those left out among them; an error when every one
 * showed nothing, so a clear canvas open beside them never stops the rest.
 */
function measured(results: JsonObject[]): JsonObject[] {
  const [first] = results;
  if (
    first &&
    results.every((result) => result.skipped === NOTHING_TO_MEASURE)
  ) {
    throw new Error(
      results.length === 1
        ? `Photo ${first.photoId} shows nothing to measure.`
        : 'None of these photos shows anything to measure.',
    );
  }
  return results;
}

/**
 * Lightroom's Auto on each of `photoIds`, measured on its own picture:
 * white balance and tone (`only` those of them) where its own values are,
 * each its own change. What each got.
 */
export async function autoSettings(
  deps: Editing & WindowPorts,
  edit: HandOver,
  context: ToolContext,
  photoIds: string[],
  only: readonly SyncPart[] | null,
): Promise<JsonObject[]> {
  const parts = only?.filter((part): part is AutoPart =>
    (AUTO_PARTS as readonly string[]).includes(part),
  );
  if (only && !parts?.length) {
    throw new Error('Auto sets white-balance and tone: say one of them.');
  }
  const results: JsonObject[] = [];
  for (const id of photoIds) {
    const ready = await autoSettingsFlow(
      photoOf(deps, context, id).photo.document,
      deps.ports(context, id),
      parts,
    );
    if (isFlowProblem(ready)) {
      results.push({ photoId: id, skipped: skippedFor(ready) });
      continue;
    }
    if (changedMeanwhile(deps, context, id, ready)) {
      results.push({ photoId: id, skipped: CHANGED_MEANWHILE });
      continue;
    }
    results.push({
      photoId: id,
      set: ready.values,
      ...(ready.raw && ready.values.exposure !== undefined
        ? { exposureIn: STOPS }
        : {}),
      ...takenOf(await edit(context, id, ready.make)),
    });
  }
  return measured(results);
}

/**
 * Values moved by so much from where each photo has them (Lightroom's Quick
 * Develop): open photos as an edit each, works in Recent at once.
 */
export async function nudgePhotos(
  deps: Editing & WindowPorts & WorkSyncing,
  edit: HandOver,
  context: ToolContext,
  ids: string[],
  by: Nudges | null,
): Promise<JsonObject> {
  if (!by || !Object.values(by).some(Boolean)) {
    throw new Error(
      `Say how far in by: { ${NUDGE_KEYS.join(', ')} }, exposure in stops.`,
    );
  }
  const { photos } = deps.photos(context);
  const open = ids.filter((id) => photos.some((photo) => photo.id === id));
  const kept = ids.filter((id) => !open.includes(id));
  if (kept.length && !context.caller.scopes.includes('write')) {
    throw new Error(
      'Works in Recent are changed at once: it takes permission to make changes directly.',
    );
  }
  const results: JsonObject[] = [];
  for (const id of open) {
    const { photo } = photoOf(deps, context, id);
    const on = await developOn(photo.document, deps.ports(context, id));
    const made = await edit(context, id, (now) => {
      const next = nudged(now, by, on);
      return next === now
        ? null
        : {
            label: 'Changed a little',
            steps: next.steps,
            groups: next.groups,
            selection: now.selection,
            result: undefined,
          };
    });
    results.push({ photoId: id, ...takenOf(made) });
  }
  const works = kept.length
    ? await deps.nudgeWorks(context, kept, by)
    : { changed: [], missing: [] };
  return {
    photos: results,
    ...(kept.length
      ? {
          works: kept
            .filter((id) => !works.missing.includes(id))
            .map((id) => ({
              workId: id,
              changed: works.changed.includes(id),
            })),
        }
      : {}),
    ...(works.missing.length ? { missing: works.missing } : {}),
  };
}

/**
 * Auto Sync on from `photo` to `to` (every other open photo when null), of
 * the parts given (layers never). It makes changes on photos as they come,
 * so it takes permission to change them directly.
 */
export function startAutoSync(
  deps: AutoSyncing,
  context: ToolContext,
  photo: PhotoView,
  to: string[] | null,
  only: readonly SyncPart[] | null,
): JsonObject | null {
  if (!context.caller.scopes.includes('write')) {
    throw new Error(
      'Auto sync changes photos as they are edited: it takes permission to make changes directly.',
    );
  }
  const parts = only?.filter((part) => part !== 'layers');
  deps.setAutoSync(context, {
    from: photo.id,
    ...(to ? { to } : {}),
    ...(parts?.length ? { parts } : {}),
  });
  return autoSyncSaid(deps.autoSync(context));
}

/** What the agent says of a lens profile: the lens, and how much to undo. */
export type LensAsked = {
  name?: string;
  distortion?: number;
  vignetting?: number;
  /** What the camera undid is undone all the same. */
  again?: boolean;
  /** white_paper: the open photo of it, and how much of the light's and the color's unevenness is undone (%). */
  paper?: string;
  light?: number;
  color?: number;
  /** add_lens: a profile file's text. */
  file?: string;
};

/** The person's own lenses: one added from a profile file's text, or one taken off by its name. */
export async function ownLens(
  deps: LensProfiles,
  context: ToolContext,
  action: 'add_lens' | 'remove_lens',
  lens: LensAsked | null,
): Promise<JsonObject> {
  if (!context.caller.scopes.includes('propose')) {
    throw new Error(
      'Lenses are kept for every photo: that takes permission to suggest or make changes.',
    );
  }
  if (action === 'remove_lens') {
    if (!lens?.name) throw new Error('Say which lens in `lens.name`.');
    if (!(await deps.removeLens(lens.name))) {
      throw new Error(`No lens “${lens.name}” was added here.`);
    }
    return { removed: lens.name };
  }
  if (!lens?.file) {
    throw new Error('Give the .lcp file’s text in `lens.file`.');
  }
  const added = await deps.addLens(lens.file);
  if ('problem' in added) throw new Error(added.problem);
  return { added: added.lens };
}

/**
 * Lightroom's Enable Profile Corrections on each photo: its own lens's
 * profile (the one its file names, or `lens.name`), or off. Each photo is
 * its own change.
 */
export async function lensProfiles(
  deps: Editing & LensProfiles,
  edit: HandOver,
  context: ToolContext,
  photoIds: string[],
  lens: LensAsked | null,
  off: boolean,
): Promise<JsonObject[]> {
  const amounts = {
    ...(lens?.distortion != null ? { distortion: lens.distortion } : {}),
    ...(lens?.vignetting != null ? { vignetting: lens.vignetting } : {}),
  };
  const results: JsonObject[] = [];
  for (const id of photoIds) {
    if (off) {
      const result = await edit(context, id, (document, others) =>
        setLensProfile(document, null, amounts, others),
      );
      results.push({ photoId: id, ...takenOf(result) });
      continue;
    }
    const found = await deps.lensProfile(id, lens?.name);
    if ('problem' in found) {
      results.push({ photoId: id, skipped: found.problem });
      continue;
    }
    const { done, ...whole } = found.profile;
    const profile: LensProfile = lens?.again ? whole : found.profile;
    const result = await edit(context, id, (document, others) =>
      foundBy(
        setLensProfile(document, profile, amounts, others),
        lens?.name ? null : { find: 'lens', ...amounts },
      ),
    );
    results.push({
      photoId: id,
      lens: found.lens,
      ...(found.camera ? { camera: found.camera } : {}),
      ...(profile.done ? { cameraUndid: profile.done } : {}),
      ...(profile.told ? { byItsFile: profile.told } : {}),
      ...takenOf(result),
    });
  }
  return results;
}

/**
 * Lightroom's Flat-Field Correction on each photo: evened by an open photo
 * of plain white paper (`lens.paper`), or no more without one. Each photo is
 * its own change.
 */
export async function whitePapers(
  deps: Editing & LensProfiles,
  edit: HandOver,
  context: ToolContext,
  photoIds: string[],
  lens: LensAsked | null,
): Promise<JsonObject[]> {
  const amounts = {
    ...(lens?.light != null ? { light: lens.light } : {}),
    ...(lens?.color != null ? { color: lens.color } : {}),
  };
  const results: JsonObject[] = [];
  for (const id of photoIds) {
    const found = lens?.paper ? await deps.whitePaper(id, lens.paper) : null;
    if (found && 'problem' in found) {
      results.push({ photoId: id, skipped: found.problem });
      continue;
    }
    const field = found?.field ?? null;
    const result = await edit(context, id, (document, others) =>
      foundBy(
        setFlatField(document, field, amounts, { others, raw: found?.raw }),
        field && { find: 'flat', field, ...amounts },
      ),
    );
    results.push({ photoId: id, ...takenOf(result) });
  }
  return results;
}
