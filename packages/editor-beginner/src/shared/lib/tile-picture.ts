import type { Rect, Size } from '@photo/engine';

/**
 * The longest side to ask a picture at so it covers `box`: as large as the
 * box at its other side, never larger than the picture is.
 */
export function coverSide(picture: Size, box: Size): number {
  const long = Math.max(picture.width, picture.height);
  const scale = Math.max(
    box.width / picture.width,
    box.height / picture.height,
  );
  // One pixel over: a side rounded down would leave the box a pixel short.
  return scale < 1 ? Math.min(long, Math.ceil(long * scale) + 1) : long;
}

/**
 * The middle of a picture in the box's shape: exactly the box's pixels
 * where the picture covers it, else the largest part it has.
 */
export function middleOf(picture: Size, box: Size): Rect {
  const { width, height } = picture;
  const covers = width >= box.width && height >= box.height;
  const shape = box.width / box.height;
  const w = covers ? box.width : Math.min(width, Math.round(height * shape));
  const h = covers ? box.height : Math.min(height, Math.round(width / shape));
  const part = { width: Math.max(1, w), height: Math.max(1, h) };
  return {
    x: Math.floor((width - part.width) / 2),
    y: Math.floor((height - part.height) / 2),
    ...part,
  };
}

/**
 * Whether RGBA bytes are all one color, or all clear: a blank canvas shows
 * no difference between one effect and the next.
 */
export function isPlain(data: ArrayLike<number>): boolean {
  let clear = true;
  let same = true;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 0) clear = false;
    for (let c = 0; c < 4; c++) {
      if (Math.abs(data[i + c] - data[c]) > 1) same = false;
    }
    if (!clear && !same) return false;
  }
  return true;
}

/** What the pictures are made with: the photo's small copy and the engine. */
export type TilePictureDeps = {
  /** The photo's small copy at the box's pixels; null when it is plain. */
  source: (box: Size) => Promise<Blob | null>;
  /** A tile's picture on it; null when its layer couldn't be drawn. */
  draw: (source: Blob, id: string) => Promise<Blob | null>;
  /** The photo is being computed: the pictures wait. */
  busy: () => boolean;
  /** What the photo shows now; null while that isn't known. */
  version: () => string | null;
  toUrl: (picture: Blob) => string;
  forgetUrl: (url: string) => void;
};

/**
 * The small pictures on the Add sheet's tiles, one at a time: before each
 * it looks whether the sheet is open, whose tiles are in view, and whether
 * the photo is being computed, so an edit or an export waits for one tile
 * at most. Kept by the tile's id until the photo shows something else.
 */
export class TilePictures {
  private readonly urls = new Map<string, string>();
  /** Couldn't be drawn; tried again when the sheet opens again. */
  private readonly failed = new Set<string>();
  /** Shown while the ones that take their place are drawn (`renew`). */
  private readonly stale = new Set<string>();
  /** The tiles in view, by how many show them. */
  private readonly inView = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private box: Size | null = null;
  /** The box the small copy was made for. */
  private drawnFor: Size | null = null;
  private small: { version: string | null; blob: Blob | null } | null = null;
  private isOpen = false;
  /** Whether the kept ones are known to be this photo's, as it looks now. */
  private shown = false;
  private running = false;
  /** Changes when what is drawn no longer counts. */
  private turn = 0;

  constructor(private readonly deps: TilePictureDeps) {}

  /** A tile's picture, or null: its icon shows. */
  url = (id: string): string | null =>
    (this.shown && this.urls.get(id)) || null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The sheet opened: the pictures it had stay if the photo looks the same. */
  open() {
    this.isOpen = true;
    this.failed.clear();
    const version = this.deps.busy() ? null : this.deps.version();
    if (this.small && (!version || version !== this.small.version)) {
      this.clear();
    }
    // A copy that couldn't be read is asked for again.
    if (!this.small?.blob) this.small = null;
    // Measured again by the first tile in view.
    this.box = null;
    this.shown = true;
    this.tell();
    this.next();
  }

  /** The sheet closed: nothing more is drawn. */
  close() {
    this.isOpen = false;
    this.inView.clear();
  }

  /**
   * The tiles are gone: the next time they come they start with their
   * icons, until the opened sheet has looked whether the photo is the same.
   */
  hide() {
    this.shown = false;
  }

  /** A tile came into view, its picture's box `box` in device pixels. */
  see(id: string, box: Size) {
    if (!this.box) {
      this.box = box;
      // Another size of tile (the window on another screen): drawn anew.
      const made = this.small && this.drawnFor;
      if (made && (made.width !== box.width || made.height !== box.height)) {
        this.clear();
      }
    }
    this.inView.add(id);
    this.next();
  }

  unsee(id: string) {
    this.inView.delete(id);
  }

  /** Something it waited for may be over (the photo computed). */
  next() {
    if (!this.running) void this.run();
  }

  /** The photo changed while they show: each is drawn again, the last one there until then. */
  renew() {
    if (!this.small || this.deps.busy()) return;
    if (this.deps.version() === this.small.version) return;
    this.turn += 1;
    this.small = null;
    this.failed.clear();
    for (const id of this.urls.keys()) this.stale.add(id);
    this.next();
  }

  /** Another photo, or this one shows something else: all let go. */
  clear() {
    this.turn += 1;
    for (const url of this.urls.values()) this.deps.forgetUrl(url);
    this.urls.clear();
    this.stale.clear();
    this.failed.clear();
    this.small = null;
    this.tell();
  }

  private tell() {
    for (const listener of this.listeners) listener();
  }

  /** The next tile to draw: in view, not drawn or failed yet. */
  private waiting(): string | undefined {
    if (!this.isOpen || !this.box || this.deps.busy()) return undefined;
    if (this.small && !this.small.blob) return undefined;
    return [...this.inView].find(
      (id) =>
        (!this.urls.has(id) || this.stale.has(id)) && !this.failed.has(id),
    );
  }

  private async run() {
    this.running = true;
    try {
      for (let id = this.waiting(); id; id = this.waiting()) {
        await this.one(id);
      }
    } finally {
      this.running = false;
    }
  }

  private async one(id: string) {
    const { turn, box, deps } = this;
    if (!box) return;
    if (!this.small) {
      const version = deps.version();
      // No small copy: every tile keeps its icon until the sheet opens again.
      const blob = await deps.source(box).catch(() => null);
      if (turn !== this.turn) return;
      this.small = { version, blob };
      this.drawnFor = box;
      return;
    }
    const { blob } = this.small;
    if (!blob) return;
    const picture = await deps.draw(blob, id).catch(() => null);
    if (turn !== this.turn) return;
    if (picture) {
      const before = this.urls.get(id);
      this.urls.set(id, deps.toUrl(picture));
      if (before) deps.forgetUrl(before);
      this.stale.delete(id);
    } else this.failed.add(id);
    this.tell();
  }
}
