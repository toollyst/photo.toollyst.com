import { boxBlur } from '../core/pixels/box-blur';
import type { RubMode, Size, Stroke } from '../core/types';
import { clipBox, type PixelBox } from './pixels';

/*
 * The brushes that rub the picture: smudge drags what is under the brush
 * along, as a finger in wet paint; blur softens; sharpen brings out what is
 * there, never past the lightest and the darkest round it, so rubbed again
 * and again it makes no halo and no specks. All of it in 16 bits with the
 * color weighed by how much shows, so paint dragged over and over leaves
 * no streaks and what is clear brings no dark rim. Lengths are of the brush
 * and of the picture: a smaller copy is rubbed the same. Pure.
 */

/** What a full value is. */
const FULL = 65535;

/** A box of the picture, RGBA, its colors times how much shows, 0–65535. */
export type Wet = PixelBox & { data: Uint16Array };

export function wetOf(pixels: ArrayLike<number>, box: PixelBox): Wet {
  const data = new Uint16Array(box.width * box.height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const shows = pixels[i + 3];
    data[i + 3] = shows * 257;
    for (let c = i; c < i + 3; c++) data[c] = (pixels[c] * shows * 257) / 255;
  }
  return { ...box, data };
}

/** `wet`'s pixels in `part` of the picture, as a canvas has them. */
export function dryOf(wet: Wet, part: PixelBox = wet) {
  const out = new Uint8ClampedArray(part.width * part.height * 4);
  for (let y = 0; y < part.height; y++) {
    let from = ((part.y - wet.y + y) * wet.width + part.x - wet.x) * 4;
    let to = y * part.width * 4;
    for (let x = 0; x < part.width; x++, from += 4, to += 4) {
      const shows = wet.data[from + 3];
      if (!shows) continue;
      out[to + 3] = shows / 257;
      for (let c = 0; c < 3; c++) {
        out[to + c] = (wet.data[from + c] / shows) * 255;
      }
    }
  }
  return out;
}

/** How far apart the brush is set down, of its width. */
const SPACING = 0.05;
/** What each part of the brush carries is half as much after so many brush widths, at 50 %: all of them together drag it about one. */
const HALF = 0.05;
/** A soft edge holds as much as its share once the brush has gone this far, of its width. */
const SETTLES = 0.5;

/** How finely what a brush leaves from its middle out is told, where it is pressed narrower. */
const PROFILE = 512;

/** How a pen is pressed, 0–1: how strongly it drags, and how wide. */
export type Press = { hard: number; wide: number };
const FULLY: Press = { hard: 1, wide: 1 };

/**
 * A finger on the picture: it carries what it was put down on, and leaves of
 * it as it goes. Given on as the hand goes (`to`), it makes the same as the
 * whole stroke at once.
 */
export class Smudge {
  private held: Float32Array;
  private readonly tip: Float32Array;
  /** How far each part of the tip is from its middle, of its half width. */
  private readonly out: Float32Array;
  /** What the brush leaves that far out, in `PROFILE` steps past its edge. */
  private readonly profile: Float32Array;
  private readonly side: number;
  private readonly reach: number;
  private readonly apart: number;
  private last: { x: number; y: number; press: Press } | null = null;
  /** How far the brush is from where it is next set down. */
  private left = 0;

  constructor(
    private readonly wet: Wet,
    private readonly how: {
      /** Across, in pixels. */
      size: number;
      /** 0–100. */
      soft: number;
      strength: number;
      /** What is on the finger as it is put down; what is under it when left out. */
      color?: readonly [number, number, number];
      /** Told of each box of the picture before it is read: it may come as it is asked for. */
      reads?: (box: PixelBox) => void;
    },
  ) {
    const r = Math.max(0.5, how.size / 2);
    this.reach = Math.ceil(r);
    this.side = this.reach * 2 + 1;
    this.apart = Math.max(1, how.size * SPACING);
    const hard = r * (1 - how.soft / 100);
    // Set down many times over, a soft edge would come out hard.
    const settles = (4 * this.apart) / how.size / SETTLES;
    const leaves = (d: number) => {
      const t = Math.min(
        1,
        Math.max(0, (r + 0.5 - d) / (how.soft ? r + 0.5 - hard || 1 : 1)),
      );
      const share = how.soft ? t * t * (3 - 2 * t) : t;
      return share >= 1 ? 1 : 1 - (1 - share) ** settles;
    };
    this.tip = new Float32Array(this.side * this.side);
    this.out = new Float32Array(this.side * this.side);
    for (let y = 0; y < this.side; y++) {
      for (let x = 0; x < this.side; x++) {
        const d = Math.hypot(x - this.reach, y - this.reach);
        this.tip[y * this.side + x] = leaves(d);
        this.out[y * this.side + x] = d / r;
      }
    }
    this.profile = Float32Array.from({ length: PROFILE + 1 }, (_, i) =>
      leaves((i / PROFILE) * (r + 1)),
    );
    this.held = new Float32Array(this.side * this.side * 4);
  }

  /** Goes on to a place of the picture: the box it changed, null when none. */
  to(x: number, y: number, press: Press = FULLY): PixelBox | null {
    if (!this.last) {
      this.last = { x, y, press };
      this.take(x, y);
      this.left = this.apart;
      return null;
    }
    const from = this.last;
    const far = Math.hypot(x - from.x, y - from.y);
    let box: [number, number, number, number] | null = null;
    let at = this.left;
    for (; at <= far; at += this.apart) {
      const t = at / far;
      const cx = from.x + (x - from.x) * t;
      const cy = from.y + (y - from.y) * t;
      this.dab(cx, cy, {
        hard: from.press.hard + (press.hard - from.press.hard) * t,
        wide: from.press.wide + (press.wide - from.press.wide) * t,
      });
      const [l, u] = [Math.round(cx) - this.reach, Math.round(cy) - this.reach];
      box = box
        ? [
            Math.min(box[0], l),
            Math.min(box[1], u),
            Math.max(box[2], l + this.side),
            Math.max(box[3], u + this.side),
          ]
        : [l, u, l + this.side, u + this.side];
    }
    this.left = at - far;
    this.last = { x, y, press };
    if (!box) return null;
    const { wet } = this;
    const left = Math.max(wet.x, box[0]);
    const top = Math.max(wet.y, box[1]);
    const width = Math.min(wet.x + wet.width, box[2]) - left;
    const height = Math.min(wet.y + wet.height, box[3]) - top;
    return width > 0 && height > 0 ? { x: left, y: top, width, height } : null;
  }

  /** What is under the brush there is about to be read. */
  private asks(left: number, top: number) {
    const { reads } = this.how;
    if (!reads) return;
    const { wet, side } = this;
    const box = clipBox(
      { x: left, y: top, width: side, height: side },
      wet.width,
      wet.height,
    );
    if (box) reads({ ...box, x: box.x + wet.x, y: box.y + wet.y });
  }

  /** What is under the finger, on it; what lies past the picture is as its edge. */
  private take(x: number, y: number) {
    const { held, side, wet, reach } = this;
    const { color } = this.how;
    if (color) {
      for (let i = 0; i < held.length; i += 4) {
        for (let c = 0; c < 3; c++) held[i + c] = color[c] * 257;
        held[i + 3] = FULL;
      }
      return;
    }
    const left = Math.round(x) - reach - wet.x;
    const top = Math.round(y) - reach - wet.y;
    this.asks(left, top);
    for (let v = 0; v < side; v++) {
      const row = Math.min(wet.height - 1, Math.max(0, top + v));
      for (let u = 0; u < side; u++) {
        const column = Math.min(wet.width - 1, Math.max(0, left + u));
        const from = (row * wet.width + column) * 4;
        const to = (v * side + u) * 4;
        for (let c = 0; c < 4; c++) held[to + c] = wet.data[from + c];
      }
    }
  }

  private dab(x: number, y: number, { hard, wide }: Press) {
    const { held, side, wet, reach, tip, out, profile, apart } = this;
    const edge = PROFILE / (1 + 1 / (this.how.size / 2)) / Math.max(wide, 0.01);
    const strength = Math.min(1, Math.max(0, (this.how.strength / 100) * hard));
    // As much is kept over a length however often it is set down on it.
    const step = apart / this.how.size;
    const keeps =
      strength <= 0
        ? 0
        : strength >= 1
          ? 1
          : 2 ** (-(step / HALF) * ((1 - strength) / strength) ** 0.7);
    const left = Math.round(x) - reach - wet.x;
    const top = Math.round(y) - reach - wet.y;
    const { data, width, height } = wet;
    this.asks(left, top);
    for (let v = 0; v < side; v++) {
      const row = top + v;
      if (row < 0 || row >= height) continue;
      let h = v * side * 4;
      let p = (row * width + left) * 4;
      for (let u = 0; u < side; u++, h += 4, p += 4) {
        const column = left + u;
        if (column < 0 || column >= width) continue;
        const i = v * side + u;
        const t =
          wide >= 1
            ? tip[i]
            : profile[Math.min(PROFILE, Math.round(out[i] * edge))];
        if (t <= 0) continue;
        for (let c = 0; c < 4; c++) {
          const was = data[p + c];
          const carried = was + (held[h + c] - was) * keeps;
          held[h + c] = carried;
          data[p + c] = was + (carried - was) * t + 0.5;
        }
      }
    }
  }
}

const rgbOf = (color: string): [number, number, number] => {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** How a stroke is pressed at a point, as its pen's pressure is set to change it. */
function pressAt({ pressure, brush }: Stroke, i: number): Press {
  const pressed = pressure?.[i] ?? 1;
  // With no more said of its brush, a line is as wide as it is pressed.
  return {
    hard: brush?.pressureOpacity ? pressed : 1,
    wide: !brush || brush.pressureSize ? pressed : 1,
  };
}

/** The finger of a stroke on a picture `short` pixels on its shorter side. */
export const fingerOf = (
  wet: Wet,
  stroke: Stroke,
  short: number,
  reads?: (box: PixelBox) => void,
) =>
  new Smudge(wet, {
    size: Math.max(1, (stroke.size / 100) * short),
    soft: stroke.soft ?? 0,
    strength: stroke.strength ?? 50,
    color: stroke.color ? rgbOf(stroke.color) : undefined,
    reads,
  });

/** The finger of a stroke goes on through its points from the `from`th, of a picture whose corner is at `at`: the boxes it changed. */
export function goThrough(
  finger: Smudge,
  stroke: Stroke,
  from: number,
  { width, height }: Size,
  at = { left: 0, top: 0 },
): PixelBox[] {
  const { points } = stroke;
  const boxes: PixelBox[] = [];
  for (let i = from; 2 * i + 1 < points.length; i++) {
    const box = finger.to(
      at.left + points[2 * i] * width,
      at.top + points[2 * i + 1] * height,
      pressAt(stroke, i),
    );
    if (box) boxes.push(box);
  }
  return boxes;
}

/** A stroke that smudges, on `wet`, a box of a `width` × `height` picture. */
export function smudgeStroke(
  wet: Wet,
  stroke: Stroke,
  width: number,
  height: number,
) {
  const finger = fingerOf(wet, stroke, Math.min(width, height));
  goThrough(finger, stroke, 0, { width, height });
}

/** How wide blur spreads at `strength` (1–100), of the picture's shorter side. */
const blurSigma = (strength: number, short: number) =>
  ((0.03 + 1.3 * (strength / 100) ** 1.6) / 100) * short;

/** What sharpening reads round a pixel, of the picture's shorter side; no less than `LEAST` pixels. */
const SHARPENS = 0.0004;
const LEAST = 0.6;
/** The same on a copy `scale` times as large, and how much less of it there is where that is finer than its pixels. */
const sharpens = (short: number, scale: number) => {
  const sigma = Math.max(LEAST, (SHARPENS * short) / scale) * scale;
  return { sigma: Math.max(LEAST, sigma), by: Math.min(1, sigma / LEAST) ** 2 };
};

/** How far past a stroke it reads, in pixels of a picture `short` on its shorter side. */
export const rubReach = (
  mode: RubMode,
  strength: number,
  short: number,
  scale = 1,
) =>
  mode === 'blur'
    ? Math.ceil(blurSigma(strength, short) * 3) + 1
    : mode === 'sharpen'
      ? Math.ceil(sharpens(short, scale).sigma * 3) + 1
      : 1;

const floatsOf = ({ data }: Wet) => Float32Array.from(data);

/** `wet` softened all over, for a brush to let through where it goes. */
export function blurred(wet: Wet, strength: number, short: number): Wet {
  const data = floatsOf(wet);
  boxBlur(data, wet.width, wet.height, blurSigma(strength, short));
  const made = new Uint16Array(data.length);
  for (let i = 0; i < made.length; i++) made[i] = data[i] + 0.5;
  return { ...wet, data: made };
}

/** `wet`, of a copy of the picture `scale` times as large, sharpened all over, each pixel no further than the lightest and darkest next to it. */
export function sharpened(
  wet: Wet,
  strength: number,
  short: number,
  scale = 1,
): Wet {
  const { data, width, height } = wet;
  const soft = floatsOf(wet);
  const how = sharpens(short, scale);
  boxBlur(soft, width, height, how.sigma);
  const out = new Uint16Array(data.length);
  const by = (strength / 100) * 2.5 * how.by;
  for (let y = 0; y < height; y++) {
    const up = y ? -width * 4 : 0;
    const down = y < height - 1 ? width * 4 : 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const back = x ? -4 : 0;
      const on = x < width - 1 ? 4 : 0;
      for (let c = i; c < i + 3; c++) {
        const here = data[c];
        const v = here + (here - soft[c]) * by;
        let least = here;
        let most = here;
        for (let row = 0; row < 3; row++) {
          const at = c + (row === 0 ? up : row === 1 ? 0 : down);
          const a = data[at + back];
          const b = data[at];
          const d = data[at + on];
          least = Math.min(least, a, b, d);
          most = Math.max(most, a, b, d);
        }
        out[c] = v < least ? least : v > most ? most : v + 0.5;
      }
      out[i + 3] = data[i + 3];
    }
  }
  return { ...wet, data: out };
}

/** `to` let through onto `wet` as much as `cover` (an alpha for each pixel, 0–255) says. */
export function letThrough(
  wet: Wet,
  to: Pick<Wet, 'data'>,
  cover: ArrayLike<number>,
) {
  const { data } = wet;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const share = cover[p] / 255;
    if (!share) continue;
    for (let c = i; c < i + 4; c++) {
      data[c] = data[c] + (to.data[c] - data[c]) * share + 0.5;
    }
  }
}
