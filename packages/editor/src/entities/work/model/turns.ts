import { worksKept } from './store';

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

/** Whether anything of the works is being read or written now, or waits to be. */
export const worksBusy = () => turns.size > 0;

/** How each list kept in one file is let go of: its list in memory, unread. */
const forgets = new Map<string, () => void>();

/** What goes from memory when the lists do, for what isn't kept in one file. */
export const onForgetLists = (file: string, forget: () => void) =>
  forgets.set(file, forget);

/**
 * A change of a list kept in one file (the collections, the stacks, the
 * Keyword List, the people), in that file's turn: it reads what the change
 * before it kept, so two changes at once both stay (RT-171). `change`
 * returns the list to keep, or null for nothing to change; that is
 * returned. While Recent is off this device keeps no library: the change
 * is refused, saying so (RT-174). `forget` lets the list in memory go.
 */
export function keptChange<T>(
  file: string,
  load: () => Promise<T>,
  save: (value: T) => Promise<void>,
  forget: () => void,
) {
  forgets.set(file, forget);
  return (change: (now: T) => T | null): Promise<T | null> =>
    inWorkTurn(`list:${file}`, async () => {
      if (!worksKept()) {
        throw new Error(
          'Recent is off, so this device keeps no collections, stacks, keywords or people. Turn Recent on to keep them.',
        );
      }
      const next = change(await load());
      if (next !== null) await save(next);
      return next;
    });
}

/**
 * Lets every list kept in one file go from memory, each in its turn, after
 * the changes already waiting: what Recent turned off forgets (RT-174).
 */
export const forgetKeptLists = () =>
  Promise.all(
    [...forgets].map(([file, forget]) =>
      inWorkTurn(`list:${file}`, async () => forget()),
    ),
  );
