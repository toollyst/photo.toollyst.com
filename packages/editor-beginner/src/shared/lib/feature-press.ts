import {
  type FeatureId,
  pickPicture,
  pressFeature,
  usePhotoStore,
} from '@photo/editor';

import { openView } from '../model/stage/opened-view';
import { featureFormOf } from './feature-forms';

/** What a feature's press does here, where it isn't running it: its own screen or tool opens. */
export type FeaturePress = (photoId: string) => unknown;

let own: Partial<Record<FeatureId, FeaturePress>> = {};

/** Sets those features' presses that are not simply run (`registerFeatureForms` has the ones that ask for something). */
export function registerFeaturePresses(
  presses: Partial<Record<FeatureId, FeaturePress>>,
) {
  own = presses;
}

export const hasOwnPress = (id: string) => id in own;

/** A feature pressed by name, wherever its name stands: it is done, or what it asks for opens. */
export async function pressFeatureNamed(photoId: string, id: FeatureId) {
  if (featureFormOf(id)) return openView(photoId, id);
  const press = own[id];
  if (press) {
    await press(photoId);
    return;
  }
  if (id === 'replace-contents') {
    const file = await pickPicture();
    if (file) await pressFeature(photoId, id, { file });
    return;
  }
  // Kept, it is seen among the others, to be named.
  if (id === 'save-selection') {
    if (await pressFeature(photoId, id)) openView(photoId, 'saved-selections');
    return;
  }
  if (id === 'match-exposure') {
    const to = usePhotoStore
      .getState()
      .tabs.filter((other) => other !== photoId);
    await pressFeature(photoId, id, { to });
    return;
  }
  await pressFeature(photoId, id);
}
