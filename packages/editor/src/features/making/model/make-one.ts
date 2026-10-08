/**
 * What "Make one with my photo" does on a sample made with AI, set by the
 * distribution: the desktop app starts with the AI, the web points to the
 * Mac app. Returns a function that stops handling it.
 */
let makeOne: (() => void) | null = null;

export function handleMakeOne(handler: () => void) {
  makeOne = handler;
  return () => {
    if (makeOne === handler) makeOne = null;
  };
}

/** Whether a sample may offer "Make one with my photo". */
export const canMakeOne = () => makeOne !== null;

export const makeOneWithMyPhoto = () => makeOne?.();
