import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { projectFile, usePhotoStore } from '../../../entities/photo';
import { documents } from '../../../shared/platform';
import { makingFromHistory } from '../lib/from-history';

type MakingStore = {
  /** What the person asked an agent for, per photo, in their words. */
  asked: Record<string, string>;
};

/** This window's only: a request is kept with a sample when it's saved. */
export const useMakingStore = create<MakingStore>(() => ({ asked: {} }));

/** Keeps what the person asked an agent to do with the photo. */
export function noteAsked(photoId: string, asked: string) {
  const text = asked.trim();
  if (!text) return;
  useMakingStore.setState((state) => ({
    asked: { ...state.asked, [photoId]: text },
  }));
}

/** How the photo was made so far, from its undo history. */
export function makingOf(photoId: string) {
  const entries = usePhotoStore.getState().undoStack[photoId] ?? [];
  return makingFromHistory(entries, useMakingStore.getState().asked[photoId]);
}

/**
 * The photo as a sample: its project file, keeping how it was made so
 * people can watch it again. Throws when nothing was done to it yet.
 */
export async function sampleFile(photoId: string) {
  const making = makingOf(photoId);
  if (!making) throw new Error('Nothing was done to this photo yet.');
  return projectFile(photoId, { making });
}

/**
 * Lab (the desktop app's File › Save as Sample…, for making the samples on
 * the assets CDN): saves the photo as a sample where the person picks. In
 * English only, as the desktop app is.
 */
export async function saveSample(photoId: string) {
  try {
    const { blob, name } = await sampleFile(photoId);
    const place = await documents().saveAs(blob, name);
    if (place)
      toast.add({
        type: 'success',
        title: 'Sample saved',
        description: place.name,
      });
  } catch (error) {
    toast.add({
      type: 'error',
      title: 'Couldn’t save the sample',
      description: error instanceof Error ? error.message : 'Try again.',
    });
  }
}
