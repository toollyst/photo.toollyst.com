import type {
  WarpPictures,
  WarpWorkerMessage,
  WarpWorkerRequest,
} from '../warp-worker/protocol';

/*
 * Main thread. The photo as a hand bends it, drawn on two canvases of the
 * stage's by a worker of its own (`warp-worker/`): one a stage, started as
 * a tool that bends is taken in hand and ended with it. While one picture
 * is on its way only the last of what came since waits: it never falls
 * behind the hand.
 */

type Bending = Omit<
  Extract<WarpWorkerRequest, { type: 'bend' }>,
  'type' | 'id'
>;

export class LiveBending {
  private readonly worker: Worker;
  private nextId = 1;
  /** The one on its way, and the last that came since. */
  private busy: number | null = null;
  private waits: Bending | null = null;
  private readonly heard = new Set<(drawn: WarpWorkerMessage) => void>();
  private stopped = false;

  constructor(
    start: () => Worker,
    { picture, held }: { picture: HTMLCanvasElement; held: HTMLCanvasElement },
  ) {
    this.worker = start();
    this.worker.onmessage = ({ data }: MessageEvent<WarpWorkerMessage>) => {
      if (data.id === this.busy) {
        this.busy = null;
        const { waits } = this;
        this.waits = null;
        if (waits) this.send(waits);
      }
      for (const hear of this.heard) hear(data);
    };
    this.worker.onerror = (event) => {
      // The photo is still drawn once the hand lets go.
      console.warn(event.message);
      this.stopped = true;
    };
    const canvases = {
      picture: picture.transferControlToOffscreen(),
      held: held.transferControlToOffscreen(),
    };
    this.tell({ type: 'canvases', ...canvases }, Object.values(canvases));
  }

  private tell(request: WarpWorkerRequest, transfer: Transferable[] = []) {
    if (!this.stopped) this.worker.postMessage(request, transfer);
  }

  private send(bending: Bending) {
    this.busy = this.nextId++;
    this.tell({ type: 'bend', id: this.busy, ...bending });
  }

  /** What shows without the bend; its pictures are handed over. */
  setPictures(pictures: WarpPictures | null) {
    const { base, solid, under } = pictures ?? {};
    this.tell(
      { type: 'picture', pictures },
      [base, solid, under].filter((each) => !!each),
    );
  }

  /** Shows the photo bent so. */
  bend(bending: Bending) {
    if (this.busy === null) this.send(bending);
    else {
      // All of it once is all of it, and at rest it rests.
      this.waits = {
        ...bending,
        all: bending.all || (this.waits?.all ?? false),
      };
    }
  }

  clear() {
    this.waits = null;
    this.tell({ type: 'clear' });
  }

  /** Hears each picture that is there, and how long it took. */
  onDrawn(hear: (drawn: WarpWorkerMessage) => void): () => void {
    this.heard.add(hear);
    return () => this.heard.delete(hear);
  }

  close() {
    this.stopped = true;
    this.worker.terminate();
    this.heard.clear();
  }
}
