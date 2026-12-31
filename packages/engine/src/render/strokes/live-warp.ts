import type {
  WarpPictures,
  WarpWorkerMessage,
  WarpWorkerRequest,
} from '../../warp-worker/protocol';

/*
 * Main thread. The photo as a hand bends it, worked out by a worker of its
 * own (`warp-worker/`): one a stage, started as a tool that bends is taken in
 * hand and ended with it. While one picture is on its way only the last of
 * what came since waits: it never falls behind the hand.
 */

export type Bending = Omit<
  Extract<WarpWorkerRequest, { type: 'bend' }>,
  'type' | 'id'
>;

export class LiveBending {
  private readonly worker: Worker;
  private nextId = 1;
  /** The one on its way, and the last that came since. */
  private busy: number | null = null;
  private waits: (Bending & { id: number }) | null = null;
  private stopped = false;

  /** `onDrawn` has each that comes: its pictures are the caller's. */
  constructor(
    start: () => Worker,
    onDrawn: (message: WarpWorkerMessage) => void,
  ) {
    this.worker = start();
    this.worker.onmessage = ({ data }: MessageEvent<WarpWorkerMessage>) => {
      if (this.stopped) return;
      if (data.id === this.busy) {
        this.busy = null;
        const { waits } = this;
        this.waits = null;
        if (waits) this.send(waits);
      }
      onDrawn(data);
    };
    this.worker.onerror = (event) => {
      // The photo is still drawn once the hand lets go.
      console.warn(event.message);
      this.stopped = true;
    };
  }

  private tell(request: WarpWorkerRequest, transfer: Transferable[] = []) {
    if (!this.stopped) this.worker.postMessage(request, transfer);
  }

  private send(bending: Bending & { id: number }) {
    this.busy = bending.id;
    this.tell({ type: 'bend', ...bending });
  }

  /** What shows without the bend, told apart by `seen`; its pictures are handed over. */
  setPictures(seen: number, pictures: WarpPictures) {
    const { base, solid, under, person, within } = pictures;
    this.tell(
      { type: 'picture', seen, pictures },
      [base, solid, under, person, within].filter((each) => !!each),
    );
  }

  /** Asks for the photo bent so: what comes is told by this or a later `id`. */
  bend(bending: Bending): number {
    const id = this.nextId++;
    if (this.busy === null) this.send({ ...bending, id });
    else {
      // All of it asked for once is all of it still.
      const all = bending.all || (this.waits?.all ?? false);
      this.waits = { ...bending, id, all };
    }
    return id;
  }

  close() {
    this.stopped = true;
    this.worker.terminate();
  }
}
