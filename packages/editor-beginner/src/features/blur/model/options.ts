import { create } from 'zustand';

/** How the blur's tools are set, for a visit. */
type Options = {
  /** A press adds what is there to what is in focus, as ⇧ does. */
  widen: boolean;
  /** How soft the brush's edge is, %. */
  soft: number;
};

export const useBlurTools = create<Options>(() => ({ widen: false, soft: 50 }));
