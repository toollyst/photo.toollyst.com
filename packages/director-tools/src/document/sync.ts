// Keeping several photos alike, as Lightroom's Settings menu does, beyond
// copying settings once: their exposures matched to one's brightness, and
// Auto Sync, which carries each change to one photo onto others while it is
// on. copy_to_all_photos does them (its `action`), so the methods' list
// stays short.

import type { JsonObject, ToolContext, ToolResult } from '@photo/director-mcp';
import {
  type AutoSync,
  isFlowProblem,
  matchExposureFlow,
  photoLight,
  type SyncPart,
} from '@photo/doc';

import type { AutoSyncing, Editing, PhotoView, WindowPorts } from './deps';
import type { HandOver } from './hand-over';
import { photoOf } from './target';

/** What `copy_to_all_photos` does: copy (the default), or keep photos alike. */
export const SYNC_ACTIONS = [
  'copy',
  'match_exposures',
  'auto_sync_on',
  'auto_sync_off',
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
 * Match Total Exposures: each of `targets`' exposure (Adjust's) set so it
 * comes out as bright as `photo`, measured as the window draws them; each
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
      throw new Error(`Photo ${id} shows nothing to measure.`);
    }
    const { from, exposure, off } = ready.matched;
    results.push({
      photoId: id,
      exposure,
      was: from,
      // Stops it is still off: Adjust's range ran out.
      ...(off ? { off } : {}),
      ...takenOf(await edit(context, id, ready.make)),
    });
  }
  return results;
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
