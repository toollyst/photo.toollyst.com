/*
 * An animated GIF from RGBA frames, with no dependency: one palette of up
 * to 256 colors for the whole file (median cut over every frame, so a
 * color keeps its index from frame to frame), see-through pixels as one
 * transparent index, Floyd–Steinberg dithering when asked, and LZW, as the
 * GIF89a format sets it. Pure: bytes in, bytes out.
 */

export type GifFrame = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** How long it shows, in milliseconds (kept in hundredths of a second). */
  delay: number;
};

export type GifOptions = {
  /** Times to play: 0 forever. */
  loop: number;
  /** Mix palette colors in a fine pattern for shades the palette lacks. */
  dither: boolean;
  /** At most this many colors, 2–256 (see-through counts as one); 256 by default. */
  colors?: number;
};

type Rgb = [number, number, number];

/** Under this alpha a pixel is see-through; at or over it, opaque. */
const SEE_THROUGH = 128;
/** At most this many pixels are looked at to choose the palette. */
const SAMPLES = 120_000;

/**
 * Up to `count` colors that stand for `colors` (r, g, b triples): boxes of
 * colors split at the median of their widest channel, each box's mean.
 */
export function medianCut(colors: Uint8Array, count: number): Rgb[] {
  const n = colors.length / 3;
  if (!n) return [];
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  type Box = { start: number; end: number; range: number; channel: number };
  const measure = (start: number, end: number): Box => {
    const low = [255, 255, 255];
    const high = [0, 0, 0];
    for (let i = start; i < end; i++) {
      const at = order[i] * 3;
      for (let c = 0; c < 3; c++) {
        const v = colors[at + c];
        if (v < low[c]) low[c] = v;
        if (v > high[c]) high[c] = v;
      }
    }
    const ranges = [0, 1, 2].map((c) => high[c] - low[c]);
    const channel = ranges.indexOf(Math.max(...ranges));
    return { start, end, range: ranges[channel], channel };
  };
  const boxes: Box[] = [measure(0, n)];
  while (boxes.length < count) {
    // The box with the widest spread of color, if any can still split.
    let pick = -1;
    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      if (box.end - box.start < 2 || box.range === 0) continue;
      if (pick < 0 || box.range > boxes[pick].range) pick = b;
    }
    if (pick < 0) break;
    const { start, end, channel } = boxes[pick];
    const part = Array.from(order.subarray(start, end)).sort(
      (a, b) => colors[a * 3 + channel] - colors[b * 3 + channel],
    );
    order.set(part, start);
    const middle = start + (part.length >> 1);
    boxes.splice(pick, 1, measure(start, middle), measure(middle, end));
  }
  return boxes.map(({ start, end }) => {
    const sum = [0, 0, 0];
    for (let i = start; i < end; i++) {
      const at = order[i] * 3;
      sum[0] += colors[at];
      sum[1] += colors[at + 1];
      sum[2] += colors[at + 2];
    }
    const size = end - start;
    return [
      Math.round(sum[0] / size),
      Math.round(sum[1] / size),
      Math.round(sum[2] / size),
    ];
  });
}

/** The nearest palette color's index, remembered by 5 bits a channel. */
function nearestOf(palette: Rgb[]) {
  const cache = new Int16Array(32 * 32 * 32).fill(-1);
  return (r: number, g: number, b: number): number => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const kept = cache[key];
    if (kept >= 0) return kept;
    let best = 0;
    let distance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < palette.length; i++) {
      const [pr, pg, pb] = palette[i];
      const d = (pr - r) ** 2 + (pg - g) ** 2 + (pb - b) ** 2;
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
    cache[key] = best;
    return best;
  };
}

/** A frame's pixels as palette indices; see-through ones as `clear`. */
function indexFrame(
  frame: GifFrame,
  palette: Rgb[],
  nearest: (r: number, g: number, b: number) => number,
  clear: number,
  dither: boolean,
): Uint8Array {
  const { data, width, height } = frame;
  const out = new Uint8Array(width * height);
  // Error carried to the pixels not yet chosen: this row and the next.
  const error = dither ? new Float32Array((width + 2) * 2 * 3) : null;
  for (let y = 0; y < height; y++) {
    if (error) {
      // The next row's errors move up; the new next row starts clean.
      error.copyWithin(0, (width + 2) * 3);
      error.fill(0, (width + 2) * 3);
    }
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (data[p * 4 + 3] < SEE_THROUGH && clear >= 0) {
        out[p] = clear;
        continue;
      }
      let r = data[p * 4];
      let g = data[p * 4 + 1];
      let b = data[p * 4 + 2];
      const e = (x + 1) * 3;
      if (error) {
        r = Math.min(255, Math.max(0, r + error[e]));
        g = Math.min(255, Math.max(0, g + error[e + 1]));
        b = Math.min(255, Math.max(0, b + error[e + 2]));
      }
      const index = nearest(r, g, b);
      out[p] = index;
      if (error) {
        const [pr, pg, pb] = palette[index];
        const diff = [r - pr, g - pg, b - pb];
        const next = (width + 2) * 3;
        for (let c = 0; c < 3; c++) {
          error[e + 3 + c] += (diff[c] * 7) / 16;
          error[next + e - 3 + c] += (diff[c] * 3) / 16;
          error[next + e + c] += (diff[c] * 5) / 16;
          error[next + e + 3 + c] += diff[c] / 16;
        }
      }
    }
  }
  return out;
}

/** Bytes written in order, growing as needed. */
class Bytes {
  private data = new Uint8Array(1 << 16);
  length = 0;
  byte(value: number) {
    if (this.length === this.data.length) {
      const grown = new Uint8Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.data[this.length++] = value;
  }
  word(value: number) {
    this.byte(value & 255);
    this.byte((value >> 8) & 255);
  }
  wordAt(at: number, value: number) {
    this.data[at] = value & 255;
    this.data[at + 1] = (value >> 8) & 255;
  }
  text(value: string) {
    for (const char of value) this.byte(char.charCodeAt(0));
  }
  bytes(values: ArrayLike<number>) {
    for (let i = 0; i < values.length; i++) this.byte(values[i]);
  }
  done(): Uint8Array {
    return this.data.slice(0, this.length);
  }
}

/** `indices` compressed with GIF's LZW at `minimum` bits, in sub-blocks. */
function lzw(out: Bytes, indices: Uint8Array, minimum: number) {
  out.byte(minimum);
  const clear = 1 << minimum;
  const end = clear + 1;
  let size = minimum + 1;
  let next = end + 1;
  let table = new Map<number, number>();
  // Bits gathered into bytes, bytes into blocks of up to 255.
  let bits = 0;
  let count = 0;
  const block: number[] = [];
  const flushBlock = () => {
    if (!block.length) return;
    out.byte(block.length);
    out.bytes(block);
    block.length = 0;
  };
  const emit = (code: number) => {
    bits |= code << count;
    count += size;
    while (count >= 8) {
      block.push(bits & 255);
      bits >>>= 8;
      count -= 8;
      if (block.length === 255) flushBlock();
    }
  };
  emit(clear);
  if (!indices.length) {
    emit(end);
  } else {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const known = table.get(key);
      if (known !== undefined) {
        prefix = known;
        continue;
      }
      emit(prefix);
      if (next < 4096) {
        table.set(key, next++);
        // Codes grow a bit once the next one no longer fits.
        if (next > 1 << size && size < 12) size++;
      } else {
        emit(clear);
        table = new Map();
        size = minimum + 1;
        next = end + 1;
      }
      prefix = k;
    }
    emit(prefix);
    emit(end);
  }
  if (count > 0) block.push(bits & 255);
  flushBlock();
  out.byte(0);
}

/** A palette for frames' pixels, and their pixels as indices into it. */
export type Indexed = {
  /** Up to `colors` colors (one less when some pixels are see-through). */
  palette: Rgb[];
  /** The see-through pixels' index (just past the palette); −1 when none. */
  clear: number;
  /** Each frame's pixels as indices, row by row. */
  frames: Uint8Array[];
};

/** Every color the frames have and its place among them, when they are no more than `most`; null when they are. */
function ownColors(
  frames: readonly GifFrame[],
  most: number,
): Map<number, number> | null {
  const own = new Map<number, number>();
  for (const { data } of frames) {
    for (let p = 0; p < data.length; p += 4) {
      if (data[p + 3] < SEE_THROUGH) continue;
      const key = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2];
      if (own.has(key)) continue;
      if (own.size >= most) return null;
      own.set(key, own.size);
    }
  }
  return own;
}

/**
 * Frames' pixels to at most `colors` (2–256) colors: one palette by median
 * cut over pixels taken evenly across every frame, see-through pixels as
 * one more index, Floyd–Steinberg dithering when asked. GIF and PNG-8
 * both write this.
 */
export function indexColors(
  frames: GifFrame[],
  colors: number,
  dither: boolean,
): Indexed {
  const count = Math.round(Math.min(256, Math.max(2, colors)));
  const { width, height } = frames[0];
  let opaque = 0;
  let clearSeen = false;
  for (const frame of frames) {
    for (let p = 3; p < frame.data.length; p += 4) {
      if (frame.data[p] >= SEE_THROUGH) opaque++;
      else clearSeen = true;
    }
  }
  const most = clearSeen ? count - 1 : count;
  const own = ownColors(frames, most);
  const clearOf = (palette: Rgb[]) => (clearSeen ? palette.length : -1);
  if (own && !frames.some((f) => f.width !== width || f.height !== height)) {
    // Few enough already: each is itself, nothing is chosen or mixed.
    const palette = [...own].map(
      ([key]): Rgb => [key >> 16, (key >> 8) & 255, key & 255],
    );
    const at = (r: number, g: number, b: number) =>
      own.get((r << 16) | (g << 8) | b) as number;
    const clear = clearOf(palette);
    return {
      palette,
      clear,
      frames: frames.map((each) => indexFrame(each, palette, at, clear, false)),
    };
  }
  const stride = Math.max(1, Math.ceil(opaque / SAMPLES));
  const samples = new Uint8Array(Math.ceil(opaque / stride) * 3 + 3);
  let taken = 0;
  let seen = 0;
  for (const frame of frames) {
    for (let p = 0; p < frame.data.length; p += 4) {
      if (frame.data[p + 3] < SEE_THROUGH) continue;
      if (seen++ % stride) continue;
      samples[taken * 3] = frame.data[p];
      samples[taken * 3 + 1] = frame.data[p + 1];
      samples[taken * 3 + 2] = frame.data[p + 2];
      taken++;
    }
  }
  const palette = paletteOf(samples.subarray(0, taken * 3), most);
  const clear = clearOf(palette);
  const nearest = nearestOf(palette);
  return {
    palette,
    clear,
    frames: frames.map((frame) =>
      indexFrame(
        frame.width === width && frame.height === height
          ? frame
          : fit(frame, width, height),
        palette,
        nearest,
        clear,
        dither,
      ),
    ),
  };
}

/** The frames as one animated GIF (all the size of the first). */
export function encodeGif(frames: GifFrame[], options: GifOptions): Uint8Array {
  if (!frames.length) throw new Error('An animation needs a frame.');
  const { width, height } = frames[0];
  const writer = new GifWriter({
    width,
    height,
    ...options,
    count: frames.length,
    looks: frames.length,
  });
  const own = frames.map((frame) =>
    frame.width === width && frame.height === height
      ? frame
      : fit(frame, width, height),
  );
  for (const { data } of own) writer.look(data);
  for (const { data, delay } of own) writer.add(data, delay);
  return writer.done();
}

export type GifPlan = GifOptions & {
  width: number;
  height: number;
  /** How many frames it will have. */
  count: number;
  /** How many of its pictures are looked at for the colors. */
  looks: number;
};

/**
 * An animated GIF written a frame at a time, none of them held but the one
 * before: first `look` at pictures of it, evenly along it, for the colors
 * all its frames share; then `add` each frame; then `done`. A frame is only
 * what is other than in the one before (its rectangle, and in it the pixels
 * that stay left see-through), unless a picture looked at is see-through
 * itself: those are whole, each in place of the last.
 */
export class GifWriter {
  private readonly out = new Bytes();
  private samples: Uint8Array;
  private taken = 0;
  private hasClear = false;
  private colors: {
    palette: Rgb[];
    clear: number;
    bits: number;
    nearest: (r: number, g: number, b: number) => number;
  } | null = null;
  private before: Uint32Array | null = null;
  /** The delays of frames that were the same as the last one, still to be said. */
  private last: { at: number; delay: number } | null = null;

  constructor(private readonly plan: GifPlan) {
    this.samples = new Uint8Array((SAMPLES + plan.looks) * 3);
  }

  /** Takes colors from a picture of it. */
  look(data: Uint8ClampedArray) {
    let opaque = 0;
    for (let p = 3; p < data.length; p += 4) {
      if (data[p] >= SEE_THROUGH) opaque++;
      else this.hasClear = true;
    }
    const most = SAMPLES / this.plan.looks;
    const stride = Math.max(1, Math.ceil(opaque / most));
    let seen = 0;
    for (let p = 0; p < data.length; p += 4) {
      if (data[p + 3] < SEE_THROUGH || seen++ % stride) continue;
      if (this.taken * 3 + 2 >= this.samples.length) break;
      this.samples.set(data.subarray(p, p + 3), this.taken * 3);
      this.taken++;
    }
  }

  private begin() {
    const { width, height, count, loop, colors = 256 } = this.plan;
    const most = Math.round(Math.min(256, Math.max(2, colors)));
    // What stays from the frame before is see-through too.
    const isSpare = this.hasClear || count > 1;
    const palette = paletteOf(
      this.samples.subarray(0, this.taken * 3),
      isSpare ? most - 1 : most,
    );
    this.samples = new Uint8Array(0);
    const clear = isSpare ? palette.length : -1;
    const shades = palette.length + (isSpare ? 1 : 0);
    // The table holds 2^(bits) colors.
    const bits = Math.max(1, Math.ceil(Math.log2(Math.max(2, shades))));
    const { out } = this;
    out.text('GIF89a');
    out.word(width);
    out.word(height);
    out.byte(0x80 | ((bits - 1) << 4) | (bits - 1));
    out.byte(0);
    out.byte(0);
    for (let i = 0; i < 1 << bits; i++) out.bytes(palette[i] ?? [0, 0, 0]);
    if (count > 1) {
      // How many times it plays (NETSCAPE2.0).
      out.bytes([0x21, 0xff, 11]);
      out.text('NETSCAPE2.0');
      out.bytes([3, 1]);
      out.word(Math.max(0, Math.min(65535, Math.round(loop))));
      out.byte(0);
    }
    this.colors = { palette, clear, bits, nearest: nearestOf(palette) };
    return this.colors;
  }

  /** The next frame, shown `delay` milliseconds. */
  add(data: Uint8ClampedArray, delay: number) {
    const { palette, clear, bits, nearest } = this.colors ?? this.begin();
    const { width, height, dither } = this.plan;
    const pixels = new Uint32Array(data.length / 4);
    new Uint8Array(pixels.buffer).set(data);
    const { before, last, out, hasClear } = this;
    const part = before
      ? changedPart(before, pixels, width, height)
      : { x: 0, y: 0, width, height };
    if (!part && last) {
      // The same picture: the last one shows on.
      last.delay += delay;
      out.wordAt(last.at, hundredths(last.delay));
      return;
    }
    this.before = pixels;
    const {
      x,
      y,
      width: wide,
      height: tall,
    } = part && !hasClear ? part : { x: 0, y: 0, width, height };
    const cut = new Uint8ClampedArray(wide * tall * 4);
    const own = new Uint32Array(cut.buffer);
    for (let row = 0; row < tall; row++) {
      const from = (y + row) * width + x;
      own.set(pixels.subarray(from, from + wide), row * wide);
      if (!before || hasClear) continue;
      for (let i = 0; i < wide; i++) {
        if (pixels[from + i] === before[from + i]) own[row * wide + i] = 0;
      }
    }
    const isPart = hasClear || !!before;
    // A whole one goes before the next is drawn; else the next lies over it.
    out.bytes([0x21, 0xf9, 4]);
    out.byte(((hasClear ? 2 : 1) << 2) | (isPart && clear >= 0 ? 1 : 0));
    this.last = { at: out.length, delay };
    out.word(hundredths(delay));
    out.byte(isPart && clear >= 0 ? clear : 0);
    out.byte(0);
    out.byte(0x2c);
    for (const side of [x, y, wide, tall]) out.word(side);
    out.byte(0);
    const indexed = indexFrame(
      { data: cut, width: wide, height: tall, delay },
      palette,
      nearest,
      clear,
      dither,
    );
    lzw(out, indexed, Math.max(2, bits));
  }

  done(): Uint8Array {
    this.out.byte(0x3b);
    return this.out.done();
  }
}

const hundredths = (delay: number) =>
  Math.min(65535, Math.max(1, Math.round(delay / 10)));

/** The rectangle round every pixel that is another; null when none is. */
function changedPart(
  before: Uint32Array,
  after: Uint32Array,
  width: number,
  height: number,
) {
  let left = width;
  let right = -1;
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let from = 0;
    while (from < width && before[row + from] === after[row + from]) from++;
    if (from === width) continue;
    let to = width - 1;
    while (before[row + to] === after[row + to]) to--;
    left = Math.min(left, from);
    right = Math.max(right, to);
    if (top < 0) top = y;
    bottom = y;
  }
  return top < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

/** Up to `count` colors for these pixels, each once. */
function paletteOf(samples: Uint8Array, count: number): Rgb[] {
  // A median split can fall inside one color, leaving it twice: once is enough.
  const palette = [
    ...new Map(
      medianCut(samples, count).map((color) => [color.join(), color]),
    ).values(),
  ];
  return palette.length ? palette : [[0, 0, 0]];
}

/** A frame cut or padded (see-through) to `width` × `height`. */
function fit(frame: GifFrame, width: number, height: number): GifFrame {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < Math.min(height, frame.height); y++) {
    const row = frame.data.subarray(
      y * frame.width * 4,
      (y * frame.width + Math.min(width, frame.width)) * 4,
    );
    data.set(row, y * width * 4);
  }
  return { ...frame, data, width, height };
}
