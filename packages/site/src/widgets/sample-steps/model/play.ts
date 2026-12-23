/** Said when Play is pressed: the steps play from the first. */
const plays = new EventTarget();

export const playSteps = () => plays.dispatchEvent(new Event('play'));

/** Hear Play; returns how to stop hearing it. */
export function onPlay(then: () => void): () => void {
  plays.addEventListener('play', then);
  return () => plays.removeEventListener('play', then);
}
