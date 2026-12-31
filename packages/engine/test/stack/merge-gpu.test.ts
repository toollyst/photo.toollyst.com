import { describe, expect, it } from 'vitest';
import { memoryDisk, SpillPool } from '../../src/core/pixels/spill-plane';
import {
  type GpuShot,
  mergeOn,
  type ShotSizing,
} from '../../src/layers/stack/merge-gpu';
import {
  gridOfPicture,
  type Rows,
  rowsInMemory,
  rowsSpilled,
} from '../../src/render/gpu/bands';
import { gridOfPhoto, type OtherPhoto } from '../../src/render/gpu/other-photo';
import {
  emptyPool,
  newPicture,
  type Picture,
  pooledPictureBytes,
} from '../../src/render/gpu/picture';
import { type Warp, warpLayer } from '../../src/stack/align';
import { ROW_FLOATS } from '../../src/stack/band-rows';
import { stackBytes } from '../../src/stack/budget';
import {
  exposureFusion,
  focusStack,
  type StackMode,
  stackPixels,
} from '../../src/stack/merge';
import type { Layer } from '../../src/stack/pyramid';

/*
 * The GPU merge's passes in order (`layers/stack/merge-gpu.ts`,
 * `render/gpu/math/pyramid.ts`), worked by a stand-in for the GPU that runs
 * each pass's arithmetic on the CPU as its WGSL writes it: the shots lined
 * up and merged give the CPU solvers' pixels (`stack/merge.ts`); a band
 * at a time, each pass given only the rows its band says it reads
 * (`stack/band-rows.ts`; a read past them fails), gives the same floats
 * as the whole picture. More shots than a pass binds are read from a pile
 * (here of 4 layers, so the rest go down them).
 */

type View = {
  data: Float32Array;
  width: number;
  height: number;
  channels: number;
  top: number;
  bottom: number;
};

type Pixel = (
  x: number,
  y: number,
  ins: View[],
  values: number[],
  table: Float32Array,
  size: { width: number; height: number },
  note: (c: number[]) => void,
  pile: (k: number, x: number, y: number) => number[],
) => number[];

const f = Math.fround;

/** `load`: an input's pixel, edges held; a row the band was not given fails. */
function load(view: View, x: number, y: number): number[] {
  const xx = Math.min(view.width - 1, Math.max(0, x));
  const yy = Math.min(view.height - 1, Math.max(0, y));
  return raw(view, xx, yy);
}

function raw(view: View, x: number, y: number): number[] {
  if (y < view.top || y > view.bottom) {
    throw new Error(`read row ${y} past ${view.top}–${view.bottom}`);
  }
  const { data, channels } = view;
  const at = ((y - view.top) * view.width + x) * channels;
  return channels === 1
    ? [data[at], 0, 0, 1]
    : [data[at], data[at + 1], data[at + 2], data[at + 3]];
}

/** `shot_at`. */
function shotAt(
  view: View,
  table: Float32Array,
  k: number,
  x: number,
  y: number,
  height: number,
): number[] {
  const o = (k * height + y) * ROW_FLOATS;
  if (x < table[o] || x >= table[o + 1]) return [0, 0, 0, 0];
  const u = f(table[o + 4] + f(table[o + 6] * x));
  const v = f(table[o + 5] + f(table[o + 7] * x));
  let x0 = table[o + 2] + x + Math.floor(u);
  let y0 = table[o + 3] + Math.floor(v);
  let tx = u - Math.floor(u);
  let ty = v - Math.floor(v);
  if (x0 < 0) [x0, tx] = [0, 0];
  if (x0 > view.width - 1) [x0, tx] = [view.width - 1, 0];
  if (y0 < 0) [y0, ty] = [0, 0];
  if (y0 > view.height - 1) [y0, ty] = [view.height - 1, 0];
  const x1 = Math.min(view.width - 1, x0 + 1);
  const y1 = Math.min(view.height - 1, y0 + 1);
  const a = raw(view, x0, y0);
  const b = raw(view, x1, y0);
  const d = raw(view, x0, y1);
  const e = raw(view, x1, y1);
  // In floats, as the WGSL mixes them.
  const out = [0, 0, 0, 1];
  for (let c = 0; c < 3; c++) {
    const upper = f(a[c] + f(f(b[c] - a[c]) * tx));
    const lower = f(d[c] + f(f(e[c] - d[c]) * tx));
    out[c] = f(upper + f(f(lower - upper) * ty));
  }
  return out;
}

/** `lined`: shot k lined up at a pixel, edges held. */
type Lined = (x: number, y: number) => number[];

const linedOf =
  (
    view: View,
    table: Float32Array,
    k: number,
    size: { width: number; height: number },
  ): Lined =>
  (x, y) =>
    shotAt(
      view,
      table,
      k,
      Math.min(size.width - 1, Math.max(0, x)),
      Math.min(size.height - 1, Math.max(0, y)),
      size.height,
    );

const grayAt = (lined: Lined, x: number, y: number) => {
  const c = lined(x, y);
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
};

const contrastAt = (lined: Lined, x: number, y: number) =>
  Math.abs(
    4 * grayAt(lined, x, y) -
      grayAt(lined, x + 1, y) -
      grayAt(lined, x - 1, y) -
      grayAt(lined, x, y + 1) -
      grayAt(lined, x, y - 1),
  );
const well = (v: number) => Math.exp(-((v - 0.5) ** 2) / (2 * 0.2 * 0.2));
const KERNEL = [0.0625, 0.25, 0.375, 0.25, 0.0625];

/** `spot`. */
function spot(i: number, small: number, big: number): [number, number] {
  const at = (2 * i + 1) * small - big;
  const per = 2 * big;
  if (at <= 0) return [0, 0];
  const whole = Math.floor(at / per);
  if (whole >= small - 1) return [small - 1, 0];
  return [whole, (at - whole * per) / per];
}

function enlarged(
  view: View,
  x: number,
  y: number,
  size: { width: number; height: number },
): number[] {
  const [x0, tx] = spot(x, view.width, size.width);
  const [y0, ty] = spot(y, view.height, size.height);
  const x1 = Math.min(view.width - 1, x0 + 1);
  const y1 = Math.min(view.height - 1, y0 + 1);
  const a = raw(view, x0, y0);
  const b = raw(view, x1, y0);
  const d = raw(view, x0, y1);
  const e = raw(view, x1, y1);
  return a.map((_, c) => {
    const upper = a[c] + (b[c] - a[c]) * tx;
    return upper + (d[c] + (e[c] - d[c]) * tx - upper) * ty;
  });
}

const add = (a: number[], b: number[]) => a.map((v, c) => v + b[c]);
const scale = (a: number[], s: number) => a.map((v) => v * s);

function stat(values: number[], mode: string): number {
  if (mode === 'mean') return values.reduce((a, b) => a + b, 0) / values.length;
  if (mode === 'lighten') return Math.max(...values);
  if (mode === 'darken') return Math.min(...values);
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * `ranked` and `median_of` as the WGSL selects them: the floats' bits in
 * their order, 8 at a time from the top, by counts.
 */
function medianByBits(values: number[]): number {
  const ordered = new Uint32Array(new Float32Array(values).buffer);
  for (let k = 0; k < ordered.length; k++) {
    const b = ordered[k];
    ordered[k] = b & 0x80000000 ? ~b : b ^ 0x80000000;
  }
  const floatOf = (o: number) =>
    new Float32Array(
      Uint32Array.of((o & 0x80000000 ? o ^ 0x80000000 : ~o) >>> 0).buffer,
    )[0];
  const counts = new Uint32Array(256);
  const ranked = (rank: number) => {
    let found = 0;
    let mask = 0;
    let left = rank;
    for (let shift = 24; shift >= 0; shift -= 8) {
      counts.fill(0);
      for (const o of ordered) {
        if ((o & mask) >>> 0 !== found) continue;
        counts[(o >>> shift) & 255]++;
      }
      let d = 0;
      while (left >= counts[d]) left -= counts[d++];
      found = (found | (d << shift)) >>> 0;
      mask = (mask | (255 << shift)) >>> 0;
    }
    return floatOf(found);
  };
  const n = values.length;
  const middle = n >> 1;
  if (n % 2) return ranked(middle);
  return f((ranked(middle - 1) + ranked(middle)) / 2);
}

/**
 * A weight pass's pixel as its name says (`Weighing`): the weight, the
 * total (input `total`) plus it, or the shot lined up (`c`) with the
 * weight over the total in alpha (one over the shots, value `count`,
 * where there is none).
 */
function weighingOf(name: string, total: number, count: number) {
  return (
    w: number,
    c: number[],
    ins: View[],
    values: number[],
    x: number,
    y: number,
  ): number[] => {
    if (name.endsWith(' added')) {
      return [f(load(ins[total], x, y)[0] + w), 0, 0, 0];
    }
    if (!name.endsWith(' normal')) return [w, 0, 0, 0];
    const t = load(ins[total], x, y)[0];
    return [...c.slice(0, 3), t > 0 ? f(w / t) : f(1 / values[count])];
  };
}

/** Each pass's arithmetic, by its name. */
function pixelOf(name: string): Pixel {
  const [what, ...rest] = name.split(' ');
  if (name === 'line up') {
    return (x, y, ins, values, table, size) =>
      shotAt(ins[0], table, values[0], x, y, size.height);
  }
  if (name.startsWith('fusion weight')) {
    const weighed = weighingOf(name, 1, 1);
    return (x, y, ins, values, table, size, note) => {
      const image = linedOf(ins[0], table, values[0], size);
      const c = image(x, y);
      note(c);
      let w = 0;
      if (c[3] > 0.5) {
        const mean = (c[0] + c[1] + c[2]) / 3;
        const saturation = Math.sqrt(
          ((c[0] - mean) ** 2 + (c[1] - mean) ** 2 + (c[2] - mean) ** 2) / 3,
        );
        w = f(
          (contrastAt(image, x, y) + 1e-3) *
            (saturation + 1e-3) *
            well(c[0]) *
            well(c[1]) *
            well(c[2]) +
            1e-12,
        );
      }
      return weighed(w, c, ins, values, x, y);
    };
  }
  if (what === 'contrast') {
    return (x, y, views, values, table, size) =>
      [0, 1, 2, 3].map((i) =>
        i < views.length
          ? contrastAt(linedOf(views[i], table, values[i], size), x, y)
          : 0,
      );
  }
  if (what === 'boxes') {
    // Each box worked out from the last, a line's alone, past the edge
    // the edge's: `boxBlur`'s, its sums whole.
    const down = rest[0] === 'down';
    const radii = rest.slice(1).map(Number);
    return (x, y, [view], values) => {
      const along = down ? y : x;
      const length = down ? view.height : view.width;
      const boxed = (k: number, at: number): number[] => {
        const c = Math.min(length - 1, Math.max(0, at));
        if (k < 0) return load(view, down ? x : c, down ? c : y);
        let sum = [0, 0, 0, 0];
        for (let j = -radii[k]; j <= radii[k]; j++) {
          sum = add(sum, boxed(k - 1, c + j));
        }
        return scale(sum, values[k]);
      };
      return boxed(radii.length - 1, along);
    };
  }
  if (what === 'box') {
    const down = rest[0] === 'down';
    return (x, y, [view], values) => {
      let sum = [0, 0, 0, 0];
      for (let k = -values[1]; k <= values[1]; k++) {
        sum = add(sum, load(view, down ? x : x + k, down ? y + k : y));
      }
      return scale(sum, values[0]);
    };
  }
  if (name.startsWith('focus weights')) {
    // Each shot's weight from its table and channel, added in turn.
    const count = Number(rest[1]);
    const made = !name.endsWith(' added');
    return (x, y, ins, values, table, size) => {
      const sharp = load(ins[0], x, y);
      let sum = made ? 0 : load(ins[1], x, y)[0];
      for (let i = 0; i < count; i++) {
        const o = (values[i] * size.height + y) * ROW_FLOATS;
        const covers =
          x >= (table as Float32Array)[o] && x < (table as Float32Array)[o + 1];
        const w = covers ? f((sharp[i] * 100 + 1e-6) ** 4) : 0;
        sum = i === 0 && made ? w : f(sum + w);
      }
      return [sum, 0, 0, 0];
    };
  }
  if (name.startsWith('focus weight')) {
    // Only the weight over the total reads the shot; the others where it
    // covers from its table alone.
    const normal = name.endsWith(' normal');
    const weighed = weighingOf(name, normal ? 2 : 1, 2);
    return (x, y, ins, values, table, size, note) => {
      let c = [0, 0, 0, 0];
      let covers: boolean;
      if (normal) {
        c = shotAt(ins[1], table, values[0], x, y, size.height);
        note(c);
        covers = c[3] > 0.5;
      } else {
        const o = (values[0] * size.height + y) * ROW_FLOATS;
        covers =
          x >= (table as Float32Array)[o] && x < (table as Float32Array)[o + 1];
      }
      const w = covers
        ? f((load(ins[0], x, y)[values[1]] * 100 + 1e-6) ** 4)
        : 0;
      return weighed(w, c, ins, values, x, y);
    };
  }
  if (what === 'stack') {
    const [mode, more] = rest;
    if (mode === 'median') {
      const count = Number(more);
      const byBits = name.endsWith(' by bits') || name.includes(' shared ');
      // Read from the pile, or lined up straight from the shots.
      const straight = name.endsWith(' lined');
      return (x, y, ins, _values, table, size, _note, pile) => {
        const lined: number[][] = [];
        for (let k = 0; k < count; k++) {
          const c = straight
            ? shotAt(ins[k], table, k, x, y, size.height)
            : pile(k, x, y);
          if (c[3] > 0.5) lined.push(c);
        }
        return [0, 1, 2]
          .map((c) => {
            const values = lined.map((v) => v[c]);
            return byBits ? medianByBits(values) : stat(values, mode);
          })
          .concat(1);
      };
    }
    if (more === 'out') {
      return (x, y, [acc]) => {
        const c = load(acc, x, y);
        return [
          ...c.slice(0, 3).map((v) => (mode === 'mean' ? f(v / c[3]) : v)),
          1,
        ];
      };
    }
    const first = more === 'first';
    return (x, y, ins, _values, table, size) => {
      const acc = first ? [0, 0, 0, 0] : load(ins[0], x, y);
      const c = shotAt(ins[first ? 0 : 1], table, 0, x, y, size.height);
      if (c[3] <= 0.5) return acc;
      const kept = [0, 1, 2].map((i) =>
        mode === 'mean'
          ? f(acc[i] + c[i])
          : acc[3] === 0
            ? c[i]
            : (mode === 'lighten' ? Math.max : Math.min)(acc[i], c[i]),
      );
      return [...kept, acc[3] + 1];
    };
  }
  if (what === 'reduce') {
    return (x, y, [view]) => {
      let sum = [0, 0, 0, 0];
      for (let k = 0; k < 5; k++) {
        let across = [0, 0, 0, 0];
        for (let j = 0; j < 5; j++) {
          across = add(
            across,
            scale(load(view, x * 2 + j - 2, y * 2 + k - 2), KERNEL[j]),
          );
        }
        sum = add(sum, scale(across, KERNEL[k]));
      }
      return sum;
    };
  }
  if (what === 'add') {
    const count = Number(rest[1]);
    const first = rest.includes('first');
    const top = rest.includes('top');
    const blend = first ? 0 : 1;
    return (x, y, ins, _values, _table, size) => {
      let sum: number[] | null = first ? null : load(ins[count], x, y);
      for (let j = 0; j < count; j++) {
        let level = load(ins[j], x, y);
        const w = level[3];
        if (!top) {
          level = add(
            level,
            scale(enlarged(ins[count + blend + j], x, y, size), -1),
          );
        }
        sum = sum ? add(sum, scale(level, w)) : scale(level, w);
      }
      return sum as number[];
    };
  }
  if (what === 'collapse') {
    const last = rest.includes('last');
    const alone = rest.includes('alone');
    return (x, y, ins, values, _table, size) => {
      const v = alone
        ? load(ins[0], x, y)
        : add(load(ins[0], x, y), enlarged(ins[1], x, y, size));
      if (!last) return v;
      return [
        ...v
          .slice(0, 3)
          .map((c) => Math.max(values[0], Math.min(values[1], c))),
        1,
      ];
    };
  }
  if (name === 'copy') return (x, y, [view]) => load(view, x, y);
  throw new Error(`No stand-in for "${name}".`);
}

type FakeView = { texture: FakeTexture; layer: number };

type FakeTexture = {
  width: number;
  height: number;
  layers: number;
  format: string;
  channels: 1 | 4;
  data: Float32Array;
  createView(view?: { baseArrayLayer?: number }): FakeView;
  destroy(): void;
};

type FakeBuffer = {
  size: number;
  bytes: ArrayBuffer;
  mapAsync(): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  destroy(): void;
};

type Entry = {
  binding: number;
  resource: FakeView | { buffer: FakeBuffer };
};

/** The values a part of a texture holds, `channels` a pixel. */
const spanOf = (texture: FakeTexture, x: number, y: number, layer = 0) =>
  ((layer * texture.height + y) * texture.width + x) * texture.channels;

/** The layers of a pile's texture array: few, so a pile of more goes down them. */
const PILE_LAYERS = 4;

/**
 * A GPU that runs each pass's arithmetic on the CPU (`pixelOf`, by the
 * pipeline's label), from what the pass binds: its uniform (the size,
 * each input's size and first row), its textures and its table. An
 * input's row its texture does not hold fails (`raw`).
 */
function fakeGpu() {
  const live = new Set<FakeTexture>();
  const buffers = new Set<FakeBuffer>();
  let passes = 0;
  /**
   * The most bytes held at once, sampled as each texture or buffer is
   * made and each submission runs: textures and buffers alive, less the
   * pool's (let go, kept to be made again).
   */
  let peak = 0;
  /** What is alive, kept as each is made and let go: a merge of 1400 shots makes thousands. */
  let alive = 0;
  const sample = () => {
    peak = Math.max(peak, alive - pooledPictureBytes());
  };
  const texture = (
    width: number,
    height: number,
    format: string,
    layers = 1,
  ) => {
    const channels = format === 'r32float' ? 1 : 4;
    const out: FakeTexture = {
      width,
      height,
      layers,
      format,
      channels,
      data: new Float32Array(width * height * channels * layers),
      createView: (view) => ({
        texture: out,
        layer: view?.baseArrayLayer ?? 0,
      }),
      destroy: () => {
        if (live.delete(out)) alive -= out.data.byteLength;
      },
    };
    live.add(out);
    alive += out.data.byteLength;
    sample();
    return out;
  };
  const buffer = (size: number): FakeBuffer => {
    const bytes = new ArrayBuffer(size);
    const out: FakeBuffer = {
      size,
      bytes,
      mapAsync: async () => {},
      getMappedRange: () => bytes,
      unmap() {},
      destroy: () => {
        if (buffers.delete(out)) alive -= size;
      },
    };
    buffers.add(out);
    alive += size;
    sample();
    return out;
  };
  const run = (
    label: string,
    entries: Entry[],
    across: number,
    down: number,
  ) => {
    passes++;
    const at = (binding: number) =>
      entries.find((entry) => entry.binding === binding)?.resource;
    const uniform = (at(0) as { buffer: FakeBuffer }).buffer.bytes;
    const ints = new Int32Array(uniform);
    const [width, height, from, to] = ints;
    const { texture: target, layer } = at(1) as FakeView;
    // Workgroups of their own: halving RGBA half as many rows; a box a
    // run of 16 a thread, down from where runs start.
    const [groupWidth, groupHeight] =
      label === 'reduce 4'
        ? [16, 8]
        : label === 'box across'
          ? [16, 64]
          : label === 'box down'
            ? [64, 16]
            : label.startsWith('boxes across')
              ? [256, 1]
              : label.startsWith('boxes down')
                ? [1, 256]
                : label.includes(' shared ')
                  ? [Number(label.split(' ').at(-1)), 1]
                  : [16, 16];
    const first =
      label === 'box down'
        ? Math.floor(from / groupHeight) * groupHeight
        : from;
    // Held in a function of its own, not `expect`: thousands of passes.
    const held = (ok: boolean, what: string) => {
      if (!ok) throw new Error(`${label}: ${what}`);
    };
    held(across * groupWidth >= width, 'columns not dispatched');
    held(down * groupHeight >= to - first, 'rows not dispatched');
    held(target.width === width, 'the target is of another width');
    held(target.height >= to - from, 'the target holds too few rows');
    const table = at(2)
      ? new Float32Array((at(2) as { buffer: FakeBuffer }).buffer.bytes)
      : new Float32Array();
    const views: View[] = [];
    for (let k = 0; at(3 + k); k++) {
      const t = (at(3 + k) as { texture: FakeTexture }).texture;
      held(t !== target, 'reads what it writes');
      const [w, h, top] = ints.subarray(4 + k * 4, 7 + k * 4);
      held(t.width === w, `input ${k} is of another width`);
      views.push({
        data: t.data,
        width: w,
        height: h,
        channels: t.channels,
        top,
        bottom: top + t.height - 1,
      });
    }
    const values = Array.from(new Float32Array(uniform, 272, 8));
    const pixel = pixelOf(label);
    // `pile_load`: layer k of the band's pile, as many bands down as k
    // passes its layers.
    const piled = (at(20) as FakeView | undefined)?.texture;
    const pile = (k: number, x: number, y: number) => {
      if (!piled) throw new Error(`${label} reads a pile it was not given.`);
      const down = Math.floor(k / piled.layers) * (to - from);
      const o = spanOf(piled, x, y - from + down, k % piled.layers);
      const { data } = piled;
      return [data[o], data[o + 1], data[o + 2], data[o + 3]];
    };
    // `note`: the least and most kept as integers in the floats' order.
    const noted = at(19)
      ? new Int32Array((at(19) as { buffer: FakeBuffer }).buffer.bytes)
      : null;
    const note = (c: number[]) => {
      if (!noted) throw new Error(`${label} notes with nothing to note in.`);
      for (let i = 0; i < 3; i++) {
        const [bits] = new Int32Array(new Float32Array([c[i]]).buffer);
        const order = bits < 0 ? bits ^ 0x7fffffff : bits;
        noted[0] = Math.min(noted[0], order);
        noted[1] = Math.max(noted[1], order);
      }
    };
    for (let y = from; y < to; y++) {
      for (let x = 0; x < width; x++) {
        const v = pixel(
          x,
          y,
          views,
          values,
          table,
          { width, height },
          note,
          pile,
        );
        const o = spanOf(target, x, y - from, layer);
        for (let c = 0; c < target.channels; c++) target.data[o + c] = v[c];
      }
    }
  };
  /** Writes to textures from now that fail (as a device lost does), then those that go. */
  let failing = 0;
  /**
   * Passes the GPU fails, by name, and the error it raises (as a pipeline
   * past a limit is invalid, Metal's failed pipeline internal, and a
   * texture past memory out of memory).
   */
  const invalid = new Map<string, GPUErrorFilter>();
  /** The error scopes pushed, innermost last, and the error each caught. */
  const scopes: { filter: GPUErrorFilter; error: string | null }[] = [];
  const raise = (filter: GPUErrorFilter, message: string) => {
    const scope = [...scopes].reverse().find((s) => s.filter === filter);
    if (scope && !scope.error) scope.error = message;
  };
  let named = '';
  const device = {
    pushErrorScope: (filter: GPUErrorFilter) => {
      scopes.push({ filter, error: null });
    },
    popErrorScope: async () => {
      const scope = scopes.pop();
      return scope?.error ? { message: scope.error } : null;
    },
    limits: {
      maxTextureDimension2D: 16384,
      maxTextureArrayLayers: PILE_LAYERS,
      maxBufferSize: 2 ** 31,
    },
    createTexture: ({ size, format }: { size: number[]; format: string }) =>
      texture(size[0], size[1], format, size[2]),
    createBuffer: ({ size }: { size: number }) => buffer(size),
    createShaderModule: ({ label }: { label: string }) => ({ label }),
    createComputePipeline: ({ label }: { label: string }) => ({
      label,
      getBindGroupLayout: () => ({}),
    }),
    createBindGroup: ({ entries }: { entries: Entry[] }) => ({ entries }),
    createCommandEncoder() {
      const ops: (() => void)[] = [];
      return {
        beginComputePass() {
          let pipeline = { label: '' };
          let group: { entries: Entry[] } = { entries: [] };
          return {
            setPipeline: (p: { label: string }) => {
              pipeline = p;
              named = p.label;
              const filter = invalid.get(p.label);
              if (filter) raise(filter, `${filter} error`);
            },
            setBindGroup: (_: number, g: { entries: Entry[] }) => {
              group = g;
            },
            dispatchWorkgroups: (across: number, down = 1) => {
              // An invalid pass writes nothing, as the GPU leaves it.
              if (invalid.has(named)) return;
              ops.push(() => run(pipeline.label, group.entries, across, down));
            },
            end() {},
          };
        },
        copyTextureToBuffer(
          from: { texture: FakeTexture; origin?: number[] },
          to: { buffer: FakeBuffer; bytesPerRow: number },
          [w, h]: number[],
        ) {
          ops.push(() => {
            const [ox, oy] = from.origin ?? [0, 0];
            const out = new Float32Array(to.buffer.bytes);
            const t = from.texture;
            for (let r = 0; r < h; r++) {
              const o = spanOf(t, ox, oy + r);
              out.set(
                t.data.subarray(o, o + w * t.channels),
                (r * to.bytesPerRow) / 4,
              );
            }
          });
        },
        copyTextureToTexture(
          from: { texture: FakeTexture; origin?: number[] },
          to: { texture: FakeTexture; origin?: number[] },
          [w, h]: number[],
        ) {
          ops.push(() => {
            const [fx, fy] = from.origin ?? [0, 0];
            const [tx, ty, tl] = to.origin ?? [0, 0, 0];
            for (let r = 0; r < h; r++) {
              const o = spanOf(from.texture, fx, fy + r);
              to.texture.data.set(
                from.texture.data.subarray(o, o + w * from.texture.channels),
                spanOf(to.texture, tx, ty + r, tl),
              );
            }
          });
        },
        copyBufferToBuffer(
          a: FakeBuffer,
          from: number,
          b: FakeBuffer,
          to: number,
          bytes: number,
        ) {
          ops.push(() =>
            new Uint8Array(b.bytes, to, bytes).set(
              new Uint8Array(a.bytes, from, bytes),
            ),
          );
        },
        finish: () => ({ ops }),
      };
    },
    queue: {
      writeBuffer(
        b: FakeBuffer,
        at: number,
        data: ArrayBuffer | Float32Array | Int32Array,
      ) {
        const bytes =
          data instanceof ArrayBuffer
            ? new Uint8Array(data)
            : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        new Uint8Array(b.bytes, at).set(bytes);
      },
      writeTexture(
        to: { texture: FakeTexture; origin?: number[] },
        data: Float32Array,
        { bytesPerRow }: { bytesPerRow: number },
        [w, h]: number[],
      ) {
        if (failing > 0) {
          failing--;
          throw new Error('The write failed.');
        }
        const [ox, oy] = to.origin ?? [0, 0];
        const t = to.texture;
        for (let r = 0; r < h; r++) {
          const from = (r * bytesPerRow) / 4;
          t.data.set(
            data.subarray(from, from + w * t.channels),
            spanOf(t, ox, oy + r),
          );
        }
      },
      submit(list: { ops: (() => void)[] }[]) {
        sample();
        for (const { ops } of list) for (const op of ops) op();
      },
    },
  };
  return {
    device: device as unknown as GPUDevice,
    live,
    invalid,
    failWrites: (count: number) => {
      failing = count;
    },
    passes: () => passes,
    peak: () => peak,
  };
}

const W = 41;
const H = 29;

/** A scene with edges and light past white; a shot of it moved and darker, or blurred. */
function shots(): Layer[] {
  const base = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      base[p] = ((x * 7 + y * 3) % 17) / 16 + (x > 30 && y < 8 ? 1.5 : 0);
      base[p + 1] = ((x * y) % 11) / 10;
      base[p + 2] = x < 20 === y < 14 ? 0.85 : 0.1;
    }
  }
  const dark = base.map((v) => v * 0.55);
  const soft = new Float32Array(base.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let k = -1; k <= 1; k++) {
          sum += base[(y * W + Math.min(W - 1, Math.max(0, x + k))) * 3 + c];
        }
        soft[(y * W + x) * 3 + c] = sum / 3;
      }
    }
  }
  return [base, dark, soft].map((data) => ({
    width: W,
    height: H,
    channels: 3,
    data,
  }));
}

const MOVED: Warp = [0.995, 0.01, -0.012, 1.004, 1.6, -1.3];

const CASES: { mode: string; warps: (Warp | null)[]; picks: number[] }[] = [
  { mode: 'hdr', warps: [null, MOVED], picks: [0, 1] },
  { mode: 'hdr', warps: [null, null, MOVED], picks: [0, 2, 1] },
  { mode: 'focus', warps: [null, null], picks: [0, 2] },
  { mode: 'focus', warps: [null, MOVED], picks: [0, 2] },
  // Past the four shots whose sharpness is worked out at once.
  {
    mode: 'focus',
    warps: [null, MOVED, null, [1, 0, 0, 1, -2, 1], MOVED, null],
    picks: [0, 2, 1, 2, 0, 1],
  },
  {
    mode: 'median',
    warps: [null, MOVED, [1, 0, 0, 1, -2, 1]],
    picks: [0, 1, 2],
  },
  { mode: 'median', warps: [null, MOVED], picks: [0, 1] },
  { mode: 'mean', warps: [null, MOVED], picks: [0, 1] },
  { mode: 'lighten', warps: [null, MOVED], picks: [0, 1] },
  { mode: 'darken', warps: [null, null, MOVED], picks: [0, 1, 2] },
  // More shots than a pass binds: totals carried, stacks from a pile.
  ...['median', 'mean', 'lighten', 'darken', 'hdr'].map((mode) =>
    many(mode, 21),
  ),
  many('median', 18),
  many('focus', 18),
  // Past the network: by their bits, a workgroup's pixels together;
  // past what its memory holds, a pixel alone.
  many('median', 70),
  many('median', 71),
  many('median', 300),
  many('median', 301),
  many('median', 1400),
];

/** `count` shots of the three, every other one moved a little differently. */
function many(mode: string, count: number) {
  return {
    mode,
    warps: Array.from({ length: count }, (_, k): Warp | null =>
      k % 2 ? [1, 0, 0, 1, (k % 5) - 2, ((k * 3) % 4) - 1.5] : null,
    ),
    picks: Array.from({ length: count }, (_, k) => (k * 2) % 3),
  };
}

/** The CPU solvers' merge of the shots (`layers/stack/gpu.ts` before it ran on the GPU). */
function cpuMerge(layers: Layer[], warps: (Warp | null)[], mode: string) {
  const images: Layer[] = [];
  const covered: Uint8Array[] = [];
  layers.forEach((layer, k) => {
    const warp = warps[k];
    if (!warp) {
      images.push(layer);
      covered.push(new Uint8Array(W * H).fill(1));
      return;
    }
    const lined = warpLayer(layer, warp);
    images.push(lined.image);
    covered.push(lined.covered);
  });
  return mode === 'hdr'
    ? exposureFusion(images, covered)
    : mode === 'focus'
      ? focusStack(images, covered)
      : stackPixels(images, mode as StackMode, covered);
}

/** An RGB shot as a picture on `device` (its alpha a half: the merge never reads it as cover). */
function pictureOf(device: GPUDevice, layer: Layer): Picture {
  const picture = newPicture(device, layer.width, layer.height);
  const data = new Float32Array(layer.width * layer.height * 4);
  for (let p = 0; p < layer.width * layer.height; p++) {
    data.set(layer.data.subarray(p * 3, p * 3 + 3), p * 4);
    data[p * 4 + 3] = 0.5;
  }
  device.queue.writeTexture(
    { texture: picture.texture },
    data,
    { bytesPerRow: layer.width * 16 },
    [layer.width, layer.height],
  );
  return picture;
}

const floatsOn = (picture: Picture) =>
  Float32Array.from((picture.texture as unknown as FakeTexture).data);

/**
 * A shot as one of another size stands: made when it is used, whole or a
 * band of rows (here copied, so its pixels are the shot's), each told in
 * `made` while it is held.
 */
function sizingOf(
  device: GPUDevice,
  picture: Picture,
  made: Set<unknown>,
): ShotSizing {
  const copy = (top: number, bottom: number) => {
    const out = device.createTexture({
      size: [W, bottom - top + 1],
      format: 'rgba32float',
      usage: 0,
    });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToTexture(
      { texture: picture.texture, origin: [0, top] },
      { texture: out },
      [W, bottom - top + 1],
    );
    device.queue.submit([encoder.finish()]);
    made.add(out);
    return out;
  };
  return {
    whole: () => ({
      ...gridOfPicture({ ...picture, texture: copy(0, H - 1) }),
      owned: true,
    }),
    rows: (top, bottom) => {
      const texture = copy(top, bottom);
      return {
        texture,
        done: () => {
          made.delete(texture);
          texture.destroy();
        },
      };
    },
  };
}

/** The shots merged on `rows`, as RGBA floats; those `sized` as of another size (`sizingOf`). */
async function merged(
  rows: Rows,
  layers: Layer[],
  warps: (Warp | null)[],
  mode: string,
  {
    sized = () => false,
    told = () => {},
    kept = false,
  }: {
    sized?: (k: number) => boolean;
    told?: (done: number, of: number) => void;
    kept?: boolean;
  } = {},
): Promise<Float32Array> {
  const { device } = rows;
  const output = newPicture(device, W, H);
  const made = new Set<unknown>();
  const shots: GpuShot[] = layers.map((layer, k) => {
    const picture = pictureOf(device, layer);
    return {
      image:
        k && sized(k)
          ? sizingOf(device, picture, made)
          : gridOfPicture(picture),
      warp: warps[k],
    };
  });
  await mergeOn(rows, shots, mode, gridOfPicture(output), told, kept);
  return floatsOn(output);
}

const sameBits = (a: Float32Array, b: Float32Array) =>
  new Uint32Array(a.buffer).every(
    (bits, i) => bits === new Uint32Array(b.buffer)[i],
  );

const nameOf = (mode: string, warps: (Warp | null)[]) =>
  `${mode}, ${warps.length} shots${warps.some(Boolean) ? ', lined up' : ''}`;

describe('the GPU merge, pass by pass', () => {
  for (const { mode, warps, picks } of CASES) {
    const name = nameOf(mode, warps);
    it(`${name}: the CPU solvers' pixels, opaque`, async () => {
      const all = shots();
      const layers = picks.map((k) => all[k]);
      const gpu = await merged(
        rowsInMemory(fakeGpu().device),
        layers,
        warps,
        mode,
      );
      const cpu = cpuMerge(layers, warps, mode);
      let apart = 0;
      for (let p = 0; p < W * H; p++) {
        for (let c = 0; c < 3; c++) {
          apart = Math.max(
            apart,
            Math.abs(gpu[p * 4 + c] - cpu.data[p * 3 + c]),
          );
        }
        expect(gpu[p * 4 + 3]).toBe(1);
      }
      expect(apart).toBeLessThan(1e-5);
    });

    it(`${name}: past memory, a band at a time, the same floats within the pool`, async () => {
      const all = shots();
      const layers = picks.map((k) => all[k]);
      const whole = await merged(
        rowsInMemory(fakeGpu().device),
        layers,
        warps,
        mode,
      );
      for (const limit of [4096, 24 * 1024, 1024 * 1024]) {
        const pool = new SpillPool(limit, memoryDisk());
        const banded = await merged(
          rowsSpilled(fakeGpu().device, pool),
          layers,
          warps,
          mode,
        );
        expect(
          new Uint32Array(banded.buffer).every(
            (bits, i) => bits === new Uint32Array(whole.buffer)[i],
          ),
          `${limit}`,
        ).toBe(true);
        // What it made it let go. The blends' grids went to the disk and
        // came back (the per-pixel modes hold none), and what it held
        // stayed within the limit where its least band fits in it (a box
        // down reads the run of 16 rows a thread moves along, and the box
        // round it; a pile, a row of every shot).
        expect(pool.held, `${limit}`).toBe(0);
        if (limit < 1024 * 1024 && (mode === 'hdr' || mode === 'focus')) {
          expect(pool.written, `${limit}`).toBeGreaterThan(0);
        }
        const pileRow = mode === 'median' ? warps.length * W * 16 : 0;
        if (limit > Math.max(4096, pileRow)) {
          expect(pool.peak, `${limit}`).toBeLessThanOrEqual(limit);
        }
      }
    });
  }

  it('lets go of every texture it made, back to the pool', async () => {
    const all = shots();
    // A pile's too, past the shots a pass binds.
    for (const [mode, count] of [
      ['hdr', 2],
      ['focus', 2],
      ['median', 2],
      ['median', 21],
    ] as const) {
      const gpu = fakeGpu();
      const before = pooledPictureBytes();
      const output = newPicture(gpu.device, W, H);
      const shots = Array.from({ length: count }, (_, k) => ({
        image: gridOfPicture(pictureOf(gpu.device, all[k % 2])),
        warp: k ? MOVED : null,
      }));
      const given = new Set<unknown>([
        output.texture,
        ...shots.map(({ image }) => image.texture),
      ]);
      await mergeOn(
        rowsInMemory(gpu.device),
        shots,
        mode,
        gridOfPicture(output),
      );
      const left = [...gpu.live].filter((t) => !given.has(t));
      expect(
        left.reduce((bytes, t) => bytes + t.data.byteLength, 0),
        `${mode} ${count}`,
      ).toBe(pooledPictureBytes() - before);
    }
  });

  it('holds at most what `stackBytes` says, of shots of one size or of others', async () => {
    const all = shots();
    for (const { mode, warps, picks } of CASES) {
      for (const [others, kept] of [
        [false, false],
        [true, false],
        // Focus stacking keeping its groups' sharpness, when that fits.
        ...(mode === 'focus' ? [[false, true] as const] : []),
      ]) {
        emptyPool();
        const gpu = fakeGpu();
        const sized = (k: number) => others && k % 2 === 1;
        await merged(
          rowsInMemory(gpu.device),
          picks.map((k) => all[k]),
          warps,
          mode,
          { sized, kept },
        );
        // A shot of another size stands here as a copy at the result's
        // size, made when it is used: a size it is made to from.
        const sizes = picks.map((_, k) => ({
          width: sized(k) ? W + 1 : W,
          height: H,
        }));
        expect(
          gpu.peak(),
          `${nameOf(mode, warps)}${others ? ', of other sizes' : ''}`,
        ).toBeLessThanOrEqual(
          stackBytes({ width: W, height: H }, sizes, mode, {
            layers: PILE_LAYERS,
            kept,
          }),
        );
      }
    }
  });

  it('focus stacking keeping its groups’ sharpness makes the same floats, working it out once', async () => {
    const all = shots();
    for (const { mode, warps, picks } of CASES.filter(
      ({ mode }) => mode === 'focus',
    )) {
      const layers = picks.map((k) => all[k]);
      const again = fakeGpu();
      const worked = await merged(
        rowsInMemory(again.device),
        layers,
        warps,
        mode,
      );
      const once = fakeGpu();
      const kept = await merged(
        rowsInMemory(once.device),
        layers,
        warps,
        mode,
        {
          kept: true,
        },
      );
      const name = nameOf(mode, warps);
      expect(sameBits(kept, worked), name).toBe(true);
      // Each group's sharpness and its boxes once, not twice.
      const groups = Math.ceil(layers.length / 4);
      expect(again.passes() - once.passes(), name).toBe(groups * 3);
    }
  });

  it('sizes a shot of another size when it is used, the same floats, and lets it go', async () => {
    const all = shots();
    for (const { mode, warps, picks } of [
      ...CASES.filter(({ warps }) => warps.length <= 6),
      many('median', 70),
    ]) {
      const layers = picks.map((k) => all[k]);
      const whole = await merged(
        rowsInMemory(fakeGpu().device),
        layers,
        warps,
        mode,
      );
      const gpu = fakeGpu();
      const before = pooledPictureBytes();
      const sized = await merged(
        rowsInMemory(gpu.device),
        layers,
        warps,
        mode,
        {
          sized: (k) => k % 2 === 1,
        },
      );
      const name = nameOf(mode, warps);
      expect(sameBits(sized, whole), name).toBe(true);
      // All it holds is the shots, the result and the pool.
      const left = [...gpu.live].reduce(
        (bytes, t) => bytes + t.data.byteLength,
        0,
      );
      expect(left - (pooledPictureBytes() - before), name).toBe(
        (layers.length + 1) * W * H * 16,
      );
    }
  });

  it('a pile of more than its bytes hold a band at a time, the same floats', async () => {
    const all = shots();
    for (const { mode, warps, picks } of [
      many('median', 21),
      many('median', 70),
    ]) {
      const layers = picks.map((k) => all[k]);
      const whole = await merged(
        rowsInMemory(fakeGpu().device),
        layers,
        warps,
        mode,
      );
      for (const rows of [1, 4, 11]) {
        const bands: number[] = [];
        const banded = await merged(
          rowsInMemory(fakeGpu().device, layers.length * W * 16 * rows),
          layers,
          warps,
          mode,
          {
            sized: (k) => k % 3 === 0,
            told: (done, of) => {
              expect(of).toBe(H);
              bands.push(done);
            },
          },
        );
        expect(sameBits(banded, whole), `${mode} ${rows}`).toBe(true);
        // Told band by band.
        expect(bands.length).toBe(Math.ceil(H / rows));
        expect(bands.at(-1)).toBe(H);
      }
    }
  });

  it('tells how far, step by step, to the end', async () => {
    const all = shots();
    for (const { mode, warps, picks } of [
      many('hdr', 5),
      many('focus', 6),
      many('mean', 5),
      many('median', 5),
    ]) {
      const told: number[] = [];
      await merged(
        rowsInMemory(fakeGpu().device),
        picks.map((k) => all[k]),
        warps,
        mode,
        { told: (done, of) => told.push(done / of) },
      );
      // The median a band at a time: here one.
      expect(told.length, mode).toBeGreaterThan(mode === 'median' ? 0 : 1);
      expect(
        told.every((v, i) => !i || v >= told[i - 1]),
        mode,
      ).toBe(true);
      expect(told.at(-1), mode).toBe(1);
    }
  });

  it('says which pass the GPU failed and how, never a blank picture', async () => {
    const all = shots();
    for (const [mode, count, pass, filter] of [
      ['median', 70, 'stack median 70 shared 8', 'validation'],
      ['median', 300, 'stack median 300 shared 4', 'internal'],
      ['median', 1400, 'stack median 1400 by bits', 'internal'],
      ['median', 3, 'stack median 3 lined', 'internal'],
      ['median', 20, 'line up', 'out-of-memory'],
      ['mean', 3, 'stack mean', 'out-of-memory'],
      ['hdr', 3, 'fusion weight', 'validation'],
      ['focus', 3, 'contrast 3', 'internal'],
    ] as const) {
      const gpu = fakeGpu();
      gpu.invalid.set(pass, filter);
      const { warps, picks } = many(mode, count);
      await expect(
        merged(
          rowsInMemory(gpu.device),
          picks.map((k) => all[k]),
          warps,
          mode,
        ),
      ).rejects.toThrow(`${pass}: ${filter} error`);
    }
  });

  it('past memory, binds shots on the GPU as they are, a pass’s at a time, the same floats', async () => {
    const all = shots();
    for (const mode of ['hdr', 'focus', 'mean', 'median']) {
      const { warps, picks } = many(mode, 24);
      const layers = picks.map((k) => all[k]);
      const whole = await merged(
        rowsInMemory(fakeGpu().device),
        layers,
        warps,
        mode,
      );
      const { device } = fakeGpu();
      const pool = new SpillPool(24 * 1024, memoryDisk());
      const output = newPicture(device, W, H);
      const holding = new Set<number>();
      let most = 0;
      let bound = 0;
      let read = 0;
      const given = layers.map((layer, k): GpuShot => {
        const picture = pictureOf(device, layer);
        if (!k) return { image: gridOfPicture(picture), warp: warps[k] };
        const floats = floatsOn(picture);
        const photo: OtherPhoto = {
          width: W,
          height: H,
          picture: async () => {
            throw new Error('Never put up whole.');
          },
          rows: async (top, bottom) => {
            read++;
            return floats.slice(top * W * 4, bottom * W * 4);
          },
          // Every fifth is on the scratch: read a band of rows at a time.
          onGpu: async () => {
            if (k % 5 === 0) return null;
            expect(holding.has(k)).toBe(false);
            holding.add(k);
            most = Math.max(most, holding.size);
            bound++;
            return { picture, done: () => holding.delete(k) };
          },
          letGo() {},
        };
        return { image: gridOfPhoto(photo, pool), warp: warps[k] };
      });
      await mergeOn(
        rowsSpilled(device, pool),
        given,
        mode,
        gridOfPicture(output),
      );
      expect(sameBits(floatsOn(output), whole), mode).toBe(true);
      expect(bound, mode).toBeGreaterThan(0);
      expect(read, mode).toBeGreaterThan(0);
      // Never all 24 held: what one pass binds, let go after it.
      expect(most, mode).toBeLessThanOrEqual(4);
      expect(holding.size, mode).toBe(0);
      expect(pool.held, mode).toBe(0);
    }
  });

  it('past memory, lets go of a band’s rows it could not put up', async () => {
    const all = shots();
    for (const mode of ['hdr', 'median', 'mean']) {
      const gpu = fakeGpu();
      const pool = new SpillPool(24 * 1024, memoryDisk());
      const { warps, picks } = many(mode, 3);
      const output = newPicture(gpu.device, W, H);
      const given = picks.map((k) => pictureOf(gpu.device, all[k]));
      // The shots in the pool, so each band's rows are put up.
      const shotsInPool: GpuShot[] = [];
      const rows = rowsSpilled(gpu.device, pool);
      for (const [k, picture] of given.entries()) {
        const grid = rows.grid(W, H, 4);
        await rows.run(
          {
            name: 'copy',
            inputs: 1,
            output: 4,
            code: '',
          },
          [
            {
              grid: gridOfPicture(picture),
              reads: (from, to) => [from, to - 1],
            },
          ],
          grid,
        );
        shotsInPool.push({ image: grid, warp: warps[k] });
      }
      gpu.failWrites(1);
      await expect(
        mergeOn(rows, shotsInPool, mode, gridOfPicture(output)),
        mode,
      ).rejects.toThrow('The write failed.');
      for (const shot of shotsInPool) rows.close(shot.image as never);
      // Nothing held: neither the band's texture nor its bytes.
      expect(pool.held, mode).toBe(0);
      const kept = new Set<unknown>([
        output.texture,
        ...given.map((p) => p.texture),
      ]);
      expect([...gpu.live].filter((t) => !kept.has(t)).length, mode).toBe(0);
    }
  });
});
