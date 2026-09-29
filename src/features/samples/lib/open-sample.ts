import type { PresetDefinition } from '@photo/engine';

import { createPhoto, usePhotoStore } from '@/src/entities/photo';

import { sampleImage } from './sample-image';

/** Opens the sample photo as a tab with the preset applied, to see and change its steps. */
export async function openSample(preset: PresetDefinition) {
  const photo = await createPhoto(
    await sampleImage(),
    `sample-${preset.id}.jpg`,
  );
  const store = usePhotoStore.getState();
  // Not `open`: a tool page's pending tool is for the visitor's own photo.
  store.addPhotos([photo], { open: false });
  store.openPhoto(photo.id);
  store.applySteps(photo.id, preset.steps, `Apply ${preset.name}`, {
    group: { name: preset.name, presetId: preset.id },
  });
}
