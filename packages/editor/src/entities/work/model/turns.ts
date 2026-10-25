/**
 * Each work is written and read one thing at a time: a save, a change of
 * what is said about it, a closed photo's last write and opening it again
 * never cross. Whoever comes later sees what came before written.
 */
const turns = new Map<string, Promise<unknown>>();

/** Runs `run` in the work's turn, after what is already waiting for it. */
export function inWorkTurn<T>(id: string, run: () => Promise<T>): Promise<T> {
  const before = turns.get(id) ?? Promise.resolve();
  const next = before.then(run, run);
  const done = next.catch(() => undefined);
  turns.set(id, done);
  void done.then(() => {
    if (turns.get(id) === done) turns.delete(id);
  });
  return next;
}

/**
 * A change of a list kept in one file (the collections, the stacks, the
 * Keyword List, the people), in that file's turn: it reads what the change
 * before it kept, so two changes at once both stay (RT-171). `change`
 * returns the list to keep, or null for nothing to change; that is
 * returned.
 */
export const keptChange =
  <T>(
    file: string,
    load: () => Promise<T>,
    save: (value: T) => Promise<void>,
  ) =>
  (change: (now: T) => T | null): Promise<T | null> =>
    inWorkTurn(`list:${file}`, async () => {
      const next = change(await load());
      if (next !== null) await save(next);
      return next;
    });
