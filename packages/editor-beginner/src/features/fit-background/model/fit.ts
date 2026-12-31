import {
  type FitKind,
  fitToBackground,
  isStepLocked,
  layerToFit,
  ownStepOf,
  type PhotoDocument,
  setFit,
} from '@photo/doc';
import { msg, translate, usePhotoStore } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { triedHeld } from '../../../shared/model/tools/held';

/** What each of the five is called here, by what it does to the picture. */
export const FIT_NAMES: Record<FitKind, string> = {
  harmonize: msg('Colors and light'),
  'match-focus': msg('Focus'),
  'match-grain': msg('Grain'),
  'light-wrap': msg('Light round the edge'),
  'cast-shadow': msg('Shadow on the ground'),
};

/** What of each is set here; the rest is in its own layer. */
export const FIT_FIELDS: Record<FitKind, readonly string[]> = {
  harmonize: ['strength', 'brightness', 'saturation'],
  'match-focus': ['amount'],
  'match-grain': ['amount'],
  'light-wrap': ['amount', 'width'],
  'cast-shadow': ['darkness', 'softness', 'fade', 'color'],
};

const isHeld = (photo: PhotoDocument, layerId: string) => {
  const board = ownStepOf(photo, layerId);
  return !!board && isStepLocked(photo, board);
};

const photoOf = (photoId: string) => usePhotoStore.getState().photos[photoId];

export function turnFit(
  photoId: string,
  layerId: string,
  kind: FitKind,
  on: boolean,
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  if (isHeld(photo, layerId)) return triedHeld();
  usePhotoStore
    .getState()
    .edit(photoId, (now) => setFit(now, layerId, kind, on));
}

export function fitAll(photoId: string, layerId: string) {
  const photo = photoOf(photoId);
  if (!photo) return;
  if (isHeld(photo, layerId)) return triedHeld();
  usePhotoStore
    .getState()
    .edit(photoId, (now) => fitToBackground(now, layerId));
}

/** One of them asked for by its name: turned on, on the picture selected; or what it needs first. */
export function showFits(photoId: string, kind: FitKind) {
  const photo = photoOf(photoId);
  const layerId = photo && layerToFit(photo);
  if (!layerId) {
    toast.add({
      type: 'info',
      title: translate('Select a picture first.'),
    });
    return;
  }
  turnFit(photoId, layerId, kind, true);
}
