import { setFont } from '../layers/text/layout';
import { LOOSE, TIGHT, TRACKED } from './faces';
import type { Ink, Tone } from './ink';
import { type Drawn, fitted, type InkBox, likeness } from './likeness';

/*
 * Worker only. Which font a line is set in: what it says is drawn in each
 * of some fonts, as big and as wide as it is in the picture, and laid over
 * the letters there. No model tells the font.
 */

/** A font a line may be set in, and how it is set in it. */
export type FontMatch = {
  font: string;
  weight: number;
  italic: boolean;
  /** 0–1. */
  like: number;
  /** The font size, in pixels of the strip, and the letter spacing, in % of it. */
  px: number;
  letterSpacing: number;
  /** Where the ink's middle is from the middle of the text's box, and how wide that box is, in sizes. */
  middle: { x: number; y: number };
  width: number;
};

/** How tall letters are laid over each other, in pixels. */
export const HIGH = 48;
/** Letters less tall than this are nowhere all ink. */
const FAINT = 30;
/** How far down, in pixels, an end of a leaning line is looked for. */
const LEANS = 9;
/** Room round what is drawn, for what a font draws past its measures. */
const ROOM = 4;
/** How much ink more or less than there is counts against a font. */
const HEAVY = 0.07;
/** The size letters are measured at. */
const MEASURED = 100;

/** A font at one of its weights. */
export type FontSet = { font: string; weight: number; italic: boolean };

const canvas = () => {
  const context = new OffscreenCanvas(1, 1).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('Canvas is not available.');
  return context;
};

/** The styles of a text set so, as the text layer sets it. */
const styled = ({ font, weight, italic }: FontSet, letterSpacing: number) => ({
  text: '',
  uppercase: false,
  background: 'transparent',
  font,
  weight: String(weight),
  italic,
  letterSpacing,
});

export class LineMatcher {
  private readonly context = canvas();
  private readonly seen: Drawn;
  private readonly letters: number;

  constructor(
    ink: Drawn,
    readonly box: InkBox,
    private readonly text: string,
    /** Of small letters: how much ink there is. */
    private readonly tone: Tone | null = null,
  ) {
    this.letters = [...text].length;
    const wide = Math.max(
      1,
      Math.round(((box.right - box.left) / (box.bottom - box.top)) * HIGH),
    );
    this.seen = this.asSeen(fitted(ink, box, { width: wide, height: HIGH }));
  }

  /** A drawing as fine as the picture is: small letters are of few pixels. */
  private asSeen(drawn: Drawn): Drawn {
    const high = this.box.bottom - this.box.top;
    if (high >= HIGH) return drawn;
    const { width, height } = drawn;
    const whole = { left: 0, top: 0, right: width, bottom: height };
    const small = {
      width: Math.max(1, Math.round((width / height) * high)),
      height: Math.max(1, Math.round(high)),
    };
    const few = fitted(drawn, whole, small);
    return fitted(
      few,
      { left: 0, top: 0, right: small.width, bottom: small.height },
      { width, height },
    );
  }

  /** How a font sets the line as tall and as wide as the picture has it; null when it can't. */
  private setting(set: FontSet) {
    const { context, text, letters, box } = this;
    const measure = (letterSpacing: number) => {
      setFont(context, styled(set, letterSpacing), MEASURED);
      context.textBaseline = 'top';
      const m = context.measureText(text);
      return {
        left: -m.actualBoundingBoxLeft,
        right: m.actualBoundingBoxRight,
        top: -m.actualBoundingBoxAscent,
        bottom: m.actualBoundingBoxDescent,
        width: m.width,
      };
    };
    const plain = measure(0);
    const tall = plain.bottom - plain.top;
    if (!(tall > 0) || !(plain.right > plain.left)) return null;
    const wide = ((box.right - box.left) / (box.bottom - box.top)) * tall;
    // The last letter's own spacing is past the ink.
    const spacing =
      letters > 1 ? (wide - (plain.right - plain.left)) / (letters - 1) : 0;
    if (spacing < TIGHT * MEASURED || spacing > LOOSE * MEASURED) return null;
    // As finely as the values say it.
    const letterSpacing = Math.round(spacing * 10) / 10;
    const at = letterSpacing ? measure(letterSpacing) : plain;
    return { at, letterSpacing, tall };
  }

  /** The line drawn in a font, over what is seen. */
  private drawing(set: FontSet, how = this.setting(set)): Drawn | null {
    if (!how) return null;
    const { context, text, seen } = this;
    const { at, letterSpacing, tall } = how;
    const scale = HIGH / tall;
    const { width, height } = seen;
    const size = { width: width + 2 * ROOM, height: height + 2 * ROOM };
    if (
      context.canvas.width < size.width ||
      context.canvas.height < size.height
    ) {
      context.canvas.width = Math.max(context.canvas.width, size.width);
      context.canvas.height = Math.max(context.canvas.height, size.height);
    }
    setFont(context, styled(set, letterSpacing), MEASURED * scale);
    context.textBaseline = 'top';
    context.fillStyle = '#000';
    context.fillRect(0, 0, size.width, size.height);
    context.fillStyle = '#fff';
    context.fillText(text, ROOM - at.left * scale, ROOM - at.top * scale);
    const { data } = context.getImageData(ROOM, ROOM, width, height);
    const cover = new Uint8ClampedArray(width * height);
    for (let i = 0; i < cover.length; i++) cover[i] = data[i * 4];
    return { cover, width, height };
  }

  /** The line in a font as the picture has it, and how alike; null when the font can't be set as wide. */
  like(set: FontSet): FontMatch | null {
    const how = this.setting(set);
    const drawn = this.drawing(set, how);
    if (!how || !drawn) return null;
    const { at, letterSpacing, tall } = how;
    const high = this.box.bottom - this.box.top;
    const like =
      likeness(this.seen, this.asSeen(drawn), high < FAINT) -
      Math.abs(letterSpacing) * TRACKED -
      this.heavier(drawn) * HEAVY;
    return {
      ...set,
      like,
      px: (high / tall) * MEASURED,
      letterSpacing,
      middle: {
        x: ((at.left + at.right) / 2 - at.width / 2) / MEASURED,
        y: ((at.top + at.bottom) / 2 - MEASURED / 2) / MEASURED,
      },
      width: at.width / MEASURED,
    };
  }

  /**
   * How far the line still leans in the strip, in degrees clockwise: how
   * much further down its letters are at its end than a font has them.
   */
  lean(set: FontSet): number {
    const drawn = this.drawing(set);
    if (!drawn) return 0;
    const { cover, width, height } = this.seen;
    const parts = 4;
    const part = Math.floor(width / parts);
    if (part < height / 2) return 0;
    /** How far down a part of the line is from where the font has it. */
    const down = (from: number) => {
      let best = { shift: 0, off: Number.POSITIVE_INFINITY };
      for (let shift = -LEANS; shift <= LEANS; shift++) {
        let off = 0;
        for (let y = -LEANS; y < height + LEANS; y++)
          for (let x = from; x < from + part; x++) {
            const at = y + shift;
            const seen = at >= 0 && at < height ? cover[at * width + x] : 0;
            const own = y >= 0 && y < height ? drawn.cover[y * width + x] : 0;
            off += Math.abs(seen - own);
          }
        if (off < best.off) best = { shift, off };
      }
      return best.shift;
    };
    // The line through how far down each part is.
    let [along, slope] = [0, 0];
    for (let i = 0; i < parts; i++) {
      const x = i - (parts - 1) / 2;
      slope += x * down(i * part);
      along += x * x;
    }
    return (Math.atan(slope / along / part) * 180) / Math.PI;
  }

  /** How far off a drawing is in how much ink there is: small letters are of the same shape light and bold. */
  private heavier(drawn: Drawn): number {
    const covers = this.tone && this.covers(drawn);
    return this.tone && covers
      ? Math.abs(Math.log(covers / this.tone.amount))
      : 0;
  }

  /** How many pixels of the picture a drawing covers in all. */
  private covers({ cover, width, height }: Drawn): number {
    const { left, top, right, bottom } = this.box;
    let sum = 0;
    for (const each of cover) sum += each;
    return ((sum / 255) * (right - left) * (bottom - top)) / (width * height);
  }

  /** The ink's own color, now that how much of the line it covers is known. */
  color(ink: Ink, set: FontSet): [number, number, number] {
    const drawn = this.tone && this.drawing(set);
    return this.tone && drawn
      ? this.tone.covering(this.covers(drawn))
      : ink.color;
  }
}
