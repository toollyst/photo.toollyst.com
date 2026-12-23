import { create } from 'zustand';

type ImageSizeState = {
  /** The photo whose Image size is open. */
  photoId: string | null;
};

/** Image size: open over one photo, or not. A view of its own, never saved. */
export const useImageSize = create<ImageSizeState>(() => ({ photoId: null }));

/**
 * Opens Image size for a photo. The one way in: whatever offers it (the Add
 * sheet, for now) calls this.
 */
export const openImageSize = (photoId: string) =>
  useImageSize.setState({ photoId });

export const closeImageSize = () => useImageSize.setState({ photoId: null });
