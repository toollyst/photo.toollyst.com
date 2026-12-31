import { create } from 'zustand';

/**
 * How often something was tried on the photo's light and color while a
 * layer they are on is hidden or locked: the panel's line that says so
 * draws the eye again (it is there all the while).
 */
export const useHeldTries = create<{ tries: number }>(() => ({ tries: 0 }));

export const triedHeld = () =>
  useHeldTries.setState(({ tries }) => ({ tries: tries + 1 }));
