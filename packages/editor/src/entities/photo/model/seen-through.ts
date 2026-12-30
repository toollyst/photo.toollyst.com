import { create } from 'zustand';

/**
 * What a photo is seen through on the stage, by photo: a color view's asset
 * the render worker has (`colorViewAsset`: as it prints, its plates). The
 * photo, its files and what is measured of it know nothing of it.
 */
export const useSeenThrough = create<Record<string, string | undefined>>(
  () => ({}),
);
