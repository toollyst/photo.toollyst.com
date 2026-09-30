import type { PresetStep } from '@photo/engine';

import { renderSteps } from '@/src/entities/photo';

/*
 * Where the photo is going decides the file: full size as edited, 1080 px
 * wide for Instagram, or small enough for a chat. The engine's own resize
 * and convert steps make it, from the finished output.
 */

export type SaveFor = 'original' | 'instagram' | 'small';

export const SAVE_FOR: readonly { id: SaveFor; label: string; note: string }[] =
  [
    { id: 'original', label: 'Original', note: 'Full size' },
    { id: 'instagram', label: 'Instagram', note: '1080 px' },
    { id: 'small', label: 'Small', note: 'For chats' },
  ];

const STEPS: Record<Exclude<SaveFor, 'original'>, PresetStep[]> = {
  // Instagram shows posts 1080 px wide; it never gets a bigger file.
  instagram: [
    { toolId: 'resize-image', values: { mode: 'width', width: 1080 } },
    { toolId: 'convert-image', values: { format: 'image/jpeg', quality: 90 } },
  ],
  small: [
    { toolId: 'resize-image', values: { mode: 'longest', longest: 1280 } },
    { toolId: 'convert-image', values: { format: 'image/jpeg', quality: 75 } },
  ],
};

const made = new WeakMap<Blob, Map<SaveFor, Promise<Blob>>>();
let runs = 0;

/** The file an output saves as for `saveFor`, made once per output. */
export function fileFor(output: Blob, saveFor: SaveFor): Promise<Blob> {
  if (saveFor === 'original') return Promise.resolve(output);
  let files = made.get(output);
  if (!files) {
    files = new Map();
    made.set(output, files);
  }
  let file = files.get(saveFor);
  if (!file) {
    runs += 1;
    file = renderSteps(`save-for:${runs}`, output, STEPS[saveFor]);
    files.set(saveFor, file);
    file.catch(() => files.delete(saveFor));
  }
  return file;
}
