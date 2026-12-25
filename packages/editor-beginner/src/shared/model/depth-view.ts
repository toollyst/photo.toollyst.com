import type { BlurDepth } from '@photo/editor';
import type { DepthFocus } from '@photo/engine';
import { create } from 'zustand';

/**
 * How far things are, shown over the photo for the blur by depth that is
 * selected: while its button has it on, while a hand is on what is in
 * focus, and from a pick until the picture it makes is there. This visit's,
 * and no part of the document.
 */
type DepthView = {
  /** The blur its button turned it on for. */
  on: string | null;
  /** The blur selected, and what is known of its depths; null: none is. */
  of: { stepId: string; depth: BlurDepth } | null;
  /** What a hand makes of what is in focus, not the layer's yet. */
  held: DepthFocus | null;
  /** The blur that was focused, its picture still on its way; counted, one pick after another. */
  picked: { stepId: string; turn: number } | null;
};

export const useDepthView = create<DepthView>(() => ({
  on: null,
  of: null,
  held: null,
  picked: null,
}));

export const toggleDepthView = (stepId: string) =>
  useDepthView.setState(({ on }) => ({ on: on === stepId ? null : stepId }));

/** What is known of a blur's depths, while it is the one selected. */
export const useDepthOf = (stepId: string): BlurDepth | null =>
  useDepthView(({ of }) => (of?.stepId === stepId ? of.depth : null));
