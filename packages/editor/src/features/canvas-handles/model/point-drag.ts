import { create } from 'zustand';

/**
 * Whether a place is being dragged on the photo: what floats over the
 * photo gets out of its way for as long as it is.
 */
export const usePointDrag = create<{ dragging: boolean }>(() => ({
  dragging: false,
}));
