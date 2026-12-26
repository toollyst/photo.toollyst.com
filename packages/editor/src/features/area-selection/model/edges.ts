import {
  type EdgePart,
  type FindWay,
  type Rect,
  renderEngine,
  type Size,
} from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';
import { screenRatio } from '../../../shared/lib/hooks/use-screen-ratio';
import type { By } from './pushed';
import { shownFrameOf } from './shown-picture';

/** How the edges of a photo are looked for, and where. */
export type EdgeLook = {
  /** How far from the hand, % of the photo's shorter side. */
  width: number;
  /** How weak an edge is followed, % of the photo's strongest. */
  contrast: number;
  /** The part of the photo on the stage, in its pixels. */
  seen: Rect;
  /** How large a pixel of the photo shows, in CSS px. */
  scale: number;
};

/** The whole photo its strongest edge is told from, in pixels on its long side: the size an agent's magnetic lasso looks at. */
const WHOLE = 1024;

const right = ({ x, width }: Rect) => x + width;
const bottom = ({ y, height }: Rect) => y + height;

const holds = (a: Rect, b: Rect) =>
  a.x <= b.x && a.y <= b.y && right(a) >= right(b) && bottom(a) >= bottom(b);

/** The box round both, in whole pixels, on a picture of `frame`. */
function around(a: Rect, b: Rect, { width, height }: Size): Rect {
  const x = Math.max(0, Math.floor(Math.min(a.x, b.x)));
  const y = Math.max(0, Math.floor(Math.min(a.y, b.y)));
  return {
    x,
    y,
    width: Math.min(width, Math.ceil(Math.max(right(a), right(b)))) - x,
    height: Math.min(height, Math.ceil(Math.max(bottom(a), bottom(b)))) - y,
  };
}

/** The box round a stretch and what is looked at beside it, on the picture. */
function needed(from: By | null, to: By, by: number, frame: Size): Rect {
  const at = (point: By): Rect => ({
    x: Math.min(frame.width - 1, Math.max(0, point.x)) - by,
    y: Math.min(frame.height - 1, Math.max(0, point.y)) - by,
    width: 2 * by,
    height: 2 * by,
  });
  return around(at(from ?? to), at(to), frame);
}

type Read = {
  /** The picture it is of. */
  of: string;
  /** Where it is on the picture, in the photo's pixels. */
  region: Rect;
  /** Its pixels to one of the photo's, as asked for. */
  scale: number;
  part: EdgePart;
};

/**
 * Finds ways along the edges of a photo as it shows, layers and all, for
 * the magnetic lasso (`Magnet`): in the part on the stage, as large as it
 * shows there and never larger than it is, off the window. That part is
 * read again as the photo, the zoom or the place changes.
 */
export class EdgeFinder {
  private read: Read | null = null;
  /** The strongest edge of the whole photo, and the picture it is of. */
  private most: { of: string; most: number } | null = null;
  private closed = false;

  constructor(
    private readonly photoId: string,
    /** Asked at each find. */
    private readonly look: () => EdgeLook | null,
  ) {}

  readonly find: FindWay = async ({ from, to, exact }) => {
    const look = this.look();
    const photo = usePhotoStore.getState().photos[this.photoId];
    if (!look || !photo || this.closed) return null;
    const frame = layerFrame(photo);
    const reach = Math.max(
      1,
      (look.width / 100) * Math.min(frame.width, frame.height),
    );
    try {
      const { part, region, most } = await this.around(from, to, look, reach);
      const across = part.width / region.width;
      const down = part.height / region.height;
      const into = ({ x, y }: By) => ({
        x: (x - region.x) * across - 0.5,
        y: (y - region.y) * down - 0.5,
      });
      const way = await renderEngine.selections.wire(part, {
        from: from && into(from),
        to: into(to),
        exact,
        reach: reach * across,
        contrast: look.contrast,
        most,
      });
      return {
        way: way.map(({ x, y }) => ({
          x: region.x + (x + 0.5) / across,
          y: region.y + (y + 0.5) / down,
        })),
        reach,
        pixel: 1 / across,
      };
    } catch {
      // The photo isn't drawn yet, or the worker stopped: read again next.
      this.forget();
      return null;
    }
  };

  close() {
    this.closed = true;
    this.forget();
  }

  private forget() {
    if (this.read) renderEngine.selections.letPartGo(this.read.part);
    this.read = null;
  }

  /** The part of the picture a stretch is looked for in, read when the one there is won't do. */
  private async around(
    from: By | null,
    to: By,
    look: EdgeLook,
    reach: number,
  ): Promise<{ part: EdgePart; region: Rect; most: number }> {
    const { photoId } = this;
    const { photos, results } = usePhotoStore.getState();
    const photo = photos[photoId];
    if (!photo) throw new Error(`There is no photo ${photoId}.`);
    const frame = layerFrame(photo);
    const { key, version } = shownFrameOf(photo, results[photoId]);
    const of = `${key} ${version}`;
    if (this.most?.of !== of) {
      const whole = await this.take(key, undefined, WHOLE);
      renderEngine.selections.letPartGo(whole);
      this.most = { of, most: whole.most };
    }
    const { most } = this.most;
    const need = needed(from, to, reach + 2, frame);
    const { read } = this;
    // Never larger than it is: there is no more to see of an edge.
    const wanted = Math.min(1, look.scale * screenRatio());
    if (
      read?.of === of &&
      Math.abs(read.scale / wanted - 1) < 0.01 &&
      holds(read.region, need)
    ) {
      return { ...read, most };
    }
    const region = around(need, look.seen, frame);
    // Where the outline goes on off the stage: no more pixels than on it.
    const less = Math.min(
      1,
      Math.max(look.seen.width, look.seen.height) /
        Math.max(region.width, region.height),
    );
    const part = await this.take(
      key,
      {
        x: region.x / frame.width,
        y: region.y / frame.height,
        width: region.width / frame.width,
        height: region.height / frame.height,
      },
      Math.max(
        1,
        Math.round(Math.max(region.width, region.height) * wanted * less),
      ),
    );
    this.forget();
    if (this.closed) {
      renderEngine.selections.letPartGo(part);
      throw new Error('The tool was put down.');
    }
    this.read = { of, region, scale: wanted, part };
    return { part, region, most };
  }

  private async take(key: string, part: Rect | undefined, maxSide: number) {
    const bitmap = await renderEngine.frame(this.photoId, key, {
      preview: true,
      maxSide,
      part,
    });
    return renderEngine.selections.edges(bitmap);
  }
}
