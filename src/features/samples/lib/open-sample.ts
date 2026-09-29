import type { PresetDefinition } from '@photo/engine';

import { createPhoto, usePhotoStore } from '@/src/entities/photo';
import { toast } from '@/src/shared/ui/shadcn/toast';

import { sampleImage } from './sample-image';

/**
 * Opens the sample photo, or the example photo at `source`, as a tab with the
 * preset applied, to see and change its steps.
 */
export async function openSample(preset: PresetDefinition, source?: string) {
  let blob: Blob;
  try {
    blob = source ? await (await fetch(source)).blob() : await sampleImage();
  } catch {
    toast.add({
      type: 'error',
      title: 'Couldn’t open the sample',
      description: 'Check your connection and try again.',
    });
    return;
  }
  const photo = await createPhoto(blob, `sample-${preset.id}.jpg`);
  const store = usePhotoStore.getState();
  // Not `open`: a tool page's pending tool is for the visitor's own photo.
  store.addPhotos([photo], { open: false });
  store.openPhoto(photo.id);
  store.applySteps(photo.id, preset.steps, `Apply ${preset.name}`, {
    group: { name: preset.name, presetId: preset.id },
  });
}
