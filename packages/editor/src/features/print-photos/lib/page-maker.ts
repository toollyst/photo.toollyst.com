import type { ExportStep, PrintPhoto } from '@photo/doc';
import type { Size } from '@photo/engine';

import {
  type DrawnPage,
  type HeldPhoto,
  holdFinished,
  type NotDrawn,
  withPage,
} from '../../../entities/photo';
import type { PhotoGiver } from './page-photos';

/*
 * Pages drawn one at a time (a print's, a book's, slides): each photo on
 * one is finished, held only as large as the page shows it, and let go of
 * with the page, so a hundred pages take no more memory than one. For the
 * screen the same pages are drawn small, and their photos are kept while
 * they are looked at.
 */

/** A page to draw: its pixels, its color, and what is on it as layers (its image layers name photos by id). */
export type Page = Size & { background: string; steps: ExportStep[] };

/** A blank page of `color`, as a file to draw on. */
async function blankPage({ width, height, background }: Page): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas to make a page on.');
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
  return canvas.convertToBlob({ type: 'image/png' });
}

/** The photo an image layer shows, by its id. */
const photoOn = ({ toolId, values }: ExportStep): string | null =>
  toolId === 'layer:image'
    ? ((values.photos as string[] | undefined)?.[0] ?? null)
    : null;

/** How large a photo `size` large is drawn by an image layer of the page: never larger than it is. */
function shownSize(page: Page, { values }: ExportStep, size: Size): Size {
  const { width, height } = values.placement as Size;
  const box = { width: width * page.width, height: height * page.height };
  if (values.fit === 'stretch') {
    return {
      width: Math.min(size.width, Math.max(1, Math.round(box.width))),
      height: Math.min(size.height, Math.max(1, Math.round(box.height))),
    };
  }
  const across = box.width / size.width;
  const down = box.height / size.height;
  const scale = Math.min(
    1,
    values.fit === 'cover' ? Math.max(across, down) : Math.min(across, down),
  );
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

type Kept = { as: Size; held: Promise<HeldPhoto>; isThere: boolean };

const holds = (kept: Kept, as: Size) =>
  kept.as.width >= as.width && kept.as.height >= as.height;

export class PageMaker {
  private readonly kept = new Map<string, Kept>();
  private isOver = false;

  constructor(
    private readonly photos: readonly Pick<PrintPhoto, 'id' | 'size'>[],
    private readonly give: PhotoGiver,
    /** For the screen: drawn soon, on what large photos are previewed on, and their photos kept between pages. */
    private readonly forScreen = false,
    /** Photos on many of the pages (a backdrop): kept between them. */
    private readonly often: readonly string[] = [],
  ) {}

  private hold(id: string, as: Size): Promise<HeldPhoto> {
    const before = this.kept.get(id);
    if (before && holds(before, as)) return before.held;
    const held = (async () => {
      const { finished, close } = await this.give(id);
      try {
        return await holdFinished(finished, { as, quick: this.forScreen });
      } finally {
        close();
      }
    })();
    const kept: Kept = { as, held, isThere: false };
    this.kept.set(id, kept);
    held.then(
      (photo) => {
        kept.isThere = true;
        // The smaller one goes once this is there; this too, when all is over.
        before?.held.then(({ letGo }) => letGo()).catch(() => {});
        if (this.isOver) photo.letGo();
      },
      () => {
        if (this.kept.get(id)?.held === held) this.kept.delete(id);
      },
    );
    return held;
  }

  /** How large each photo on a page is shown there. */
  private shownOn(page: Page): Map<string, Size> {
    const wanted = new Map<string, Size>();
    for (const step of page.steps) {
      const id = photoOn(step);
      const size = this.photos.find((photo) => photo.id === id)?.size;
      if (!id || !size) continue;
      const as = shownSize(page, step, size);
      const more = wanted.get(id);
      wanted.set(id, {
        width: Math.max(as.width, more?.width ?? 0),
        height: Math.max(as.height, more?.height ?? 0),
      });
    }
    return wanted;
  }

  /** Whether every photo on a page is held, so it is drawn at once. */
  isReady(page: Page): boolean {
    return [...this.shownOn(page)].every(([id, as]) => {
      const kept = this.kept.get(id);
      return !!kept && holds(kept, as) && kept.isThere;
    });
  }

  /** Draws a page and hands it to `use`, with the layers of its photos or of its own that couldn't be drawn. */
  async draw<T>(
    page: Page,
    use: (page: DrawnPage) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const wanted = this.shownOn(page);
    const keys = new Map<string, string>();
    const missing: NotDrawn[] = [];
    try {
      for (const [id, as] of wanted) {
        signal?.throwIfAborted();
        const held = await this.hold(id, as);
        keys.set(id, held.key);
        missing.push(...held.missing);
      }
      signal?.throwIfAborted();
      const steps = page.steps.map((step) => {
        const key = keys.get(photoOn(step) ?? '');
        return key
          ? { ...step, values: { ...step.values, photos: [key] } }
          : step;
      });
      return await withPage(await blankPage(page), steps, (drawn) =>
        use({ ...drawn, missing: [...missing, ...drawn.missing] }),
      );
    } finally {
      if (!this.forScreen) {
        for (const id of wanted.keys()) {
          if (!this.often.includes(id)) this.letGo(id);
        }
      }
    }
  }

  private letGo(id: string) {
    const kept = this.kept.get(id);
    this.kept.delete(id);
    kept?.held.then(({ letGo }) => letGo()).catch(() => {});
  }

  close() {
    this.isOver = true;
    for (const id of [...this.kept.keys()]) this.letGo(id);
  }
}
