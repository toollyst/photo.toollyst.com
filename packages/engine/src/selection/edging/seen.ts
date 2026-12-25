import type { Size } from '../../core/types';
import type { PixelBox } from '../../retouch/pixels';
import type { EdgeStroke } from './brushes';
import { tilesUnder } from './capsules';
import { firmer } from './contrast';
import { laidSize } from './edged';
import { evened, evenReach } from './even';
import { feathered } from './feather';
import { findUnder } from './find';
import { edgeMoved } from './move';
import {
  NO_NOISE,
  type NoiseTable,
  noiseTable,
  type PhotoNoise,
} from './noise';
import { onlyIn, PixelBlocks } from './pixels';
import { finish, type MaskPart, type ReadPixels, type Steps } from './plane';
import { foundAgain } from './radius';
import {
  boxesOf,
  type EdgeLook,
  FARTHEST,
  grown,
  holds,
  pictureFor,
  pictureWillDo,
  type SeenAt,
  type SeenPicture,
} from './seen-at';
import { ShrunkPaint, shrinking, shrunkPixels } from './shrink';
import { Specks } from './specks';
import {
  blankTile,
  type Laying,
  laidOver,
  laidSwath,
  PAINTED,
  type PaintedTile,
  paintTile,
  readPainted,
  strokeSwath,
  type TileOf,
  tiredAt,
} from './strokes';

/*
 * A selection's edge as a hand refines it: only what of the photo is on the
 * stage, as large as it shows there and never larger than it is, so a move
 * of the hand costs the screen's size. The same steps as the whole takes
 * (`edged.ts`), on a part with room round it; at the photo's own size it
 * says what the whole will. What was painted before is as the whole last
 * found it, and strokes since are found here. Pure: a selection worker
 * runs it, Vitest checks it in Node.
 */

type Stage = { of: string; part: MaskPart };

const sizeName = ({ width, height }: Size) => `${width}×${height}`;

/** A part of a part: the very same when it is all of it. */
function cut(part: MaskPart, box: PixelBox): MaskPart {
  const { x, y, width, height } = box;
  if (
    part.x === x &&
    part.y === y &&
    part.width === width &&
    part.height === height
  ) {
    return part;
  }
  const data = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) {
    const from = (y + j - part.y) * part.width + x - part.x;
    data.set(part.data.subarray(from, from + width), j * width);
  }
  return { data, x, y, width, height, of: part.of };
}

const all = (data: MaskPart['data'], of: Size): MaskPart => ({
  data,
  x: 0,
  y: 0,
  ...of,
  of,
});

/** One selection's edge under a hand. */
export class SeenEdge {
  private tiles: ReadonlyMap<number, PaintedTile> = new Map();
  private shrunkTiles: ShrunkPaint | null = null;
  private picture: (SeenPicture & { blocks: PixelBlocks | null }) | null = null;
  /** All of the picture, straight RGBA, when it isn't the one that shows: parts of it are made here. */
  private wholePicture: Uint8Array | Uint8ClampedArray | null = null;
  /** The first mask at the size last worked in, and its pieces. */
  private small: { name: string; first: Uint8Array; specks: Specks } | null =
    null;
  private readonly stages = new Map<string, Stage>();
  /** Strokes found here, on what is painted, one after another. */
  private pending: {
    of: string;
    names: string[];
    after: Map<number, PaintedTile>[];
  } | null = null;
  /** The noise of the picture, as large as that is; and in one made smaller. */
  private noise: PhotoNoise = NO_NOISE;
  private readonly tables = new Map<number, NoiseTable | null>();
  /** Counts what is painted, and the pictures. */
  private paintedAt = 0;
  private pictureAt = 0;

  constructor(
    readonly size: Size,
    /** The mask before any of it, a byte a pixel. */
    readonly first: Uint8Array | Uint8ClampedArray,
    /** Where the picture lies in the one it was first refined on. */
    readonly at: Laying,
  ) {}

  /** Bytes of what it is given whole, which another of the same edge shares. */
  get given(): number {
    const painted = this.tiles.size * 4 * PAINTED * PAINTED;
    const picture = this.wholePicture?.byteLength ?? 0;
    return this.first.byteLength + painted + picture;
  }

  /** Bytes of what it made of that. */
  get made(): number {
    let sum = this.picture?.data.byteLength ?? 0;
    sum +=
      (this.small?.first.byteLength ?? 0) + (this.small?.specks.bytes ?? 0);
    for (const { part } of this.stages.values()) sum += part.data.byteLength;
    return sum;
  }

  /** What is painted on it as the whole has it, by tile. */
  paints(tiles: ReadonlyMap<number, PaintedTile>) {
    this.tiles = tiles;
    this.shrunkTiles?.painted(tiles);
    this.pending = null;
    this.paintedAt++;
  }

  /** The part of the picture it is found again in, from now on. */
  looksAt(picture: SeenPicture | null) {
    this.wholePicture = null;
    this.see(picture);
  }

  /** The whole picture it is found again in, from now on. */
  looksAtAll(data: Uint8Array | Uint8ClampedArray) {
    this.wholePicture = data;
    this.see(null);
  }

  /** The picture another looks at, from now on: the same photo's edge, refined on another mask. */
  looksAs({ wholePicture, picture, noise }: SeenEdge) {
    this.wholePicture = wholePicture;
    this.noise = noise;
    this.tables.clear();
    this.see(picture);
  }

  /** The noise of the picture it is found again in, from now on. */
  noisy(noise: PhotoNoise) {
    this.noise = noise;
    this.tables.clear();
    this.pictureAt++;
  }

  /** The noise of the picture made `by` its size. */
  private noiseAt(by: number): NoiseTable | null {
    let table = this.tables.get(by);
    if (table === undefined) {
      table = noiseTable(this.noise, by);
      this.tables.set(by, table);
    }
    return table;
  }

  private see(picture: SeenPicture | null) {
    this.picture = picture && { ...picture, blocks: null };
    this.pictureAt++;
  }

  private *stage(
    name: string,
    of: string,
    box: PixelBox,
    make: () => Steps<MaskPart>,
  ): Steps<MaskPart> {
    const known = this.stages.get(name);
    if (known?.of === of && holds(known.part, box)) return known.part;
    this.stages.delete(name);
    const part = yield* make();
    this.stages.set(name, { of, part });
    return part;
  }

  /** The first mask made `of` a size. */
  private *smallFirst(of: Size) {
    const name = sizeName(of);
    if (this.small?.name !== name) {
      this.small = null;
      this.stages.clear();
      this.pending = null;
      const first =
        of.width === this.size.width && of.height === this.size.height
          ? new Uint8Array(
              this.first.buffer,
              this.first.byteOffset,
              this.first.byteLength,
            )
          : yield* shrinking(this.first, this.size, of);
      this.small = { name, first, specks: new Specks(all(first, of)) };
    }
    return this.small;
  }

  /** The picture's pixels, where it is laid `at` that size. */
  private pixels(of: Size, at: Laying): PixelBlocks {
    const { picture } = this;
    if (!picture || sizeName(picture.of) !== sizeName(of)) {
      throw new Error('This edge has no picture to be found in.');
    }
    if (!picture.blocks) {
      const { data, box } = picture;
      const read: ReadPixels = ({ x, y, width, height }) => {
        const out = new Uint8Array(width * height * 4);
        for (let j = 0; j < height; j++) {
          const from = ((y + j) * box.width + x) * 4;
          out.set(data.subarray(from, from + width * 4), j * width * 4);
        }
        return out;
      };
      picture.blocks = new PixelBlocks(
        laidSize(of, at),
        onlyIn(read, { ...box, x: box.x + at.x, y: box.y + at.y }),
      );
    }
    return picture.blocks;
  }

  /** What is painted, at a size, by tile. */
  private tileOf(of: Size): TileOf {
    if (sizeName(of) === sizeName(this.size)) {
      return (number) => this.tiles.get(number);
    }
    if (!this.shrunkTiles || sizeName(this.shrunkTiles.of) !== sizeName(of)) {
      this.shrunkTiles = new ShrunkPaint(this.size, of, this.tiles);
    }
    const shrunkTiles = this.shrunkTiles;
    return (number) => shrunkTiles.tile(number);
  }

  /** What is painted once these strokes are too, as far as a box shows it. */
  private *painted(
    strokes: readonly EdgeStroke[],
    smooth: MaskPart,
    box: PixelBox,
    laid: Laying,
    of: string,
  ): Steps<TileOf> {
    const size = smooth.of;
    const base = this.tileOf(size);
    if (!strokes.length) return base;
    const names = strokes.map(
      ({ brush, size: wide, points }) => `${brush} ${wide} ${points.join(' ')}`,
    );
    const name = `${of} ${box.x} ${box.y} ${box.width} ${box.height}`;
    if (this.pending?.of !== name) {
      this.pending = { of: name, names: [], after: [] };
    }
    const { pending } = this;
    let known = 0;
    // Left half way, those after that aren't found.
    const found = Math.min(names.length, pending.after.length);
    while (known < found && pending.names[known] === names[known]) known++;
    pending.names = names;
    pending.after.length = known;
    for (let i = known; i < strokes.length; i++) {
      const before = pending.after[i - 1];
      const after = new Map(before);
      const tileOf: TileOf = (number) => before?.get(number) ?? base(number);
      yield* this.stroke(strokes[i], smooth, box, laid, tileOf, after);
      pending.after.push(after);
    }
    const last = pending.after[strokes.length - 1];
    return (number) => last.get(number) ?? base(number);
  }

  private *stroke(
    stroke: EdgeStroke,
    smooth: MaskPart,
    box: PixelBox,
    at: Laying,
    tileOf: TileOf,
    after: Map<number, PaintedTile>,
  ): Steps<void> {
    const size = smooth.of;
    const whole = strokeSwath(stroke, size);
    // What is far off the stage changes nothing on it.
    const room = whole.reach * 4 + 2;
    const swath = {
      ...whole,
      pieces: whole.pieces.filter(
        ({ ax, ay, bx, by }) =>
          Math.max(ax, bx) > box.x - room &&
          Math.min(ax, bx) < box.x + box.width + room &&
          Math.max(ay, by) > box.y - room &&
          Math.min(ay, by) < box.y + box.height + room,
      ),
    };
    if (!swath.pieces.length) return;
    const finds = stroke.brush === 'find';
    const pixels = finds ? this.pixels(size, at) : null;
    const lies = { ...smooth, x: smooth.x + at.x, y: smooth.y + at.y };
    const found = pixels
      ? yield* findUnder(
          laidSwath(swath, at),
          readPainted(lies, size, at, tileOf),
          tiredAt(size, at, tileOf),
          pixels,
          this.noiseAt(size.width / this.size.width),
        )
      : null;
    if (finds && !found) return;
    const across = Math.ceil(size.width / PAINTED);
    for (const number of tilesUnder(swath, PAINTED, swath.reach + 1)) {
      const x = (number % across) * PAINTED;
      const y = Math.floor(number / across) * PAINTED;
      if (
        x >= box.x + box.width ||
        y >= box.y + box.height ||
        x + PAINTED <= box.x ||
        y + PAINTED <= box.y
      ) {
        continue;
      }
      const was = tileOf(number) ?? blankTile();
      const tile = {
        held: was.held.slice(),
        over: was.over.slice(),
        back: was.back.slice(),
        times: was.times.slice(),
      };
      if (paintTile(tile, number, stroke.brush, swath, found, pixels, at)) {
        after.set(number, tile);
      }
    }
  }

  /** The mask in a box of the picture made some size, with all of it. */
  mask(at: SeenAt, look: EdgeLook): MaskPart {
    return finish(this.steps(at, look));
  }

  /** The same a step at a time: what it is worked out from has to stay as it is meanwhile. `roughly`: in larger pixels than the screen's, for a hand that waits. */
  *steps(at: SeenAt, look: EdgeLook, roughly = false): Steps<MaskPart> {
    const { of, box } = at;
    const boxes = boxesOf(this.size, at, look);
    const { by } = boxes;
    if (this.wholePicture) {
      const need = pictureFor(this.size, at, look, FARTHEST);
      if (need && !pictureWillDo(this.picture, need)) {
        const data = shrunkPixels(this.wholePicture, this.size, need);
        this.see({ ...need, data });
      }
    }
    const small = yield* this.smallFirst(of);
    const laid = {
      x: Math.round(this.at.x * by),
      y: Math.round(this.at.y * by),
    };
    const lying = (part: MaskPart): MaskPart => ({
      ...part,
      x: part.x + laid.x,
      y: part.y + laid.y,
      of: laidSize(of, laid),
    });
    const back = (part: MaskPart, data: Uint8Array): MaskPart => ({
      ...part,
      data,
    });
    const [specks, even] = [look.specks * by, look.even * by];
    const smoothOf = `${specks} ${even}`;
    yield;
    const clean =
      specks > 1
        ? yield* this.stage(
            'specks',
            `${specks}`,
            { x: 0, y: 0, ...of },
            function* () {
              yield;
              return all(small.specks.without(specks), of);
            },
          )
        : all(small.first, of);
    const smooth = yield* this.stage(
      'smooth',
      smoothOf,
      boxes.smooth,
      function* () {
        const near = grown(boxes.smooth, evenReach(even), of);
        const part = cut(clean, near);
        if (!even) return cut(part, boxes.smooth);
        const out = yield* evened(lying(part), even, {
          ...boxes.smooth,
          x: boxes.smooth.x + laid.x,
          y: boxes.smooth.y + laid.y,
        });
        return cut(back(part, out), boxes.smooth);
      },
    );
    const radius = look.radius * by;
    const foundOf = `${smoothOf} ${radius} ${this.pictureAt}`;
    const pixels = radius ? this.pixels(of, laid) : null;
    const noise = this.noiseAt(by);
    const again = pixels
      ? yield* this.stage('radius', foundOf, boxes.laid, function* () {
          const out = yield* foundAgain(lying(smooth), pixels, radius, noise, {
            ...boxes.laid,
            x: boxes.laid.x + laid.x,
            y: boxes.laid.y + laid.y,
          });
          return cut(back(smooth, out), boxes.laid);
        })
      : smooth;
    const found = cut(again, boxes.laid);
    const data = new Uint8Array(found.data);
    const tileOf = yield* this.painted(
      look.strokes,
      smooth,
      boxes.laid,
      laid,
      `${smoothOf} ${this.pictureAt} ${this.paintedAt}`,
    );
    laidOver(
      data,
      cut(all(small.first, of), boxes.laid).data,
      tilesIn(boxes.laid, of, tileOf),
      of,
      boxes.laid,
    );
    let part = back(found, firmer(data, look.contrast));
    yield;
    if (look.move) {
      part = back(part, yield* edgeMoved(lying(part), look.move * by, roughly));
    }
    part = cut(part, boxes.moved);
    if (look.feather) {
      part = back(part, yield* feathered(lying(part), look.feather * by));
    }
    part = cut(part, box);
    if (!look.invert) return part;
    const out = new Uint8Array(part.data.length);
    for (let p = 0; p < out.length; p++) out[p] = 255 - part.data[p];
    return back(part, out);
  }
}

/** The tiles in a box that have anything painted. */
function* tilesIn(
  box: PixelBox,
  { width }: Size,
  tileOf: TileOf,
): Generator<readonly [number, PaintedTile]> {
  const across = Math.ceil(width / PAINTED);
  const right = Math.floor((box.x + box.width - 1) / PAINTED);
  const bottom = Math.floor((box.y + box.height - 1) / PAINTED);
  for (let ty = Math.floor(box.y / PAINTED); ty <= bottom; ty++) {
    for (let tx = Math.floor(box.x / PAINTED); tx <= right; tx++) {
      const number = ty * across + tx;
      const tile = tileOf(number);
      if (tile) yield [number, tile];
    }
  }
}
