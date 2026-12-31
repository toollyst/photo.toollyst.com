import type { SpotsMessage, SpotsRequest } from '../../spots-worker/protocol';

/**
 * Main thread. The view of a photo's dust and specks while it is on, worked
 * out in a worker of its own that starts with the first picture and ends as
 * the view is closed. One at a time: of those asked for meanwhile only the
 * last is worked out.
 */
export class SpotsView {
  private worker: Worker | null = null;
  private busy = false;
  private count = 0;
  private wanted: { picture?: ImageBitmap; sensitivity: number } | null = null;

  constructor(
    private readonly start: () => Worker,
    /** Handed each view as it is there: the caller's to close. */
    private readonly shown: (view: ImageBitmap) => void,
  ) {}

  /** The view of a picture, handed over; of the same one at another sensitivity without it. */
  look(sensitivity: number, picture?: ImageBitmap) {
    const before = this.wanted;
    // A picture that waits is still to be seen, at this sensitivity.
    if (picture) before?.picture?.close();
    this.wanted = { picture: picture ?? before?.picture, sensitivity };
    this.next();
  }

  close() {
    this.wanted?.picture?.close();
    this.wanted = null;
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
  }

  private next() {
    if (this.busy || !this.wanted) return;
    if (!this.worker && !this.wanted.picture) return;
    const { picture, sensitivity } = this.wanted;
    this.wanted = null;
    this.busy = true;
    const worker = this.worker ?? this.begin();
    const id = ++this.count;
    const request: SpotsRequest = picture
      ? { id, picture, sensitivity }
      : { id, sensitivity };
    worker.postMessage(request, picture ? [picture] : []);
  }

  private begin(): Worker {
    const worker = this.start();
    this.worker = worker;
    const done = () => {
      this.busy = false;
      this.next();
    };
    worker.onmessage = ({ data }: MessageEvent<SpotsMessage>) => {
      if (this.worker !== worker) return;
      if ('view' in data) this.shown(data.view);
      else console.warn(data.error);
      done();
    };
    worker.onerror = (event) => {
      if (this.worker !== worker) return;
      console.warn(event.message || 'Looking for spots stopped.');
      this.worker = null;
      done();
    };
    return worker;
  }
}
