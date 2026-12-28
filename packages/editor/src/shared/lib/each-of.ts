/**
 * Runs `run` on each of `items`, `atOnce` of them at a time, in their
 * order; done when all are. The first that throws stops the rest from
 * starting, and is thrown.
 */
export async function eachOf<T>(
  items: Iterable<T> | AsyncIterable<T>,
  atOnce: number,
  run: (item: T, index: number) => Promise<unknown>,
): Promise<void> {
  const from =
    Symbol.asyncIterator in items
      ? items[Symbol.asyncIterator]()
      : items[Symbol.iterator]();
  let index = 0;
  let failed = false;
  // One asks for the next at a time: an async source reads one after another.
  let asking: Promise<unknown> = Promise.resolve();
  const next = () => {
    const asked = asking.then(() => from.next());
    asking = asked.catch(() => {});
    return asked;
  };
  const work = async () => {
    while (!failed) {
      const { done, value } = await next();
      if (done || failed) return;
      const at = index;
      index += 1;
      try {
        await run(value, at);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, atOnce) }, work));
}
