/**
 * Does something once the page has nothing better to do, or after a second
 * at most: work that readies what may come next, not what is on the screen.
 * Returns how to drop it.
 */
export function whenQuiet(work: () => void): () => void {
  if (typeof requestIdleCallback === 'undefined') {
    const timer = setTimeout(work, 200);
    return () => clearTimeout(timer);
  }
  const idle = requestIdleCallback(work, { timeout: 1000 });
  return () => cancelIdleCallback(idle);
}
