import { usePhotoStore } from '@photo/editor';

import { endLooks } from '../stage/looks';

/*
 * What the grids to pick from (LUTs, profiles) have in common as the tools
 * they are: where the focus goes back to, and that nothing is looked at any
 * more once they are put down.
 */

/** The tool the photo's profile is picked with. */
export const PROFILE_BROWSER = 'profiles';

/** The attribute of the button that opens a grid: the grid's tool. */
export const OPENS = 'data-opens';

/** A grid was put down: nothing more is looked at, and the focus that went with it is on what opened it. */
export function leaveGrid(photoId: string, tool: string) {
  endLooks(photoId);
  if (!document.activeElement?.closest('[data-column]')) return;
  // Once the values are back in its place.
  requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return;
    const back =
      document.querySelector<HTMLElement>(`[${OPENS}="${tool}"]`) ??
      document.querySelector<HTMLElement>('[data-column] button');
    back?.focus({ preventScroll: false });
  });
}

/** The selection of a photo, to tell another from it. */
export const selectionOn = (photoId: string): string | undefined =>
  JSON.stringify(usePhotoStore.getState().photos[photoId]?.selection);
