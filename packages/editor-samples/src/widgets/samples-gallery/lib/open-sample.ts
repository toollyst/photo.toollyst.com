import {
  createPhoto,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import type { PresetDefinition } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { sampleImage } from './sample-image';

/**
 * Opens the sample photo, or the example photo at `source`, as a tab with the
 * preset applied, to see and change its steps. In Quick (`quick`) it wears
 * the preset as its Quick recipe, so the pinned settings show.
 */
export async function openSample(
  preset: PresetDefinition,
  source?: string,
  { quick = false } = {},
) {
  let photo: Photo;
  try {
    const blob = source
      ? await (await fetch(source)).blob()
      : await sampleImage();
    ({ photo } = await createPhoto(blob, `sample-${preset.id}.jpg`));
  } catch {
    toast.add({
      type: 'error',
      title: translate('Couldn’t open the sample'),
      description: translate('Check your connection and try again.'),
    });
    return;
  }
  const store = usePhotoStore.getState();
  // Not `open`: a tool page's pending tool is for the visitor's own photo.
  store.addPhotos([photo], { open: false });
  store.openPhoto(photo.id);
  store.applySteps(photo.id, preset.steps, `Apply ${preset.name}`, {
    group: {
      name: preset.name,
      presetId: preset.id,
      ...(quick ? { quick } : {}),
    },
  });
}
