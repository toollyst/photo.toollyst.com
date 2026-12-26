import {
  type AreaAim,
  type AreaUses,
  areaAsMade,
  areaBox,
  areaJob,
  areaUses,
} from '@photo/doc';
import { type Area, type Rect, sameData } from '@photo/engine';

import {
  layerFrame,
  type Photo,
  photoPorts,
  pictureAspect,
  usePhotoStore,
} from '../../../entities/photo';
import {
  type HeldMask,
  maskKey,
  type Undrawn,
  useHeldMasks,
  useUndrawn,
} from './masks';
import { pushBetween } from './pushed';

/*
 * What is done with a selection, and on what (`areaUses`), for a photo on
 * the screen: the line that says so, the buttons, the Delete key and the Add
 * sheet read it here, so what they say is what they do.
 */

/** Whether two selections are one: but for what was put in under it since. */
export const isSameSelection = (a: Area, b: Area) =>
  a === b || sameData(areaAsMade(a), areaAsMade(b));

/**
 * The box round what a photo has selected, 0–1 of its picture: of shapes, at
 * once; of what a look at the picture finds, as the mask on the screen
 * (`held`) tells. Undefined while that is drawn; null for nothing there.
 */
function boxNow(
  photo: Photo,
  held: HeldMask | undefined,
  undrawn: Undrawn | undefined,
): Rect | null | undefined {
  const { area } = photo;
  if (!area) return null;
  const told = areaBox(area, layerFrame(photo));
  if (told !== undefined) return told;
  if (undrawn?.area === area) return null;
  if (!held) return undefined;
  const by =
    pushBetween(held.area, area) ??
    (isSameSelection(held.area, area) ? { x: 0, y: 0 } : null);
  if (!by) return undefined;
  const { width, height, bounds } = held.mask;
  return (
    bounds && {
      x: (bounds.x + by.x) / width,
      y: (bounds.y + by.y) / height,
      width: bounds.width / width,
      height: bounds.height / height,
    }
  );
}

/** `boxNow` for a press: once it is known, of what was selected when it was pressed, whatever is by then. */
async function boxOf(photo: Photo): Promise<Rect | null> {
  const key = maskKey(photo.id, 'photo');
  const boxAt = (at: Photo) =>
    boxNow(at, useHeldMasks.getState()[key], useUndrawn.getState()[key]);
  const now = boxAt(photo);
  if (now !== undefined) return now;
  const seen = await new Promise<Rect | null | undefined>((resolve) => {
    const look = () => {
      const latest = usePhotoStore.getState().photos[photo.id];
      const same =
        !!latest?.area &&
        !!photo.area &&
        isSameSelection(latest.area, photo.area);
      const box = same ? boxAt(latest) : undefined;
      if (same && box === undefined) return;
      for (const stop of stops) stop();
      resolve(box);
    };
    const stops = [usePhotoStore, useHeldMasks, useUndrawn].map((store) =>
      store.subscribe(look),
    );
    look();
  });
  if (seen !== undefined) return seen;
  // Something else is selected by now: its own mask is asked for.
  const job = areaJob(photo);
  return job && photoPorts(photo.id).areaBounds(job);
}

/** What the uses are asked with: what they are aimed at, and whether there is no photo under the layers. */
export type AimedAt = { aim: AreaAim; blank: boolean };

const usesFor = (photo: Photo, box: Rect | null, at: AimedAt): AreaUses =>
  areaUses(photo, { box, frame: layerFrame(photo), pictureAspect, ...at });

/** What is done with what a photo has selected, and on what; null while what is selected is still drawn. */
export function useAreaUses(photo: Photo, at: AimedAt): AreaUses | null {
  const key = maskKey(photo.id, 'photo');
  const box = boxNow(
    photo,
    useHeldMasks((s) => s[key]),
    useUndrawn((s) => s[key]),
  );
  return box === undefined ? null : usesFor(photo, box, at);
}

/** The same for a press: once it is known. */
export const areaUsesOf = async (photo: Photo, at: AimedAt) =>
  usesFor(photo, await boxOf(photo), at);
