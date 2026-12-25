import { create } from 'zustand';

import type { Drawing } from '../../../entities/photo';

/**
 * How the picture of each photo's proposal is being drawn, by photo id: what
 * it is doing, and how far a long layer in it is. Said where the photo's
 * own is (the stage), the way to stop it being to discard the proposal.
 */
export const useProposalDrawing = create<Record<string, Drawing>>(() => ({}));

export function noteDrawing(photoId: string, now: Drawing | null) {
  const { [photoId]: last, ...rest } = useProposalDrawing.getState();
  if (now) useProposalDrawing.setState({ [photoId]: now });
  else if (last) useProposalDrawing.setState(rest, true);
}
