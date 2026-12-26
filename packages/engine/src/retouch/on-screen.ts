import { type Affine, IDENTITY_AFFINE } from '../core/affine';
import { paintStrokes } from '../core/paint-strokes';
import type { Rect, Size, Stroke, ToneMode, ToneRange } from '../core/types';
import { EDGE, FAINT } from '../layers/heal/reach';
import type { EdgeView } from '../selection/edge';
import {
  boxThrough,
  layLight,
  lightCanvases,
  lightOf,
  onScreenAffine,
  type Small,
  smallOf,
  withRound,
} from './lifted';
import { healPatch } from './membrane';
import type { PixelBox, Pixels } from './pixels';
import { strokeBounds, strokeShift } from './strokes';
import { toneBrush } from './tone';

/*
 * What a hand paints on the photo as it will be, before the photo is drawn
 * with it: worked out in the window from the picture the stage shows, in
 * the screen's own pixels and only where the photo is on it, so a stroke
 * follows the hand however large the photo is. The strokes let go of stay
 * laid until the photo is drawn with them (`docs/build/items/S-30.md`).
 */

/** How a stroke shows. */
export type StrokeLook =
  /** The picture from where it copies; `heal`: its color met where it is laid. */
  | { kind: 'copy' }
  | { kind: 'heal' }
  | { kind: 'tone'; tone: ToneMode; range: ToneRange }
  /** Another picture of the whole photo, through the brush. */
  | { kind: 'picture'; picture: ImageBitmap | OffscreenCanvas }
  /** Where it goes only, `margin` (% of the shorter side) more each way paler. */
  | { kind: 'tint'; margin?: number }
  | Lifted;

/** What is in its `cover`, off the photo and on its way: put down where `go` takes the photo's pixels. */
export type Lifted = {
  kind: 'lifted';
  go: Affine;
  /** Where it was is yet to be filled: hatched, so nothing shows there that it won't be. */
  leaves: boolean;
  /** How far its light goes to what is round it, 0–1. */
  match: number;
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
const HATCH = { apart: 8, wide: 1.5 };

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
const bare = ({ stroke, look, under, quiet }: StrokeOnScreen) => {
  const { points, pressure, ...rest } = stroke;
  return JSON.stringify([rest, look, under, quiet, points.slice(0, 2)]);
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
  private hatch: { tint: string; pattern: CanvasPattern } | null = null;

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
    this.ground = null;
    this.over = null;
    this.brush = null;
    this.desk = null;
    this.full = null;
    this.pale = null;
    this.lift = null;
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
    const { stroke, look } = each;
    if (look.kind === 'lifted') return this.liftedIn(each, look);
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
    context: OffscreenCanvasRenderingContext2D,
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

  /** The pixels of the canvas something lifted changes: where it is now, and where it was. */
  private liftedIn({ cover }: StrokeOnScreen, look: Lifted): Rect | null {
    if (!cover) return null;
    const { view } = this.scene;
    const on = (box: Rect) => {
      const [x, y] = [Math.floor(box.x) - 1, Math.floor(box.y) - 1];
      const right = Math.ceil(box.x + box.width) + 1;
      const bottom = Math.ceil(box.y + box.height) + 1;
      return crossing(
        { x, y, width: right - x, height: bottom - y },
        { x: 0, y: 0, width: view.width, height: view.height },
      );
    };
    const cleared = (look.cleared?.boxes ?? []).reduce<Rect | null>(
      (all, box) => around(all, this.placed(box)),
      look.leaves ? on(this.coverBox(cover)) : null,
    );
    return around(on(this.coverBox(cover, look.go)), cleared);
  }

  /** What is lifted, on the brush's canvas in `part`: the photo through where it goes, in the light there, and only what its cover is on. */
  private drawLifted(cover: Cover, look: Lifted, part: Rect): Desk | null {
    const { brush, over } = this;
    if (!brush || !over) return null;
    const { view } = this.scene;
    const { context } = brush;
    const { x, y, width, height } = part;
    const through = onScreenAffine(look.go, view);
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.clearRect(x, y, width, height);
    const photo = (on: OffscreenCanvasRenderingContext2D, laid = true) => {
      on.save();
      on.transform(...through);
      if (look.picture) {
        on.translate(view.left, view.top);
        this.drawCover(on, look.picture);
      } else {
        this.drawPicture(on, this.scene.base);
        if (laid) on.drawImage(over.canvas, 0, 0);
      }
      on.restore();
    };
    photo(context);
    if (look.match > 0) {
      const box = withRound(this.coverBox(cover, look.go));
      const small = smallOf(box);
      const light = this.lightOn(cover, look, small, photo);
      layLight(context, lightCanvases(light, small), box, part);
      // Clear stays clear.
      context.globalCompositeOperation = 'destination-in';
      photo(context, false);
    }
    context.globalCompositeOperation = 'destination-in';
    context.transform(...through);
    context.translate(view.left, view.top);
    this.drawCover(context, cover);
    context.restore();
    return brush;
  }

  /** What takes the light of what is lifted to that of what is round it there. */
  private lightOn(
    cover: Cover,
    look: Lifted,
    small: Small,
    photo: (context: OffscreenCanvasRenderingContext2D) => void,
  ) {
    const { view, base } = this.scene;
    const through = onScreenAffine(look.go, view);
    const covered = (go: Affine) =>
      small.read((context) => {
        context.transform(...go);
        context.translate(view.left, view.top);
        this.drawCover(context, cover);
      });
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
        source: small.read(photo),
        mask: covered(through),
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

  /** The lines over where something was, on a canvas, in `part`. */
  private drawHatch(
    context: OffscreenCanvasRenderingContext2D,
    cover: Cover,
    { x, y, width, height }: Rect,
  ) {
    const { view, tint } = this.scene;
    const { apart, wide } = HATCH;
    if (this.hatch?.tint !== tint.full) {
      const tile = desk(apart, apart);
      const { context: on } = tile;
      on.strokeStyle = tint.full;
      on.lineWidth = wide;
      on.lineCap = 'square';
      on.beginPath();
      for (const by of [-apart, 0, apart]) {
        on.moveTo(by, apart);
        on.lineTo(by + apart, 0);
      }
      on.stroke();
      const pattern = context.createPattern(tile.canvas, 'repeat');
      if (!pattern) return;
      this.hatch = { tint: tint.full, pattern };
    }
    for (const fill of [tint.pale, this.hatch.pattern]) {
      context.fillStyle = fill;
      context.fillRect(x, y, width, height);
    }
    context.save();
    context.globalCompositeOperation = 'destination-in';
    context.translate(view.left, view.top);
    this.drawCover(context, cover);
    context.restore();
  }

  /** A stroke's brush on a canvas, in `part` of it. */
  private paint(
    context: OffscreenCanvasRenderingContext2D,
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

  /** How far the picture is moved for a stroke to have what it copies under it, in pixels of the screen; null when it copies none. */
  private shiftOf(stroke: Stroke): { x: number; y: number } | null {
    const { view, size } = this.scene;
    if (stroke.fromTransform) return null;
    const by = strokeShift(stroke, size.width, size.height);
    return by && { x: -by.dx * view.scaleX, y: -by.dy * view.scaleY };
  }

  /** The picture toned as a stroke has it, where `part` is. */
  private tonedIn(tone: ToneMode, range: ToneRange, part: Rect): Desk | null {
    const { view } = this.scene;
    if (!this.ground) return null;
    const key = `${tone} ${range}`;
    let toned = this.toned.get(key);
    if (!toned) {
      toned = { on: desk(view.width, view.height), there: new Set() };
      this.toned.set(key, toned);
    }
    const across = Math.ceil(view.width / TILE);
    const [x0, y0] = [Math.floor(part.x / TILE), Math.floor(part.y / TILE)];
    const x1 = Math.floor((part.x + part.width - 1) / TILE);
    const y1 = Math.floor((part.y + part.height - 1) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const at = ty * across + tx;
        if (toned.there.has(at)) continue;
        toned.there.add(at);
        const pixels = this.ground.context.getImageData(
          tx * TILE,
          ty * TILE,
          Math.min(TILE, view.width - tx * TILE),
          Math.min(TILE, view.height - ty * TILE),
        );
        toneBrush(pixels.data, tone, range, 1);
        toned.on.context.putImageData(pixels, tx * TILE, ty * TILE);
      }
    }
    return toned.on;
  }

  /** Whether a stroke shows a picture, or only where it goes. */
  private shows({ stroke, look }: StrokeOnScreen): boolean {
    if (look.kind === 'tint') return false;
    if (look.kind === 'picture') return true;
    if (look.kind === 'lifted') return !!(look.picture ?? this.scene.base);
    if (!this.scene.base) return false;
    return look.kind === 'tone' || !!this.shiftOf(stroke);
  }

  /** What a stroke paints, on the desk, in `part`: the picture it has there through its brush. */
  private onDesk(each: StrokeOnScreen, part: Rect) {
    const { stroke, look, under } = each;
    const { desk: on, brush, over } = this;
    if (!on || !brush || !over) return null;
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
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      context.clearRect(x, y, width, height);
      if (look.leaves) this.drawHatch(context, cover, part);
      if (look.cleared) {
        // Under the lines, where there are any yet.
        context.globalCompositeOperation = 'destination-over';
        this.drawBoxes(context, look.cleared);
        context.globalCompositeOperation = 'source-over';
      }
      context.drawImage(drawn.canvas, 0, 0);
      clear();
      context.restore();
      return on;
    }
    brush.context.clearRect(x, y, width, height);
    this.paint(brush.context, each, part);
    context.save();
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
    context.clearRect(x, y, width, height);
    if (look.kind === 'tone') {
      const toned = this.tonedIn(look.tone, look.range, part);
      if (toned) context.drawImage(toned.canvas, 0, 0);
    } else if (look.kind === 'picture') {
      this.drawPicture(context, look.picture);
    } else {
      const by = this.shiftOf(stroke);
      if (by) {
        this.drawPicture(context, this.scene.base, by);
        context.drawImage(over.canvas, by.x, by.y);
      }
    }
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
    const { ground, over } = this;
    if (!ground || !over) return;
    // The picture under a tone is another one now.
    this.toned.clear();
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
  private layHealed({ stroke, under, cover }: StrokeOnScreen) {
    const { ground, over } = this;
    const { view, base } = this.scene;
    const by = this.shiftOf(stroke);
    const box = this.boxOf(stroke, EDGE + 1, PAST);
    if (!ground || !over || !by || !box || !base) return;
    const { x, y, width, height } = box;
    const read = (shift: { x: number; y: number }): Pixels => {
      const { context } = desk(width, height, true);
      context.translate(-x, -y);
      this.drawPicture(context, base, shift);
      context.drawImage(over.canvas, shift.x, shift.y);
      const { data } = context.getImageData(0, 0, width, height);
      return { width, height, data };
    };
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
    const healed = healPatch(read({ x: 0, y: 0 }), read(by), hole);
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
    copy(over.canvas);
    const shows = !!live && this.shows(live);
    if (live && shows) {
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
