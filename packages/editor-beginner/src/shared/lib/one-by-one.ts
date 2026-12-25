/*
 * Small pictures painted on the window, one at a time with room between
 * them: hundreds of tiles never hold up a hand on the photo.
 */

type Paint = () => void | Promise<void>;

const waiting = new Set<Paint>();
let running = false;

const free = () => new Promise((next) => setTimeout(next));

async function run() {
  if (running) return;
  running = true;
  for (const paint of waiting) {
    waiting.delete(paint);
    try {
      await paint();
    } catch {
      // That one stays as it was; the others go on.
    }
    await free();
  }
  running = false;
}

/** Paints when its turn comes; gives what takes it out of the line. */
export function inTurn(paint: Paint): () => void {
  waiting.add(paint);
  void run();
  return () => {
    waiting.delete(paint);
  };
}
