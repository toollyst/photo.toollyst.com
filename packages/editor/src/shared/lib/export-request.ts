import { create } from 'zustand';

/**
 * Asks the screen's Export to open for a photo, from somewhere that isn't
 * that screen (the leave guard's Export…). The screen that draws Export
 * opens it and clears the request.
 */
export const useExportRequest = create<{ photoId: string | null }>()(() => ({
  photoId: null,
}));

export const requestExport = (photoId: string) =>
  useExportRequest.setState({ photoId });
