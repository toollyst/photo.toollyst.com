import { type SkippedCommand, stepAssets } from '@photo/doc';

import { holdAssets, letAssetsGo } from '../../../entities/photo';
import { PhotoApart } from '../../../features/open-photo';
import { plainOn } from './made';
import { haveAssets, type Making } from './making';

/** What a photo looks like with the edits, and before. */
export type Look = {
  after?: ImageBitmap;
  before?: ImageBitmap;
  /** The picture in `after` is of edits asked for before these. */
  waits: boolean;
  /** It can't be read: only its thumbnail is there. */
  failed: boolean;
  /** What of an action was passed by on it. */
  skipped?: SkippedCommand[];
};

/** Something drawn small on the first photo (a preset, an action), by its name in the list; again once its `version` is another. */
export type Small = {
  id: string;
  version?: number;
  making: () => Promise<Making | null>;
};

/** One of the photos shown. */
type Shown = {
  id: string;
  apart: PhotoApart | null;
  /** Read whole: its camera data and its own size, where a glance has neither. */
  whole: boolean;
  /** Which asking its picture is of. */
  drawn: number;
  look: Look;
};

/** As large as the small ones are drawn. */
const SMALL = { width: 160, height: 160 };

/**
 * The pictures the dialog shows: a few photos with what is asked for on them
 * as it would be put, drawn again as what is asked for changes, the
 * one waiting longest first; then each as it was; then the small
 * ones on the first of them. One at a time: what the hand asks for is next.
 */
export class PasteLooks {
  private asked: Making | null = null;
  private asking = 0;
  private small: Small[] = [];
  /** The version drawn of each small one. */
  private readonly drawnSmall = new Map<string, number>();
  private readonly shown: Shown[];
  private readonly pictures = new Set<ImageBitmap>();
  /** Pixels of what is put on, kept while they may be drawn. */
  private readonly held = new Map<string, () => void>();
  private isDrawing = false;
  private isClosed = false;

  constructor(
    ids: readonly string[],
    private readonly box: { width: number; height: number },
    private readonly hear: {
      photo: (id: string, look: Look) => void;
      small: (id: string, picture: ImageBitmap) => void;
    },
  ) {
    this.shown = ids.map((id) => ({
      id,
      apart: null,
      whole: false,
      drawn: -1,
      look: { waits: true, failed: false },
    }));
  }

  /** Shows them with this on. */
  ask(making: Making) {
    this.asked = making;
    this.asking++;
    for (const each of this.shown) this.tell(each, { waits: true });
    void this.draw();
  }

  /** Shows these small on the first of them. */
  askSmall(small: readonly Small[]) {
    this.small = small.filter(
      ({ id, version = 0 }) => this.drawnSmall.get(id) !== version,
    );
    void this.draw();
  }

  close() {
    this.isClosed = true;
    for (const { apart } of this.shown) apart?.close();
    for (const picture of this.pictures) picture.close();
    if (!this.isDrawing) this.letGo();
  }

  private letGo() {
    for (const each of this.held.values()) each();
    letAssetsGo(this.held.keys());
  }

  private tell(each: Shown, more: Partial<Look>) {
    if (this.isClosed) return;
    each.look = { ...each.look, ...more };
    this.hear.photo(each.id, each.look);
  }

  private async draw() {
    if (this.isDrawing) return;
    this.isDrawing = true;
    try {
      while (!this.isClosed && (await this.next()));
    } finally {
      this.isDrawing = false;
      if (this.isClosed) this.letGo();
    }
  }

  /** Draws the picture wanted most; false when all are there. */
  private async next(): Promise<boolean> {
    const alive = this.shown.filter(({ look }) => !look.failed);
    const { asked, asking } = this;
    if (asked) {
      const [stale] = alive
        .filter(({ drawn }) => drawn < asking)
        .sort((a, b) => a.drawn - b.drawn);
      if (stale) {
        await this.on(stale, async () => {
          const { picture, skipped } = await this.made(stale, asked);
          const last = stale.look.after;
          stale.drawn = asking;
          this.tell(stale, {
            after: picture,
            skipped,
            waits: asking !== this.asking,
          });
          this.drop(last);
        });
        return true;
      }
    }
    const bare = alive.find(({ look }) => !look.before);
    if (bare) {
      await this.on(bare, async () => {
        const { document } = await this.apart(bare, false);
        this.tell(bare, { before: await this.picture(bare, document) });
      });
      return true;
    }
    const [first] = alive;
    const next = first && this.small.shift();
    if (!next) return false;
    this.drawnSmall.set(next.id, next.version ?? 0);
    const making = await next.making().catch(() => null);
    const made =
      making && (await this.made(first, making, SMALL).catch(() => null));
    if (made && !this.isClosed) this.hear.small(next.id, made.picture);
    return true;
  }

  private async on(each: Shown, work: () => Promise<void>) {
    try {
      await work();
    } catch {
      this.tell(each, { failed: true, waits: false });
    }
  }

  /** The photo itself, read whole where that is asked for. */
  private async apart(each: Shown, whole: boolean): Promise<PhotoApart> {
    if (each.apart && (each.whole || !whole)) return each.apart;
    const { id } = each;
    const made = await (whole ? PhotoApart.open(id) : PhotoApart.glance(id));
    if (!made) throw new Error('The photo can’t be read.');
    if (this.isClosed) made.close();
    each.apart?.close();
    each.apart = made;
    each.whole = whole;
    return made;
  }

  /** A photo with it on, as putting it there makes it. */
  private async made(each: Shown, making: Making, box = this.box) {
    const { looks, light } = making;
    const apart = await this.apart(each, looks || light);
    const { document, size } = apart;
    const { document: next, skipped } = await making.make(document, {
      on: light ? await apart.light() : plainOn(document),
      size,
      look: looks ? apart : null,
    });
    for (const id of stepAssets(next.steps)) {
      if (!this.held.has(id)) this.held.set(id, holdAssets([id]));
    }
    await haveAssets(making, next);
    return { picture: await this.picture(each, next, box), skipped };
  }

  private async picture(
    { apart }: Shown,
    document: PhotoApart['document'],
    box = this.box,
  ): Promise<ImageBitmap> {
    if (!apart || this.isClosed) throw new Error('No longer looked at.');
    const picture = await apart.draw(document, box);
    if (this.isClosed) picture.close();
    else this.pictures.add(picture);
    return picture;
  }

  private drop(picture: ImageBitmap | undefined) {
    if (!picture) return;
    this.pictures.delete(picture);
    // Once the new one is on the screen in its place.
    requestAnimationFrame(() => requestAnimationFrame(() => picture.close()));
  }
}
