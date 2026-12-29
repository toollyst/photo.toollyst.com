/** How long work goes on before the hand has its turn, in ms. */
const SLICE = 8;

/** Lets what waits (a key, a frame) go first. */
const breath = (): Promise<void> => {
  const { scheduler } = globalThis as {
    scheduler?: { yield?: () => Promise<void> };
  };
  return (
    scheduler?.yield?.() ?? new Promise((resolve) => setTimeout(resolve, 0))
  );
};

/** Goes through work that may stop on its way, a little at a time: the window never waits for it. */
export async function inSlices<T>(work: Generator<void, T>): Promise<T> {
  let until = performance.now() + SLICE;
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
    if (performance.now() < until) continue;
    await breath();
    until = performance.now() + SLICE;
  }
}
