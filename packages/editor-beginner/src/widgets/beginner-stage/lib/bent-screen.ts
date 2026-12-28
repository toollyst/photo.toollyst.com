import type { CoverOf } from '@photo/editor';
import {
  type LiveBend,
  type LiveBending,
  type LiveView,
  type PixelBox,
  renderEngine,
  type Size,
  type WarpWorkerMessage,
} from '@photo/engine';

import { type PlacedView, styleOf } from './over-place';
import type { Still } from './use-still';

/*
 * The photo as a hand bends it, on a canvas over the stage's picture: the
 * warp worker works it out from the picture without the bend, as the screen
 * shows it, and what comes of it is laid here. The canvas lies on the
 * picture by shares of it, so what was drawn for one view stays on its
 * place until what is of the next has come.
 */

/** The hand rests this long, and what was drawn coarsely is drawn as it is, in ms. */
const REST_MS = 90;

type View = PlacedView & { size: Size };

/** What of the photo is seen, and where that is. */
export type Asked = {
  bend: LiveBend;
  moving: boolean;
  /** The color of what is held where it is; null: it isn't seen. */
  tint: string | null;
};

/** A part of the picture begins on one of so many of its pixels: made smaller, it is as all of it would be. */
const GRID = 8;

/** The part of a picture of the whole photo that is on the view, in that picture's own pixels. */
function sheetOf(
  { edge, size }: View,
  picture: { width: number; height: number },
): LiveView {
  const along = (
    [from, scale, long]: readonly [number, number, number],
    pixels: number,
    own: number,
  ) => {
    const k = own / pixels;
    const first = Math.max(0, (-from / scale) * k);
    const last = Math.min(own, ((long - from) / scale) * k);
    const start = Math.max(0, Math.floor(first / GRID - 1) * GRID);
    const end = Math.min(own, Math.ceil(last / GRID + 1) * GRID);
    return { start, long: Math.max(1, end - start), scale: k };
  };
  const x = along(
    [edge.left, edge.scaleX, edge.width],
    size.width,
    picture.width,
  );
  const y = along(
    [edge.top, edge.scaleY, edge.height],
    size.height,
    picture.height,
  );
  return {
    width: x.long,
    height: y.long,
    left: -x.start,
    top: -y.start,
    scaleX: x.scale,
    scaleY: y.scale,
  };
}

const drawnOn = (
  { width, height }: LiveView,
  draw: (context: OffscreenCanvasRenderingContext2D) => void,
): ImageBitmap => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  context.imageSmoothingQuality = 'high';
  draw(context);
  return canvas.transferToImageBitmap();
};

/** A picture of the whole photo, of whatever size, where the photo is on the sheet. */
const pictureOn = (sheet: LiveView, size: Size, picture: ImageBitmap) =>
  drawnOn(sheet, (context) =>
    context.drawImage(
      picture,
      sheet.left,
      sheet.top,
      Math.round(size.width * sheet.scaleX),
      Math.round(size.height * sheet.scaleY),
    ),
  );

/** What all of them cover. */
const coversOn = (sheet: LiveView, size: Size, covers: readonly CoverOf[]) =>
  drawnOn(sheet, (context) => {
    const width = size.width * sheet.scaleX;
    const height = size.height * sheet.scaleY;
    for (const { canvas, box } of covers) {
      context.drawImage(
        canvas,
        sheet.left + box.x * width,
        sheet.top + box.y * height,
        box.width * width,
        box.height * height,
      );
      context.globalCompositeOperation = 'destination-in';
    }
  });

export class BentScreen {
  private live: LiveBending | null = null;
  private seen = 0;
  /** The views asked for and not come yet, and the one the canvas is of. */
  private readonly views = new Map<number, View>();
  private on: { seen: number; view: View } | null = null;
  private key = '';
  /** What is drawn from this one on is what is asked for now. */
  private since = 0;
  private there = false;
  private shows = false;
  private anew = false;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private over: readonly PixelBox[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly held: HTMLCanvasElement,
  ) {}

  /** What it is bent from, and where that is; null while that isn't there. */
  look(still: Still, inside: CoverOf | null, view: View, key: string) {
    if (key === this.key) return;
    try {
      const { picture, solid, under, through, person } = still;
      const within = [inside, through].filter((each) => !!each);
      const { size, edge } = view;
      const { width, height, left, top, scaleX, scaleY } = edge;
      const sheet = sheetOf(view, picture);
      const pictures = {
        sheet,
        view: { width, height, left, top, scaleX, scaleY },
        size,
        base: pictureOn(sheet, size, picture),
        ...(solid ? { solid: coversOn(sheet, size, [solid]) } : {}),
        ...(under ? { under: pictureOn(sheet, size, under) } : {}),
        ...(person ? { person: coversOn(sheet, size, [person]) } : {}),
        ...(within.length ? { within: coversOn(sheet, size, within) } : {}),
      };
      this.live ??= renderEngine.bending((message) => this.came(message));
      this.key = key;
      this.anew = true;
      this.views.set(++this.seen, view);
      this.live.setPictures(this.seen, pictures);
    } catch (error) {
      // The stage's picture was let go of since: another is on its way.
      if (!(error instanceof DOMException)) throw error;
    }
  }

  /** Whether it has what it is bent from. */
  get ready() {
    return !!this.key;
  }

  /** `of`: another photo, or the photo as it is now, not as a hand goes on with it: what was drawn before isn't it. */
  bend({ bend, moving, tint }: Asked, over: readonly PixelBox[], of: boolean) {
    if (!this.live || !this.ready) return;
    clearTimeout(this.rest);
    this.over = over;
    const id = this.live.bend({ bend, moving, all: this.anew, tint });
    this.anew = false;
    // What is asked for and what has come: a test tells how far behind the hand it is.
    this.canvas.dataset.bentAsked = `${id}`;
    if (of) {
      this.since = id;
      this.there = false;
      this.tell();
    }
    if (moving) {
      this.rest = setTimeout(() => {
        this.live?.bend({ bend, moving: false, all: false, tint });
      }, REST_MS);
    }
  }

  /** Whether it is what is to be seen: it is, once it is there. */
  show(shows: boolean) {
    this.shows = shows;
    this.tell();
  }

  private tell() {
    this.canvas.style.visibility =
      this.shows && this.there ? 'inherit' : 'hidden';
  }

  private came({ id, drawn, held }: WarpWorkerMessage) {
    if (held !== undefined) this.layHeld(held);
    if (drawn) {
      const { seen, box, every, picture } = drawn;
      if (seen !== this.on?.seen) this.turnTo(seen);
      const context = this.canvas.getContext('2d');
      context?.clearRect(box.left, box.top, picture.width, picture.height);
      context?.drawImage(picture, box.left, box.top);
      picture.close();
      if (context) this.clearOver(context);
      this.canvas.dataset.bentEvery = `${every}`;
    }
    this.canvas.dataset.bentOver = `${id}`;
    if (id >= this.since && !this.there) {
      this.there = true;
      this.tell();
    }
  }

  /** The canvas becomes that of another view: nothing on it yet. */
  private turnTo(seen: number) {
    const view = this.views.get(seen);
    if (!view) return;
    for (const each of this.views.keys()) {
      if (each <= seen) this.views.delete(each);
    }
    this.on = { seen, view };
    this.canvas.width = view.edge.width;
    this.canvas.height = view.edge.height;
    Object.assign(this.canvas.style, styleOf(view.place));
  }

  /** What is laid over the bend shows as it is. */
  private clearOver(context: CanvasRenderingContext2D) {
    if (!this.on) return;
    const { left, top, scaleX, scaleY } = this.on.view.edge;
    for (const { x, y, width, height } of this.over) {
      const from = [
        Math.floor(left + x * scaleX),
        Math.floor(top + y * scaleY),
      ];
      context.clearRect(
        from[0],
        from[1],
        Math.ceil(left + (x + width) * scaleX) - from[0],
        Math.ceil(top + (y + height) * scaleY) - from[1],
      );
    }
  }

  private layHeld(held: ImageBitmap | null) {
    this.held.style.visibility = held ? 'inherit' : 'hidden';
    if (!held) return;
    this.held.width = held.width;
    this.held.height = held.height;
    this.held.getContext('bitmaprenderer')?.transferFromImageBitmap(held);
  }

  /** Nothing is bent any more. */
  close() {
    clearTimeout(this.rest);
    this.live?.close();
    this.live = null;
    this.key = '';
    this.on = null;
    this.views.clear();
    this.shows = false;
    this.there = false;
    this.tell();
    this.layHeld(null);
  }
}
