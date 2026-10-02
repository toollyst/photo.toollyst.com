import { create } from 'zustand';

/** The photo being renamed, or null while the dialog is closed. */
export const useRenamePhotoStore = create<{
  photoId: string | null;
  setPhotoId: (photoId: string | null) => void;
}>()((set) => ({
  photoId: null,
  setPhotoId: (photoId) => set({ photoId }),
}));

export const renamePhoto = (photoId: string) =>
  useRenamePhotoStore.getState().setPhotoId(photoId);
