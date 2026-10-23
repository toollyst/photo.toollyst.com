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
