import { type GlanceBox, renderEngine } from '@photo/engine';

import { type FileLook, lookAt } from '../lib/look';

type Asked = {
  file: File;
  promise: Promise<FileLook>;
  start: () => void;
  isStarted: boolean;
  /** How many want it now; one no one wants waits its turn no more. */
  wanted: number;
};

/**
 * Looks at the files on the screen first: as many at once as the device
 * does, in the order they were asked for, and one no longer on the
 * screen only when it is asked for again. What was looked at once is kept.
 */
export class Looker {
  private readonly asked = new Map<File, Asked>();
  private waiting: Asked[] = [];
  private running = 0;

  constructor(private readonly box: GlanceBox) {}

  /** A look at a file; `wants` false once whoever asked is gone. */
  look(file: File): Promise<FileLook> {
    let each = this.asked.get(file);
    if (!each) {
      let start = () => {};
      const go = new Promise<void>((resolve) => {
        start = resolve;
      });
      each = {
        file,
        start,
        isStarted: false,
        wanted: 0,
        promise: go
          .then(() => lookAt(file, this.box))
          .finally(() => {
            this.running -= 1;
            this.next();
          }),
      };
      // Whoever asked hears of it; no one else has to.
      each.promise.catch(() => {});
      this.asked.set(file, each);
    }
    each.wanted += 1;
    if (!each.isStarted && !this.waiting.includes(each)) {
      this.waiting.push(each);
    }
    this.next();
    return each.promise;
  }

  /** Whoever asked for a look is gone. */
  leave(file: File) {
    const each = this.asked.get(file);
    if (!each) return;
    each.wanted -= 1;
    if (each.wanted <= 0 && !each.isStarted) {
      this.waiting = this.waiting.filter((other) => other !== each);
    }
  }

  private next() {
    while (this.running < renderEngine.glancesAtOnce()) {
      const each = this.waiting.shift();
      if (!each) return;
      each.isStarted = true;
      this.running += 1;
      each.start();
    }
  }
}
