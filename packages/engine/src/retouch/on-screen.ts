import { paintStrokes } from '../core/brush/paint-strokes';
import {
  type Affine,
  IDENTITY_AFFINE,
  invertAffine,
} from '../core/place/affine';
import type {
  Rect,
  RubMode,
  Size,
  Stroke,
  ToneMode,
  ToneRange,
} from '../core/types';
import { EDGE, FAINT } from '../layers/heal/reach';
import { FIRST_REACH, INSIDE, nearColors } from '../selection/decontaminate';
import type { EdgeView } from '../selection/edge';
import { copiedThrough } from './copied-through';
import {
  boxThrough,
  layLight,
  lightCanvases,
  lightOf,
  litIn,
  onScreenAffine,
  type Small,
  smallOf,
  withRound,
} from './lifted';
import { healPatch } from './membrane';
import { clipBox, type PixelBox, type Pixels } from './pixels';
import { isFlatPlane, type PlaneEdges, strokeMover } from './plane';
import {
  blurred,
  dryOf,
  fingerOf,
  goThrough,
  rubReach,
  type Smudge,
  sharpened,
  type Wet,
  wetOf,
} from './rub';
import { strokeBounds, strokeShift } from './strokes';
import { toneBrush } from './tone';

/*
 * What a hand paints on the photo as it will be, before the photo is drawn
 * with it: worked out in the window from the picture the stage shows, in
 * the screen's own pixels and only where the photo is on it, so a stroke
 * follows the hand however large the photo is. The strokes let go of stay
 * laid until the photo is drawn with them (`docs/build/items/S-30.md`).
 */

/** Another photo a stroke copies from: its picture, of whatever size there is, and how large the photo is. */
export type OtherOnScreen = {
  picture: ImageBitmap | OffscreenCanvas;
  size: Size;
};

/** What a stroke copies, where it isn't straight across this photo: from another, or along a plane of this one. */
type Copies = { other?: OtherOnScreen; plane?: PlaneEdges };

/** How a stroke shows. */
export type StrokeLook =
  /** The picture from where it copies; `heal`: its color met where it is laid. */
  | ({ kind: 'copy' } & Copies)
  | ({ kind: 'heal' } & Copies)
  | { kind: 'tone'; tone: ToneMode; range: ToneRange }
  /** What is there rubbed, as the stroke says how. */
  | { kind: 'rub' }
  /** Another picture of the whole photo, through the brush. */
  | {
      kind: 'picture';
      picture: ImageBitmap | OffscreenCanvas;
      changed?: Changed;
    }
  /** Where it goes only, `margin` (% of the shorter side) more each way paler. */
  | { kind: 'tint'; margin?: number }
  /** Its `cover`, in its own colors. */
  | { kind: 'paint'; changed?: Changed }
  | Lifted;

/** What of a cover painted as the hand goes (0–1 of it) is other than when this was last asked. */
type Changed = () => Rect | null;

/** What is in its `cover`, off the photo and on its way: put down where `go` takes the photo's pixels. */
export type Lifted = {
  kind: 'lifted';
  go: Affine;
  /** Where it was is yet to be filled: hatched, so nothing shows there that it won't be. */
  leaves: boolean;
  /** How far its light goes to what is round it, 0–1. */
  match: number;
  /** How much of what was behind it its soft rim loses, 0–100. */
  fringe?: number;
  /** The photo it is lifted off there, where the stage shows another: with it put down already. */
  picture?: Cover;
  /** What the photo is without it, where it lies on the stage. */
  cleared?: BoxesOnScreen;
};

/** A picture of a box of the photo (0–1): of what something covers, as solid as it is there. */
export type Cover = { canvas: OffscreenCanvas; box: Rect };

export type StrokeOnScreen = {
  stroke: Stroke;
  /** What it is on in place of its brush's way. Its points are the corners of the box round that. */
  cover?: Cover;
  look: StrokeLook;
  /** Where something laid on the photo is over it, in the photo's pixels: only where it goes shows there. */
  under?: readonly PixelBox[];
  /** Only as much of it shows as this covers there; nothing past it. */
  within?: Cover;
  /** The picture there is on its way another way: not even where it goes shows. */
  quiet?: boolean;
};

/** A picture of the whole photo, seen in some boxes of it: what was filled there. */
export type BoxesOnScreen = {
  boxes: readonly PixelBox[];
  picture: ImageBitmap | OffscreenCanvas;
};

export type SceneOnScreen = {
  view: Pick<
    EdgeView,
    'width' | 'height' | 'left' | 'top' | 'scaleX' | 'scaleY'
  >;
  /** The photo's own size. */
  size: Size;
  /** What the stage shows of it, under all this; null until it is there. */
  base: ImageBitmap | null;
  /** Let go of, the first first. */
  laid: readonly (StrokeOnScreen | BoxesOnScreen)[];
  /** Those that wait for something: only where they go shows. */
  waits?: readonly StrokeOnScreen[];
  /** Under the hand. */
  live: StrokeOnScreen | null;
  /** The colors of where a stroke goes, and of its margin. */
  tint: { full: string; pale: string };
};

type Desk = {
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
};

const desk = (width: number, height: number, read = false): Desk => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: read });
  if (!context) throw new Error('Canvas is not available.');
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
};

/** Pixels of the screen to one of the picture's from which they show as squares, as the stage has it. */
const SQUARES = 3;
/** A tone is worked out in squares this wide, where a stroke comes. */
const TILE = 256;
/** A healed stroke that goes past the screen is worked out this far past it. */
const PAST = 256;
/** A stroke goes on through its last points as they come: so many of them are drawn again. */
const TAIL = 4;
/** What of the picture `paintStrokes` blurs past a soft edge, in blurs. */
const FADED = 3.5;
/** The lines where something is yet to be filled: so far apart, so wide, in pixels of the screen. */
const HATCH = { apart: 11, wide: 1.5 };

/** A plane is drawn in squares this wide, in pixels of the screen, each as flat as it is in its middle. */
const FLAT = 24;

/** What is drawn once for many places is no larger than so many pixels. */
const LARGEST = 4096 ** 2;

/** Squares of the small copy a color of a rim is fetched from as far as, each way. */
const CELLS = 3;

/** What is lifted as the screen has it, its corner at (`x`, `y`). */
type Sprite = {
  of: string;
  picture: Cover | ImageBitmap | null;
  cover: Cover;
  photo: OffscreenCanvas;
  /** Its pixels, where its light is matched. */
  pixels: ImageData | null;
  x: number;
  y: number;
};

/** A stroke that smudges, as far as it has gone: what it makes of the screen's pixels goes from there. */
type Finger = {
  of: string;
  /** The pixels of the whole canvas, those there that it came near. */
  wet: Wet;
  there: Set<number>;
  finger: Smudge;
  /** How many of its points it went through. */
  done: number;
  /** The last of those. */
  last: readonly number[];
  on: Desk;
};

/** The whole pixels a box is on, and one more each way. */
function wholeRound({ x, y, width, height }: Rect): Rect {
  const [left, top] = [Math.floor(x) - 1, Math.floor(y) - 1];
  return {
    x: left,
    y: top,
    width: Math.ceil(x + width) + 1 - left,
    height: Math.ceil(y + height) + 1 - top,
  };
}

const crossing = (a: Rect, b: Rect): Rect | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

/** The box round two; the one there is of them. */
const around = (a?: Rect | null, b?: Rect | null): Rect | null => {
  if (!a || !b) return a ?? b ?? null;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

const isBoxes = (each: StrokeOnScreen | BoxesOnScreen): each is BoxesOnScreen =>
  'boxes' in each;

/** All but its points: what a stroke under the hand keeps as it goes on. */
const bare = ({ stroke, look, under, quiet, within }: StrokeOnScreen) => {
  const { points, pressure, tilt, ...rest } = stroke;
  const first = points.slice(0, 2);
  return JSON.stringify([rest, look, under, quiet, within?.box, first]);
};

/** All that a stroke's brush is over, as hard as it goes. */
const wholeTip = ({ stroke }: StrokeOnScreen): { stroke: Stroke } => {
  const { soft: _, cover: _cover, brush, ...rest } = stroke;
  return {
    stroke: {
      ...rest,
      size: stroke.size * 1.02,
      ...(brush ? { brush: { pressureSize: brush.pressureSize } } : {}),
    },
  };
};

/** Nothing is drawn. */
const BARE: SceneOnScreen = {
  view: { width: 0, height: 0, left: 0, top: 0, scaleX: 1, scaleY: 1 },
  size: { width: 0, height: 0 },
  base: null,
  laid: [],
  live: null,
  tint: { full: '', pale: '' },
};

export class OnScreen {
  private readonly out: CanvasRenderingContext2D;
  /** What the stage shows with what is laid on it. */
  private ground: Desk | null = null;
  /** What is laid alone. */
  private over: Desk | null = null;
  private brush: Desk | null = null;
  private desk: Desk | null = null;
  /** Where strokes go that show no picture, and their margins. */
  private full: Desk | null = null;
  private pale: Desk | null = null;
  private tinted = false;
  private readonly toned = new Map<string, { on: Desk; there: Set<number> }>();
  private finger: Finger | null = null;

  private scene: SceneOnScreen = BARE;
  private laid: readonly (StrokeOnScreen | BoxesOnScreen)[] = [];
  private waits: readonly StrokeOnScreen[] = [];
  private live: { of: string; points: number } | null = null;
  /** What is lifted as its light is matched, small: it stays while it is only moved. */
  private lift: {
    of: string;
    picture: Cover | ImageBitmap | null;
    cover: Cover;
    source: Uint8ClampedArray;
    mask: Uint8ClampedArray;
  } | null = null;
  /** Its soft rim with nothing of what was behind it. */
  private rim: {
    of: string;
    picture: Cover | ImageBitmap | null;
    cover: Cover;
    drawn: Cover;
  } | null = null;
  /** The same at the screen's own pixels, for all the places it is moved to. */
  private sprite: Omit<Sprite, 'x' | 'y'> | null = null;
  /** The photo without it where a layer has it, as the screen has that. */
  private without: { of: string; cleared: BoxesOnScreen; on: Desk } | null =
    null;
  /** The lines where it was, as the screen has them. */
  private hatch: {
    of: string;
    cover: Cover;
    canvas: OffscreenCanvas;
    at: Rect;
  } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available.');
    this.out = context;
  }

  /** Nothing is painted any more: the canvases go. */
  clear() {
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.scene = BARE;
    this.live = null;
    this.laid = [];
    this.waits = [];
    this.tinted = false;
    this.toned.clear();
    this.finger = null;
    this.ground = null;
    this.over = null;
    this.brush = null;
    this.desk = null;
    this.full = null;
    this.pale = null;
    this.lift = null;
    this.rim = null;
    this.sprite = null;
    this.without = null;
    this.hatch = null;
  }

  draw(scene: SceneOnScreen) {
    const before = this.scene === BARE ? null : this.scene;
    this.scene = scene;
    const { view, base, live } = scene;
    const all = { x: 0, y: 0, width: view.width, height: view.height };
    let dirty: Rect | null = null;
    if (
      !before ||
      before.base !== base ||
      JSON.stringify([before.view, before.size, before.tint]) !==
        JSON.stringify([view, scene.size, scene.tint])
    ) {
      this.begin(before);
      dirty = all;
    }
    const goesOn =
      scene.laid.length >= this.laid.length &&
      this.laid.every((each, i) => each === scene.laid[i]);
    if (!goesOn) {
      this.start();
      dirty = all;
    }
    for (const each of scene.laid.slice(this.laid.length)) {
      this.lay(each);
      dirty = all;
    }
    this.laid = scene.laid;
    const waits = scene.waits ?? [];
    if (
      dirty ||
      waits.length !== this.waits.length ||
      waits.some((each, i) => each !== this.waits[i])
    ) {
      this.tint(waits);
      dirty = all;
    }
    this.waits = waits;

    const of = live && bare(live);
    const points = live?.stroke.points.length ?? 0;
    const from = this.live?.of === of ? this.live.points : 0;
    this.live = live && of !== null ? { of, points } : null;
    // One that goes on is drawn from its last points; another, where it was too.
    const part =
      dirty ??
      this.movedIn(before?.live, live) ??
      (live && from && points >= from
        ? this.tailOf(live, from)
        : around(
            before?.live && this.tailOf(before.live),
            live && this.tailOf(live),
          ));
    if (part) this.compose(part, live);
  }

  /** New canvases for another view; the ones there are used again while they fit. */
  private begin(before: SceneOnScreen | null) {
    const { width, height } = this.scene.view;
    const fits =
      before && before.view.width === width && before.view.height === height;
    if (!fits) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.ground = desk(width, height, true);
      this.over = desk(width, height);
      this.brush = desk(width, height);
      this.desk = desk(width, height);
      this.full = null;
      this.pale = null;
    }
    this.start();
  }

  /** Nothing laid yet on what the stage shows. */
  private start() {
    const { width, height } = this.scene.view;
    this.laid = [];
    this.toned.clear();
    this.finger = null;
    for (const each of [this.ground, this.over]) {
      each?.context.clearRect(0, 0, width, height);
    }
    if (this.ground) this.drawPicture(this.ground.context, this.scene.base);
  }

  /** The whole photo's size on the screen, in its pixels. */
  private whole(): Size {
    const { view, size } = this.scene;
    return {
      width: size.width * view.scaleX,
      height: size.height * view.scaleY,
    };
  }

  /** A picture of the whole photo where the photo is, `by` pixels of the screen away. */
  private drawPicture(
    context: OffscreenCanvasRenderingContext2D,
    picture: ImageBitmap | OffscreenCanvas | null,
    by = { x: 0, y: 0 },
  ) {
    if (!picture) return;
    const { view } = this.scene;
    const { width, height } = this.whole();
    context.imageSmoothingEnabled = width / picture.width < SQUARES;
    context.drawImage(
      picture,
      view.left + by.x,
      view.top + by.y,
      width,
      height,
    );
    context.imageSmoothingEnabled = true;
  }

  /** The pixels of the canvas a box of the photo is on, whole ones; null when none. */
  private placed(box: PixelBox): Rect | null {
    const { view } = this.scene;
    const x = Math.floor(view.left + box.x * view.scaleX);
    const y = Math.floor(view.top + box.y * view.scaleY);
    const right = Math.ceil(view.left + (box.x + box.width) * view.scaleX);
    const bottom = Math.ceil(view.top + (box.y + box.height) * view.scaleY);
    return crossing(
      { x, y, width: right - x, height: bottom - y },
      { x: 0, y: 0, width: view.width, height: view.height },
    );
  }

  /** The pixels a stroke touches, `past` more each way, on the canvas or `beyond` it. */
  private boxOf(stroke: Stroke, past = 1, beyond = 0): Rect | null {
    const { view } = this.scene;
    const { width, height } = this.whole();
    const box = strokeBounds(stroke, width, height, past);
    const left = Math.round(view.left);
    const top = Math.round(view.top);
    return crossing(
      { ...box, x: box.x + left, y: box.y + top },
      {
        x: -beyond,
        y: -beyond,
        width: view.width + 2 * beyond,
        height: view.height + 2 * beyond,
      },
    );
  }

  /** Where the last points of the stroke under the hand are drawn again, now that more came; all of it without `from`. */
  private tailOf(each: StrokeOnScreen, from = 0): Rect | null {
    const { stroke, look, cover } = each;
    if (look.kind === 'lifted') return this.liftedIn(each, look);
    if (cover && (look.kind === 'paint' || look.kind === 'picture')) {
      const part = look.changed?.();
      if (!from || !look.changed) return this.pixelsOn(this.coverBox(cover));
      if (!part) return null;
      const { x, y, width, height } = cover.box;
      const box = {
        x: x + part.x * width,
        y: y + part.y * height,
        width: part.width * width,
        height: part.height * height,
      };
      return this.pixelsOn(this.coverBox({ ...cover, box }));
    }
    const points = stroke.points.slice(Math.max(0, from - 2 * TAIL));
    if (points.length < 2) return null;
    const margin = look.kind === 'tint' ? (look.margin ?? 0) : 0;
    const { width, height } = this.whole();
    const size = stroke.size + 2 * margin;
    const blur =
      ((size / 100) * Math.min(width, height) * (stroke.soft ?? 0)) / 400;
    return this.boxOf({ ...stroke, size, points }, 2 + FADED * blur);
  }

  /** What a cover is of, the photo's corner being the canvas's. */
  private drawCover(
    context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
    { canvas, box }: Cover,
  ) {
    const { width, height } = this.whole();
    context.drawImage(
      canvas,
      box.x * width,
      box.y * height,
      box.width * width,
      box.height * height,
    );
  }

  /** The box of the screen a cover is on, as `go` takes it. */
  private coverBox({ box }: Cover, go: Affine = IDENTITY_AFFINE): Rect {
    const { view, size } = this.scene;
    return boxThrough(onScreenAffine(go, view), {
      x: view.left + box.x * size.width * view.scaleX,
      y: view.top + box.y * size.height * view.scaleY,
      width: box.width * size.width * view.scaleX,
      height: box.height * size.height * view.scaleY,
    });
  }

  /** The pixels of the canvas a box of the screen is on, and one more each way. */
  private pixelsOn(box: Rect): Rect | null {
    const { view } = this.scene;
    return crossing(wholeRound(box), {
      x: 0,
      y: 0,
      width: view.width,
      height: view.height,
    });
  }

  /** Where something lifted is and was a move ago, when that is all that is another; null when it isn't. */
  private movedIn(
    before: StrokeOnScreen | null | undefined,
    now: StrokeOnScreen | null,
  ): Rect | null {
    const [a, b] = [before?.look, now?.look];
    if (a?.kind !== 'lifted' || b?.kind !== 'lifted') return null;
    const { cover } = now ?? {};
    const same =
      cover &&
      before?.cover === cover &&
      a.leaves === b.leaves &&
      a.match === b.match &&
      a.fringe === b.fringe &&
      a.picture === b.picture &&
      a.cleared?.picture === b.cleared?.picture &&
      JSON.stringify([a.cleared?.boxes, before.under]) ===
        JSON.stringify([b.cleared?.boxes, now?.under]);
    return same
      ? around(
          this.pixelsOn(this.coverBox(cover, a.go)),
          this.pixelsOn(this.coverBox(cover, b.go)),
        )
      : null;
  }

  /** The pixels of the canvas something lifted changes: where it is now, and where it was. */
  private liftedIn({ cover }: StrokeOnScreen, look: Lifted): Rect | null {
    if (!cover) return null;
    const on = (box: Rect) => this.pixelsOn(box);
    const cleared = (look.cleared?.boxes ?? []).reduce<Rect | null>(
      (all, box) => around(all, this.placed(box)),
      look.leaves ? on(this.coverBox(cover)) : null,
    );
    return around(on(this.coverBox(cover, look.go)), cleared);
  }

  /** The photo something is lifted off, through where it goes. */
  private drawThrough(
    context: OffscreenCanvasRenderingContext2D,
    cover: Cover,
    look: Lifted,
    laid = true,
  ) {
    const { view, base } = this.scene;
    const { go, picture } = look;
    const rim = this.rimOf(cover, look);
    context.save();
    context.transform(...onScreenAffine(go, view));
    if (picture) {
      context.translate(view.left, view.top);
      this.drawCover(context, picture);
    } else {
      this.drawPicture(context, base);
      if (laid && this.over) context.drawImage(this.over.canvas, 0, 0);
    }
    if (rim) {
      if (!picture) context.translate(view.left, view.top);
      context.globalAlpha = (look.fringe ?? 0) / 100;
      this.drawCover(context, rim);
    }
    context.restore();
  }

  /**
   * The color inside what is lifted, over its soft rim by how little of
   * that shows, as the layer has it (`recolored`): laid over the photo it is
   * lifted off. The colors are told on a small copy, as smooth as they are.
   * Made once for a view; none for one much larger than the screen.
   */
  private rimOf(cover: Cover, look: Lifted): Cover | null {
    const { view, base, size } = this.scene;
    if (!look.fringe) return null;
    const box = wholeRound(this.coverBox(cover));
    if (box.width * box.height > LARGEST) return null;
    const picture = look.picture ?? base;
    const of = JSON.stringify([view.scaleX, this.laid.length]);
    const { rim } = this;
    if (rim?.of === of && rim.picture === picture && rim.cover === cover) {
      return rim.drawn;
    }
    const short = Math.min(size.width * view.scaleX, size.height * view.scaleY);
    const cell = Math.max(1, ((FIRST_REACH / 100) * short) / CELLS);
    const wide = Math.ceil(box.width / cell);
    const high = Math.ceil(box.height / cell);
    const small = desk(wide, high, true);
    const read = (draw: () => void) => {
      small.context.setTransform(1, 0, 0, 1, 0, 0);
      small.context.clearRect(0, 0, wide, high);
      small.context.scale(wide / box.width, high / box.height);
      small.context.translate(-box.x, -box.y);
      draw();
      return small.context.getImageData(0, 0, wide, high);
    };
    const on = small.context;
    const still = { ...look, go: IDENTITY_AFFINE, fringe: 0 };
    const covered = read(() => this.drawCovered(on, cover, IDENTITY_AFFINE));
    const pixels = read(() => this.drawThrough(on, cover, still));
    const { data } = pixels;
    // All that isn't wholly in it takes a color, to be smooth between.
    const mask = new Uint8Array(wide * high);
    for (let i = 0; i < mask.length; i++) {
      mask[i] = covered.data[i * 4 + 3] < INSIDE ? 1 : 255;
      if (mask[i] === 1) data[i * 4 + 3] = 0;
    }
    const near = nearColors(data, mask, wide, high, short / cell);
    near.at.forEach((p, k) => {
      for (let c = 0; c < 3; c++) data[p * 4 + c] = near.colors[k * 3 + c];
      data[p * 4 + 3] = 255;
    });
    small.context.putImageData(pixels, 0, 0);
    const { canvas, context } = desk(box.width, box.height);
    context.drawImage(small.canvas, 0, 0, box.width, box.height);
    // What of it shows wholly stays the photo's own.
    context.globalCompositeOperation = 'destination-out';
    context.translate(-box.x, -box.y);
    this.drawCovered(context, cover, IDENTITY_AFFINE);
    const drawn = {
      canvas,
      box: {
        x: (box.x - view.left) / view.scaleX / size.width,
        y: (box.y - view.top) / view.scaleY / size.height,
        width: box.width / view.scaleX / size.width,
        height: box.height / view.scaleY / size.height,
      },
    };
    this.rim = { of, picture, cover, drawn };
    return drawn;
  }

  /** What covers it, through where it goes. */
  private drawCovered(
    context: OffscreenCanvasRenderingContext2D,
    cover: Cover,
    go: Affine,
  ) {
    const { view } = this.scene;
    context.save();
    context.transform(...onScreenAffine(go, view));
    context.translate(view.left, view.top);
    this.drawCover(context, cover);
    context.restore();
  }

  /**
   * What is lifted, drawn once for all the places it is moved to by whole
   * pixels of the screen, as at 100 %. Null between pixels, or for one much
   * larger than the screen.
   */
  private spriteOf(cover: Cover, look: Lifted): Sprite | null {
    const { view, base } = this.scene;
    const whole = (scale: number) =>
      scale >= 1 && Math.abs(scale - Math.round(scale)) < 1e-6;
    if (!whole(view.scaleX) || !whole(view.scaleY)) return null;
    const on = this.coverBox(cover, look.go);
    const box = wholeRound(on);
    if (box.width * box.height > LARGEST) return null;
    const of = JSON.stringify([
      look.go.slice(0, 4),
      (on.x - box.x).toFixed(3),
      (on.y - box.y).toFixed(3),
      view.scaleX,
      this.laid.length,
      look.match > 0,
      look.fringe,
    ]);
    const picture = look.picture ?? base;
    const { sprite } = this;
    if (
      sprite?.of === of &&
      sprite.picture === picture &&
      sprite.cover === cover
    ) {
      return { ...sprite, x: box.x, y: box.y };
    }
    const lit = look.match > 0;
    const { canvas, context } = desk(box.width, box.height, lit);
    context.translate(-box.x, -box.y);
    this.drawThrough(context, cover, look);
    context.globalCompositeOperation = 'destination-in';
    this.drawCovered(context, cover, look.go);
    const pixels = lit
      ? context.getImageData(0, 0, box.width, box.height)
      : null;
    this.sprite = { of, picture, cover, photo: canvas, pixels };
    return { ...this.sprite, x: box.x, y: box.y };
  }

  /** What is lifted, on the brush's canvas in `part`: the photo through where it goes, in the light there, and only what its cover is on. */
  private drawLifted(cover: Cover, look: Lifted, part: Rect): Desk | null {
    const { brush } = this;
    if (!brush) return null;
    const { context } = brush;
    const { x, y, width, height } = part;
    const sprite = this.spriteOf(cover, look);
    const light = () => {
      const box = withRound(this.coverBox(cover, look.go));
      return { box, light: this.lightOn(cover, look, smallOf(box)) };
    };
    if (sprite?.pixels) {
      const { box, light: by } = light();
      const { data, width: w, height: h } = sprite.pixels;
      const at = { data, width: w, height: h, x: sprite.x, y: sprite.y };
      context.putImageData(
        new ImageData(litIn(at, by, box, part), width, height),
        x,
        y,
      );
      return brush;
    }
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.clearRect(x, y, width, height);
    if (sprite) context.drawImage(sprite.photo, sprite.x, sprite.y);
    else {
      this.drawThrough(context, cover, look);
      if (look.match > 0) {
        const { box, light: by } = light();
        layLight(context, lightCanvases(by), box, part);
        // Clear stays clear.
        context.globalCompositeOperation = 'destination-in';
        this.drawThrough(context, cover, look, false);
      }
      context.globalCompositeOperation = 'destination-in';
      this.drawCovered(context, cover, look.go);
    }
    context.restore();
    return brush;
  }

  /** What takes the light of what is lifted to that of what is round it there. */
  private lightOn(cover: Cover, look: Lifted, small: Small) {
    const { view, base } = this.scene;
    const covered = (go: Affine) =>
      small.read((context) => this.drawCovered(context, cover, go));
    const of = JSON.stringify([
      look.go.slice(0, 4),
      small.width,
      small.height,
      view.scaleX,
      this.laid.length,
    ]);
    const picture = look.picture ?? base;
    if (
      this.lift?.of !== of ||
      this.lift.picture !== picture ||
      this.lift.cover !== cover
    ) {
      this.lift = {
        of,
        picture,
        cover,
        source: small.read((context) => this.drawThrough(context, cover, look)),
        mask: covered(look.go),
      };
    }
    const { source, mask } = this.lift;
    const target = small.read((context) => {
      this.drawPicture(context, base);
      if (this.over) context.drawImage(this.over.canvas, 0, 0);
      if (look.cleared) this.drawBoxes(context, look.cleared, false);
    });
    return lightOf(
      {
        target,
        source,
        mask,
        unknown: look.leaves ? covered(IDENTITY_AFFINE) : null,
      },
      small.width,
      small.height,
      look.match,
    );
  }

  /** A picture of the whole photo in some boxes of it; `whole`: none of them past the canvas. */
  private drawBoxes(
    context: OffscreenCanvasRenderingContext2D,
    { boxes, picture }: BoxesOnScreen,
    whole = true,
  ) {
    const { view } = this.scene;
    context.save();
    context.beginPath();
    for (const box of boxes) {
      const at = whole
        ? this.placed(box)
        : {
            x: view.left + box.x * view.scaleX,
            y: view.top + box.y * view.scaleY,
            width: box.width * view.scaleX,
            height: box.height * view.scaleY,
          };
      if (at) context.rect(at.x, at.y, at.width, at.height);
    }
    context.clip();
    this.drawPicture(context, picture);
    context.restore();
  }

  /** The photo without what is lifted where a layer has it, drawn once for a view. */
  private withoutOf(cleared: BoxesOnScreen): OffscreenCanvas {
    const { view } = this.scene;
    const of = JSON.stringify([view, cleared.boxes]);
    const { without } = this;
    if (without?.of !== of || without.cleared.picture !== cleared.picture) {
      const on = desk(view.width, view.height);
      this.drawBoxes(on.context, cleared);
      this.without = { of, cleared, on };
      return on.canvas;
    }
    return without.on.canvas;
  }

  /** The lines over where something was, drawn once for a view; null when that isn't on it. */
  private hatchOf(cover: Cover) {
    const { view, tint } = this.scene;
    const of = JSON.stringify([view, tint]);
    if (this.hatch?.of === of && this.hatch.cover === cover) return this.hatch;
    const at = this.pixelsOn(this.coverBox(cover));
    if (!at) return null;
    const { apart, wide } = HATCH;
    const { canvas, context } = desk(at.width, at.height);
    context.fillStyle = tint.pale;
    context.fillRect(0, 0, at.width, at.height);
    context.strokeStyle = tint.full;
    context.lineWidth = wide;
    context.beginPath();
    for (let x = apart / 2; x < at.width + at.height; x += apart) {
      context.moveTo(x, 0);
      context.lineTo(x - at.height, at.height);
    }
    context.stroke();
    context.globalCompositeOperation = 'destination-in';
    context.translate(-at.x, -at.y);
    this.drawCovered(context, cover, IDENTITY_AFFINE);
    this.hatch = { of, cover, canvas, at };
    return this.hatch;
  }

  /** A stroke's brush on a canvas, in `part` of it. */
  private paint(
    context: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
    { stroke, cover }: Pick<StrokeOnScreen, 'stroke' | 'cover'>,
    part: Rect,
    at: { left: number; top: number } = this.scene.view,
    color = '#000',
  ) {
    const { width, height } = this.whole();
    context.save();
    context.beginPath();
    context.rect(part.x, part.y, part.width, part.height);
    context.clip();
    context.translate(at.left, at.top);
    if (cover) {
      // Its pixels show as the photo's do.
      const across = (cover.box.width * width) / cover.canvas.width;
      context.imageSmoothingEnabled = across < SQUARES;
      context.imageSmoothingQuality = across > 1 ? 'low' : 'high';
      this.drawCover(context, cover);
      context.restore();
      return;
    }
    paintStrokes(context, [{ ...stroke, erase: false, color }], width, height, {
      boxed: true,
      within: { ...part, x: part.x - at.left, y: part.y - at.top },
    });
    context.restore();
  }

  /** What a canvas has in `part`, only as much of it as something covers there. */
  private cutTo(
    context: OffscreenCanvasRenderingContext2D,
    cover: Cover,
    { x, y, width, height }: Rect,
  ) {
    const { view } = this.scene;
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.globalCompositeOperation = 'destination-in';
    context.translate(view.left, view.top);
    this.drawCover(context, cover);
    context.restore();
  }

  /**
   * Draws what a stroke copies where it goes, on a canvas whose corner is
   * the stage's: straight across the photo, made larger or turned, from
   * another photo, or along a plane, where `part` is. Null when it copies
   * nothing that is there.
   */
  private copyOf({
    stroke,
    look,
  }: Pick<StrokeOnScreen, 'stroke' | 'look'>):
    | ((context: OffscreenCanvasRenderingContext2D, part: Rect) => void)
    | null {
    if (look.kind !== 'copy' && look.kind !== 'heal') return null;
    const { view, size, base } = this.scene;
    const { other, plane } = look;
    if (other) {
      const go = copiedThrough(stroke, size, { size: other.size, scale: 1 });
      if (!go) return null;
      return (context) => {
        const { width, height } = other.size;
        context.save();
        context.translate(view.left, view.top);
        context.scale(view.scaleX, view.scaleY);
        context.transform(...go);
        const across = Math.hypot(go[0], go[1]) * view.scaleX * width;
        context.imageSmoothingEnabled = across / other.picture.width < SQUARES;
        context.drawImage(other.picture, 0, 0, width, height);
        context.restore();
      };
    }
    if (!base) return null;
    const across = (context: OffscreenCanvasRenderingContext2D, go: Affine) => {
      context.save();
      context.transform(...onScreenAffine(go, view));
      this.drawPicture(context, base);
      if (this.over) context.drawImage(this.over.canvas, 0, 0);
      context.restore();
    };
    if (plane && !isFlatPlane(plane)) {
      const mover = strokeMover(stroke, plane, size.width, size.height);
      if (!mover) return null;
      return (context, part) => {
        // From the screen's pixels to where the photo's come from, a square at a time.
        const from = (x: number, y: number) =>
          mover([(x - view.left) / view.scaleX, (y - view.top) / view.scaleY]);
        for (let y = part.y; y < part.y + part.height; y += FLAT) {
          for (let x = part.x; x < part.x + part.width; x += FLAT) {
            const width = Math.min(FLAT, part.x + part.width - x);
            const height = Math.min(FLAT, part.y + part.height - y);
            const [mx, my] = [x + width / 2, y + height / 2];
            const [sx, sy] = from(mx, my);
            const [ax, ay] = from(mx + 1, my);
            const [dx, dy] = from(mx, my + 1);
            const [px, py] = [
              (mx - view.left) / view.scaleX,
              (my - view.top) / view.scaleY,
            ];
            const [a, b, c, d] = [
              (ax - sx) * view.scaleX,
              (ay - sy) * view.scaleX,
              (dx - sx) * view.scaleY,
              (dy - sy) * view.scaleY,
            ];
            const go = invertAffine([
              a,
              b,
              c,
              d,
              sx - a * px - c * py,
              sy - b * px - d * py,
            ]);
            if (!go?.every(Number.isFinite)) continue;
            context.save();
            context.beginPath();
            context.rect(x, y, width, height);
            context.clip();
            across(context, go);
            context.restore();
          }
        }
      };
    }
    if (stroke.fromTransform) {
      const go = copiedThrough(stroke, size);
      return go && ((context) => across(context, go));
    }
    const by = strokeShift(stroke, size.width, size.height);
    if (!by) return null;
    const shift = { x: -by.dx * view.scaleX, y: -by.dy * view.scaleY };
    return (context) => {
      this.drawPicture(context, base, shift);
      if (this.over) context.drawImage(this.over.canvas, shift.x, shift.y);
    };
  }

  /** The picture as `make` has it, where `part` is, worked out a square at a time and kept by `key`. */
  private filteredIn(
    key: string,
    part: Rect,
    make: (ground: Desk['context'], square: Rect) => ImageData,
  ): Desk | null {
    const { view } = this.scene;
    if (!this.ground) return null;
    let toned = this.toned.get(key);
    if (!toned) {
      toned = { on: desk(view.width, view.height), there: new Set() };
      this.toned.set(key, toned);
    }
    for (const { at, ...square } of this.squaresOf(part)) {
      if (toned.there.has(at)) continue;
      toned.there.add(at);
      const pixels = make(this.ground.context, square);
      toned.on.context.putImageData(pixels, square.x, square.y);
    }
    return toned.on;
  }

  /** The squares of the canvas a part of it is in, each by its number. */
  private squaresOf(part: Rect): (Rect & { at: number })[] {
    const { view } = this.scene;
    const across = Math.ceil(view.width / TILE);
    const squares: (Rect & { at: number })[] = [];
    const x1 = Math.floor((part.x + part.width - 1) / TILE);
    const y1 = Math.floor((part.y + part.height - 1) / TILE);
    for (let ty = Math.floor(part.y / TILE); ty <= y1; ty++) {
      for (let tx = Math.floor(part.x / TILE); tx <= x1; tx++) {
        const [x, y] = [tx * TILE, ty * TILE];
        squares.push({
          at: ty * across + tx,
          x,
          y,
          width: Math.min(TILE, view.width - x),
          height: Math.min(TILE, view.height - y),
        });
      }
    }
    return squares;
  }

  /** The picture toned as a stroke has it, where `part` is. */
  private tonedIn(tone: ToneMode, range: ToneRange, part: Rect): Desk | null {
    return this.filteredIn(
      `${tone} ${range}`,
      part,
      (ground, { x, y, width, height }) => {
        const pixels = ground.getImageData(x, y, width, height);
        toneBrush(pixels.data, tone, range, 1);
        return pixels;
      },
    );
  }

  /** The picture blurred or sharpened as a stroke has it, where `part` is. */
  private rubbedIn(
    mode: Exclude<RubMode, 'smudge'>,
    strength: number,
    part: Rect,
  ): Desk | null {
    const { view } = this.scene;
    const { width: across, height: down } = this.whole();
    const short = Math.min(across, down);
    const past = rubReach(mode, strength, short, view.scaleX);
    return this.filteredIn(
      `${mode} ${strength}`,
      part,
      (ground, { x, y, width, height }) => {
        const from = clipBox(
          {
            x: x - past,
            y: y - past,
            width: width + 2 * past,
            height: height + 2 * past,
          },
          view.width,
          view.height,
        ) ?? { x, y, width, height };
        const wet = wetOf(
          ground.getImageData(from.x, from.y, from.width, from.height).data,
          from,
        );
        const by = mode === 'blur' ? blurred : sharpened;
        const made = by(wet, strength, short, view.scaleX);
        return new ImageData(
          dryOf(made, { x, y, width, height }),
          width,
          height,
        );
      },
    );
  }

  /** What is there with a stroke smudged into it: only what it changed is there. It goes on from where it was. */
  private smudged(each: StrokeOnScreen): Desk | null {
    const { ground } = this;
    const { view } = this.scene;
    if (!ground) return null;
    const of = bare(each);
    const points = each.stroke.points.length / 2;
    const whole = this.whole();
    let now = this.finger;
    const goesOn =
      now?.of === of &&
      now.done <= points &&
      now.last.every((v, i, { length }) => {
        const at = 2 * (now?.done ?? 0) - length + i;
        return v === each.stroke.points[at];
      });
    if (!now || !goesOn) {
      const { width, height } = view;
      const wet: Wet = {
        x: 0,
        y: 0,
        width,
        height,
        data: new Uint16Array(width * height * 4),
      };
      const there = new Set<number>();
      const reads = (box: PixelBox) => {
        for (const { at, ...square } of this.squaresOf(box)) {
          if (there.has(at)) continue;
          there.add(at);
          const { x, y } = square;
          const { data } = ground.context.getImageData(
            x,
            y,
            square.width,
            square.height,
          );
          const part = wetOf(data, square);
          for (let row = 0; row < square.height; row++) {
            const from = row * square.width * 4;
            wet.data.set(
              part.data.subarray(from, from + square.width * 4),
              ((y + row) * width + x) * 4,
            );
          }
        }
      };
      now = {
        of,
        wet,
        there,
        finger: fingerOf(
          wet,
          each.stroke,
          Math.min(whole.width, whole.height),
          reads,
        ),
        done: 0,
        last: [],
        on: desk(width, height),
      };
      this.finger = now;
    }
    const boxes = goThrough(now.finger, each.stroke, now.done, whole, view);
    now.done = points;
    now.last = each.stroke.points.slice(-2);
    for (const box of boxes) {
      const pixels = new ImageData(dryOf(now.wet, box), box.width, box.height);
      now.on.context.putImageData(pixels, box.x, box.y);
    }
    return now.on;
  }

  /** Whether a stroke shows a picture, or only where it goes. */
  private shows(each: StrokeOnScreen): boolean {
    const { look } = each;
    if (look.kind === 'tint') return false;
    if (look.kind === 'picture') return true;
    if (look.kind === 'paint') return !!each.cover;
    if (look.kind === 'lifted') return !!(look.picture ?? this.scene.base);
    if (!this.scene.base) return false;
    return look.kind === 'tone' || look.kind === 'rub' || !!this.copyOf(each);
  }

  /** What a stroke paints, on the desk, in `part`: the picture it has there through its brush. */
  private onDesk(each: StrokeOnScreen, part: Rect) {
    const { look, under } = each;
    const { desk: on, brush } = this;
    if (!on || !brush) return null;
    const { context } = on;
    const { x, y, width, height } = part;
    const clear = () => {
      for (const box of under ?? []) {
        const at = this.placed(box);
        if (at) context.clearRect(at.x, at.y, at.width, at.height);
      }
    };
    if (look.kind === 'lifted') {
      const { cover } = each;
      const drawn = cover && this.drawLifted(cover, look, part);
      if (!drawn) return null;
      const hatch = look.leaves ? this.hatchOf(cover) : null;
      const lines = hatch && crossing(hatch.at, part) ? hatch : null;
      if (!lines && !look.cleared && !under?.length) return drawn;
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      context.clearRect(x, y, width, height);
      if (lines) context.drawImage(lines.canvas, lines.at.x, lines.at.y);
      if (look.cleared) {
        // Under the lines, where there are any yet.
        context.globalCompositeOperation = 'destination-over';
        context.drawImage(this.withoutOf(look.cleared), 0, 0);
        context.globalCompositeOperation = 'source-over';
      }
      context.drawImage(drawn.canvas, 0, 0);
      clear();
      context.restore();
      return on;
    }
    const { rub = 'smudge', strength = 50 } = each.stroke;
    const drags = look.kind === 'rub' && rub === 'smudge';
    brush.context.clearRect(x, y, width, height);
    // What was dragged is as soft as it is already: all of it shows.
    this.paint(brush.context, drags ? wholeTip(each) : each, part);
    if (each.within) this.cutTo(brush.context, each.within, part);
    if (look.kind === 'paint' && !under?.length) return brush;
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.clearRect(x, y, width, height);
    if (look.kind === 'tone') {
      const toned = this.tonedIn(look.tone, look.range, part);
      if (toned) context.drawImage(toned.canvas, 0, 0);
    } else if (look.kind === 'rub') {
      const rubbed =
        rub === 'smudge'
          ? this.smudged(each)
          : this.rubbedIn(rub, strength, part);
      if (rubbed) context.drawImage(rubbed.canvas, 0, 0);
    } else if (look.kind === 'picture') {
      this.drawPicture(context, look.picture);
    } else if (look.kind === 'paint') {
      context.drawImage(brush.canvas, 0, 0);
    } else this.copyOf(each)?.(context, part);
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(brush.canvas, 0, 0);
    context.globalCompositeOperation = 'source-over';
    clear();
    context.restore();
    return on;
  }

  /** The tint's canvases, made as something is first tinted. */
  private tints(): { full: Desk; pale: Desk } {
    const { width, height } = this.scene.view;
    this.full ??= desk(width, height);
    this.pale ??= desk(width, height);
    this.tinted = true;
    return { full: this.full, pale: this.pale };
  }

  /** Where the strokes go that show no picture there: of those laid, and those that wait. */
  private tint(waits: readonly StrokeOnScreen[]) {
    const { width, height } = this.scene.view;
    this.tinted = false;
    this.full?.context.clearRect(0, 0, width, height);
    this.pale?.context.clearRect(0, 0, width, height);
    for (const each of this.laid) {
      if (isBoxes(each)) continue;
      if (!this.shows(each)) this.layTint(each);
      else if (each.under?.length && !each.quiet)
        this.layTint(each, each.under);
    }
    for (const each of waits) this.layTint(each);
  }

  /** A stroke let go of, on what the next ones are painted on. */
  private lay(each: StrokeOnScreen | BoxesOnScreen) {
    this.layOn(each);
    // The picture under what comes next is another one now.
    this.toned.clear();
    this.finger = null;
  }

  private layOn(each: StrokeOnScreen | BoxesOnScreen) {
    const { ground, over } = this;
    if (!ground || !over) return;
    if (isBoxes(each)) {
      for (const { context } of [ground, over]) this.drawBoxes(context, each);
      return;
    }
    if (!this.shows(each)) return;
    if (each.look.kind === 'heal') {
      this.layHealed(each);
      return;
    }
    const part =
      each.look.kind === 'lifted'
        ? this.liftedIn(each, each.look)
        : each.cover
          ? this.pixelsOn(this.coverBox(each.cover))
          : this.boxOf(each.stroke, 2);
    const on = part && this.onDesk(each, part);
    if (!on) return;
    const { x, y, width, height } = part;
    for (const { context } of [ground, over]) {
      context.drawImage(on.canvas, x, y, width, height, x, y, width, height);
    }
  }

  /** Where a stroke goes, on the tint; in `boxes` of the photo alone when given. */
  private layTint(
    { stroke, look, cover }: StrokeOnScreen,
    boxes?: readonly PixelBox[],
  ) {
    const margin = look.kind === 'tint' ? (look.margin ?? 0) : 0;
    const wide = { ...stroke, size: stroke.size + 2 * margin };
    const part = this.boxOf(wide, 2);
    if (!part) return;
    const { full, pale } = this.tints();
    const parts = boxes
      ? boxes.flatMap((box) => {
          const at = this.placed(box);
          return (at && crossing(at, part)) ?? [];
        })
      : [part];
    for (const each of parts) {
      if (margin) this.paint(pale.context, { stroke: wide }, each);
      this.paint(full.context, { stroke, cover }, each);
    }
  }

  /** A stroke healed: the picture it copies, its color met with what is round it. */
  private layHealed(each: StrokeOnScreen) {
    const { stroke, under, cover } = each;
    const { ground, over } = this;
    const { view, base } = this.scene;
    const copy = this.copyOf(each);
    // The engine's own box, where a pixel is one of the screen: the light goes
    // from coarse to fine by its corner.
    const box = this.boxOf(stroke, EDGE, PAST);
    if (!ground || !over || !copy || !box || !base) return;
    const { x, y, width, height } = box;
    const read = (draw: typeof copy): Pixels => {
      const { context } = desk(width, height, true);
      context.translate(-x, -y);
      draw(context, box);
      const { data } = context.getImageData(0, 0, width, height);
      return { width, height, data };
    };
    const there = read((context) => {
      this.drawPicture(context, base);
      context.drawImage(over.canvas, 0, 0);
    });
    const brush = desk(width, height, true);
    this.paint(
      brush.context,
      { stroke, cover },
      { x: 0, y: 0, width, height },
      { left: view.left - x, top: view.top - y },
    );
    const { data: covered } = brush.context.getImageData(0, 0, width, height);
    const hole = new Uint8Array(width * height);
    for (let i = 0; i < hole.length; i++) {
      hole[i] = covered[i * 4 + 3] > FAINT ? 1 : 0;
    }
    const healed = healPatch(there, read(copy), hole);
    const on = desk(width, height);
    const image = on.context.createImageData(width, height);
    image.data.set(healed.data);
    on.context.putImageData(image, 0, 0);
    on.context.globalCompositeOperation = 'destination-in';
    on.context.drawImage(brush.canvas, 0, 0);
    for (const each of under ?? []) {
      const at = this.placed(each);
      if (at) on.context.clearRect(at.x - x, at.y - y, at.width, at.height);
    }
    for (const { context } of [ground, over]) {
      context.drawImage(on.canvas, x, y);
    }
  }

  /** What shows, in `part`: what is laid, the stroke under the hand, and where those go that show nothing yet. */
  private compose(part: Rect, live: StrokeOnScreen | null) {
    const { out, over, desk: on } = this;
    if (!over || !on) return;
    const { x, y, width, height } = part;
    const copy = (from: OffscreenCanvas) =>
      out.drawImage(from, x, y, width, height, x, y, width, height);
    out.clearRect(x, y, width, height);
    if (this.laid.length) copy(over.canvas);
    const shows = !!live && this.shows(live);
    if (
      live?.look.kind === 'paint' &&
      shows &&
      !live.under?.length &&
      !live.within
    ) {
      this.paint(out, live, part);
    } else if (live && shows) {
      const drawn = this.onDesk(live, part);
      if (drawn) copy(drawn.canvas);
    }
    const tinted = live && (shows ? !!live.under?.length && !live.quiet : true);
    if (!this.tinted && !tinted) return;
    const { tint } = this.scene;
    const margin = live?.look.kind === 'tint' ? (live.look.margin ?? 0) : 0;
    const { context } = on;
    const lay = (which: 'pale' | 'full') => {
      const laid = this[which];
      context.clearRect(x, y, width, height);
      if (laid && this.tinted) {
        context.drawImage(
          laid.canvas,
          x,
          y,
          width,
          height,
          x,
          y,
          width,
          height,
        );
      }
      if (live && tinted && (which === 'full' || margin)) {
        const { stroke, cover } = live;
        const drawn =
          which === 'full'
            ? { stroke, cover }
            : { stroke: { ...stroke, size: stroke.size + 2 * margin } };
        const parts = shows
          ? (live.under ?? []).flatMap((box) => {
              const at = this.placed(box);
              return (at && crossing(at, part)) ?? [];
            })
          : [part];
        for (const each of parts) this.paint(context, drawn, each);
        if (live.within) this.cutTo(context, live.within, part);
      }
      context.save();
      context.globalCompositeOperation = 'source-in';
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      context.fillStyle = tint[which];
      context.fillRect(x, y, width, height);
      context.restore();
      copy(on.canvas);
    };
    if (margin || this.pale) lay('pale');
    lay('full');
  }
}
