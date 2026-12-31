// Where photos were taken, kept from a caller the person keeps it from
// (Settings › AI, per agent; RT-172). One place: the library and Recent are
// read through `placesFor`, so every tool reading them sees no place, and
// a rule that finds photos by place is refused rather than answered.
// Files handed to a caller are the window's: it leaves the place out there.

import type { ToolContext } from '@photo/director-mcp';
import type { FileMetadata, PhotoFilter, PhotoInfo } from '@photo/doc';

import type { Library, PlaceSharing, RecentWorks } from './deps';

/** What a caller the place is kept from is told when it asks by place. */
export const PLACE_KEPT =
  'Where photos were taken is kept from you: the person turned it off in Settings › AI.';

const withoutPlace = ({ location: _, ...info }: PhotoInfo): PhotoInfo => info;

const fileWithoutPlace = (file: FileMetadata | null) => {
  if (!file) return file;
  // The clock there says about where, too.
  const { gps: _, zone: __, ...rest } = file;
  return rest;
};

/**
 * The library and Recent as `context`'s caller may read them: with no
 * place in what is said about a photo or what its file says, when the
 * person keeps it from that caller.
 */
export function placesFor<D extends Library & RecentWorks & PlaceSharing>(
  deps: D,
): D {
  // The rest is the window's as it is at each call (not a copy of it now).
  const read: Pick<D, 'recentWorks' | 'metadata'> = {
    async recentWorks(context) {
      const works = await deps.recentWorks(context);
      if (deps.sharesLocation(context)) return works;
      return works.map((work) => ({
        ...work,
        info: withoutPlace(work.info),
        file: fileWithoutPlace(work.file),
      }));
    },
    async metadata(context, id) {
      const found = await deps.metadata(context, id);
      if (!found || deps.sharesLocation(context)) return found;
      return {
        ...found,
        info: withoutPlace(found.info),
        file: fileWithoutPlace(found.file),
      };
    },
  };
  return Object.assign(Object.create(deps) as D, read);
}

/** Whether a filter finds photos by where they were taken. */
export const byPlace = (filter: PhotoFilter | null | undefined) =>
  filter?.located !== undefined || filter?.near !== undefined;

/** A filter without its rules by place. */
export function placeRulesOut(filter: PhotoFilter): PhotoFilter {
  const { located: _, near: __, ...rest } = filter;
  return rest;
}

/** Refuses a filter by place for a caller the place is kept from. */
export function placeRulesAllowed(
  deps: PlaceSharing,
  context: ToolContext,
  filter: PhotoFilter | null | undefined,
) {
  if (byPlace(filter) && !deps.sharesLocation(context)) {
    throw new Error(`${PLACE_KEPT} Leave out located and near.`);
  }
}
