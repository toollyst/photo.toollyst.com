import {
  CULL_SIDE,
  type CullReading,
  type FilePicture,
  type PictureBox,
  type Rect,
  renderEngine,
  type Size,
} from '@photo/engine';

import { cullPicture } from '../../../features/works';
import { machine } from '../../../shared/platform';
import { type PhotoFocus, photoFocus } from '../lib/focus';
import {
  LookError,
  type LookProblem,
  type LookSource,
  lookSource,
} from '../lib/source';

/*
 * The pictures of the photos being looked at, and of those about to be: read
 * off the window, a few at once, the ones on the screen first. What was
 * looked at stays ready while there is room for it, so going back shows it
 * at once, however many photos were gone through.
 */

/** A picture ready to be drawn: `PhotoLooks` lets it go, never whoever draws it. */
export type LookPicture = {
  picture: ImageBitmap;
  width: number;
  height: number;
  /** What of the photo it is, in shares of it. */
  part: Rect;
};

/** What is there of a photo now; another object whenever it changes. */
export type Look = {
  /** The photo's own size, once it is known. */
  photo?: Size;
  /** Made for its place on the screen. */
  fit?: LookPicture;
  /** In its own pixels: whole, or what of it is looked at. */
  own?: LookPicture;
  /** Its faces and focus; null when they can't be read. */
  reading?: CullReading | null;
  /** Where its camera focused; null when its file doesn't say. */
  focus?: PhotoFocus | null;
  /** Why only its thumbnail is there. */
  problem?: LookProblem;
};

/** What is wanted on the screen, and what may be next. */
export type LookView = {
  /** The photos shown, the one gone to last first; `box`: the pixels their places take. */
  shown: readonly { id: string; box: PictureBox; seen?: Rect }[];
  /** Those a key away, the nearest first; `box` as the one shown has. */
  ahead: readonly string[];
  /** Whose own pixels are looked at: each one's part of it is in `seen` (none given: all of it). */
  own: 'all' | 'first' | 'none';
  /** Whether their faces are looked for. */
  faces: boolean;
  /** Whether where they were focused is read. */
  focus: boolean;
};

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };
const NOTHING: Look = {};
const MIB = 1024 ** 2;
/** Of the memory, what the pictures may take together: enough for a few whole photos, whatever the device. */
const SHARE = 0.1;
const LEAST = 512 * MIB;
const MOST = 3072 * MIB;

const bytesOf = (size: Size | undefined) =>
  size ? size.width * size.height * 4 : 0;

type Held = {
  look: Look;
  source: Promise<LookSource> | null;
  /** The box `fit` was made for. */
  box: PictureBox | null;
  /** When it was last shown or about to be. */
  used: number;
  listeners: Set<() => void>;
};

/** One thing to do, and whether it still has to be. */
type Job = { name: string; run: () => Promise<void> };

const covers = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x - 1e-6 &&
  inner.y >= outer.y - 1e-6 &&
  inner.x + inner.width <= outer.x + outer.width + 1e-6 &&
  inner.y + inner.height <= outer.y + outer.height + 1e-6;

/** A part of a photo (`seen`) with what is round it, as much as `bytes` hold, on whole pixels. */
export function partRound(seen: Rect, photo: Size, bytes: number): Rect {
  const area = bytes / 4;
  const own = seen.width * photo.width * seen.height * photo.height;
  // As far again on every side when there is room for it.
  const grow = Math.min(3, Math.max(1, Math.sqrt(area / Math.max(1, own))));
  const along = (at: number, length: number, size: number) => {
    const wide = Math.min(1, length * grow);
    const from = Math.min(1 - wide, Math.max(0, at + length / 2 - wide / 2));
    const first = Math.floor(from * size);
    const last = Math.min(size, Math.ceil((from + wide) * size));
    return [first / size, (last - first) / size];
  };
  const [x, width] = along(seen.x, seen.width, photo.width);
  const [y, height] = along(seen.y, seen.height, photo.height);
  return { x, y, width, height };
}

export class PhotoLooks {
  private readonly held = new Map<string, Held>();
  private view: LookView = {
    shown: [],
    ahead: [],
    own: 'none',
    faces: false,
    focus: false,
  };
  private readonly running = new Map<string, Promise<void>>();
  private budget = 1024 * MIB;
  private turn = 0;
  private isClosed = false;

  constructor(
    /** How many are read at once. */
    private readonly atOnce = renderEngine.glancesAtOnce(),
  ) {
    void machine()
      .memory()
      .then((memory) => {
        if (memory) {
          this.budget = Math.min(MOST, Math.max(LEAST, memory * SHARE));
        }
      })
      .catch(() => {});
  }

  get(id: string): Look {
    return this.held.get(id)?.look ?? NOTHING;
  }

  /** Hears of every change of what is there of a photo, until what it returns is called. */
  listen(id: string, listener: () => void): () => void {
    const { listeners } = this.of(id);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** What is on the screen now, and what may come next. */
  show(view: LookView) {
    if (this.isClosed) return;
    this.view = view;
    this.turn += 1;
    for (const id of [...view.ahead.toReversed(), ...view.shown.map(idOf)]) {
      this.of(id).used = this.turn;
    }
    this.tidy();
    this.next();
  }

  /** Tries again to find a photo that couldn't be. */
  again(id: string) {
    const held = this.held.get(id);
    if (!held) return;
    held.source = null;
    this.change(id, { problem: undefined });
    this.next();
  }

  /** Where a photo's camera focused, read now if it wasn't; null when its file doesn't say. */
  async focusOf(id: string): Promise<PhotoFocus | null> {
    const known = this.get(id).focus;
    if (known !== undefined) return known;
    const focus = await photoFocus(id).catch(() => null);
    if (!this.isClosed) this.change(id, { focus });
    return focus;
  }

  /** Lets everything go; done once nothing is being read either. */
  async close(): Promise<void> {
    this.isClosed = true;
    const running = [...this.running.values()];
    const held = [...this.held.values()];
    this.held.clear();
    for (const each of held) letGo(each);
    await Promise.allSettled([...running, ...held.map((each) => each.source)]);
  }

  private of(id: string): Held {
    let held = this.held.get(id);
    if (!held) {
      held = {
        look: NOTHING,
        source: null,
        box: null,
        used: this.turn,
        listeners: new Set(),
      };
      this.held.set(id, held);
    }
    return held;
  }

  private change(id: string, change: Partial<Look>) {
    const held = this.held.get(id);
    if (!held) {
      change.fit?.picture.close();
      change.own?.picture.close();
      return;
    }
    const before = held.look;
    held.look = { ...before, ...change };
    for (const listener of held.listeners) listener();
    // Whoever drew these draws the ones there now.
    for (const which of ['fit', 'own'] as const) {
      if (before[which] !== held.look[which]) before[which]?.picture.close();
    }
  }

  /** What each photo's own pixels may take: all of it, or a part when many are shown. */
  private share() {
    const { shown, own } = this.view;
    return (this.budget * 0.75) / (own === 'all' ? shown.length || 1 : 1);
  }

  /** Whether a photo's own pixels, those looked at, are there. */
  private isClose({ id, seen }: LookView['shown'][number]) {
    const { own, fit, photo } = this.get(id);
    // One no larger than its place was read whole.
    if (fit && photo && fit.width >= photo.width) return true;
    return !!own && covers(own.part, seen ?? WHOLE);
  }

  /** The next thing to do, what is on the screen first. */
  private want(): Job | null {
    const { shown, ahead, own, faces, focus } = this.view;
    const free = (job: Job | null) =>
      job && !this.running.has(job.name) ? job : null;
    const one = <T>(of: readonly T[], make: (each: T) => Job | null) => {
      for (const each of of) {
        const job = free(make(each));
        if (job) return job;
      }
      return null;
    };
    const first = shown[0];
    const closely =
      own === 'all' ? shown : own === 'first' ? shown.slice(0, 1) : [];
    const next = first ? ahead.map((id) => ({ id, box: first.box })) : [];
    const near = first
      ? ahead
          .slice(0, 1)
          .map((id) => ({ id, box: first.box, seen: first.seen }))
      : [];
    return (
      one(shown, (each) => this.fits(each)) ??
      one(closely, (each) => this.owns(each)) ??
      (focus ? one(shown, (each) => this.focuses(each.id)) : null) ??
      (faces ? one(shown.slice(0, 1), (each) => this.reads(each.id)) : null) ??
      one(next, (each) => this.fits(each)) ??
      (focus ? one(ahead, (id) => this.focuses(id)) : null) ??
      (own === 'none' ? null : one(near, (each) => this.owns(each))) ??
      (faces ? one(near, (each) => this.reads(each.id)) : null)
    );
  }

  private fits({ id, box }: { id: string; box: PictureBox }): Job | null {
    const held = this.of(id);
    const has = held.box;
    if (held.look.problem) return null;
    // One made for a larger place does; for a slightly smaller one, too.
    if (
      held.look.fit &&
      has &&
      has.width >= box.width * 0.98 &&
      has.height >= box.height * 0.98
    ) {
      return null;
    }
    return this.job(`fit:${id}`, id, async (source) => {
      const put = (found: FilePicture) => {
        this.change(id, {
          photo: found.photo,
          fit: pictureOf(found, WHOLE),
        });
      };
      const found = await source.read({ box }, put);
      held.box = box;
      put(found);
    });
  }

  private owns(each: LookView['shown'][number]): Job | null {
    const { id, seen = WHOLE } = each;
    const { photo, problem } = this.get(id);
    if (problem || !photo || this.isClose(each)) return null;
    const share = this.share();
    const part = bytesOf(photo) > share ? partRound(seen, photo, share) : null;
    return this.job(`own:${id}`, id, async (source) => {
      const found = await source.read(part ? { part } : {});
      this.change(id, {
        photo: found.photo,
        own: pictureOf(found, part ?? WHOLE),
      });
    });
  }

  private reads(id: string): Job | null {
    const { reading, problem } = this.get(id);
    if (problem || reading !== undefined) return null;
    return this.job(`read:${id}`, id, async (source) => {
      const box = { width: CULL_SIDE, height: CULL_SIDE };
      let read: CullReading | null = null;
      try {
        const { picture } = await source.read({ box });
        read = await cullPicture(picture);
      } catch (error) {
        if (error instanceof LookError) throw error;
      }
      this.change(id, { reading: read });
    });
  }

  private focuses(id: string): Job | null {
    if (this.get(id).focus !== undefined) return null;
    return {
      name: `focus:${id}`,
      run: async () => void (await this.focusOf(id)),
    };
  }

  private job(
    name: string,
    id: string,
    run: (source: LookSource) => Promise<void>,
  ): Job {
    return {
      name,
      run: async () => {
        const held = this.of(id);
        held.source ??= lookSource(id);
        try {
          await run(await held.source);
        } catch (error) {
          this.change(id, {
            problem: error instanceof LookError ? error.problem : 'unread',
          });
        }
      },
    };
  }

  private next() {
    while (!this.isClosed && this.running.size < this.atOnce) {
      const job = this.want();
      if (!job) return;
      const done = job.run().finally(() => {
        this.running.delete(job.name);
        this.tidy();
        this.next();
      });
      this.running.set(job.name, done);
    }
  }

  /** Lets go of what is past the room there is, what was looked at longest ago first. */
  private tidy() {
    const { shown, ahead, own } = this.view;
    const near = new Set([...shown.map(idOf), ...ahead]);
    // Their own pixels are large: only of those looked at, and the next.
    const kept = new Set([
      ...shown.map(idOf),
      ...(own === 'none' ? [] : ahead.slice(0, 1)),
    ]);
    let bytes = 0;
    const rest: [string, Held][] = [];
    for (const [id, held] of this.held) {
      if (held.look.own && !kept.has(id)) this.change(id, { own: undefined });
      bytes += bytesOf(held.look.fit) + bytesOf(held.look.own);
      if (!near.has(id)) rest.push([id, held]);
    }
    rest.sort(([, a], [, b]) => a.used - b.used);
    for (const [id, held] of rest) {
      const isBusy = [...this.running.keys()].some((name) =>
        name.endsWith(`:${id}`),
      );
      if (isBusy) continue;
      // What the engine holds for one goes as soon as it isn't near.
      if (held.source) {
        void held.source.then((source) => source.close()).catch(() => {});
        held.source = null;
      }
      if (bytes <= this.budget || !held.look.fit) continue;
      bytes -= bytesOf(held.look.fit);
      held.box = null;
      this.change(id, { fit: undefined });
      if (
        !held.listeners.size &&
        held.look.reading === undefined &&
        !held.look.focus
      ) {
        this.held.delete(id);
      }
    }
  }
}

const idOf = ({ id }: { id: string }) => id;

const pictureOf = ({ picture }: FilePicture, part: Rect): LookPicture => {
  const { width, height } = picture;
  return { picture, width, height, part };
};

function letGo({ source, look }: Held) {
  look.fit?.picture.close();
  look.own?.picture.close();
  void source?.then((each) => each.close()).catch(() => {});
}
