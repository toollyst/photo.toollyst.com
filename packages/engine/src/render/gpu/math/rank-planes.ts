import { rowBands } from '../../../core/pixels/picture-tiles';
import { holding } from '../../spill-work';
import { isSoftwareDevice } from '../device';
import { BUFFER, MAP_READ } from '../flags';
import { computePipeline } from '../pass';
import { closePicture, newPicture, type Picture } from '../picture';
import {
  type KeyBits,
  listedPlanes,
  NEAR_CELL,
  nearCode,
  planesCode,
  TILE,
  tileCode,
  tileLayout,
} from './rank-wgsl';

/*
 * Worker only. The rank filter of a window past 3 × 3 (`rank.ts`): each
 * channel the value of a given rank in the square `r` pixels round each
 * pixel, edges held. Values are counted in steps, a sixteenth of a level:
 * an order statistic of values in steps is the step of the order
 * statistic, so the result is within half a step (1/8160) of the exact
 * one, and exact on a picture of whole levels (each level is a step).
 *
 * The answer is found a bit at a time, the highest first: of the window's
 * values still in question those with a 0 there are counted, and the rank
 * says whether it is one of them (the radix method; Ataman, Aatre and
 * Wong, 1980). The values lie as bit planes, 32 pixels to a word, so a
 * count is a few words' bits: no histogram, whose scattered writes a GPU
 * waits on.
 *
 * - Up to 15 px a window's row is within a word, and the 31 rows are in
 *   registers (`nearCode`).
 * - Past that an 8 × 8 tile shares the work. The region its windows cover
 *   has e more values than one window, so each of the 64 answers is of one
 *   of e + 1 ranks of it, whatever the picture: the tile finds the first
 *   and the last of them, lists the values between (1,184 of 7,744 at
 *   40 px), and each pixel finds its own among those in its window
 *   (`tileCode`).
 *
 * Keys of 13 bits hold ordinary light, −0.25 to 1.75 times white. A value
 * past them has the last key: it is counted rightly, and only the cells
 * with an answer there are gone over again, with as many bits as the
 * picture's own range takes.
 */

/** The first go's keys: their bits, and the step of the first. */
const PLANES = 13;
const FIRST_STEP = -1024;
/** The most bytes the planes of a band, and the keys beside them, may take. */
const BAND_BYTES = 96 * 1024 * 1024;

/** The farthest the filter looks: Median's own limit (docs/build/02-screens.md, S-14, takes it on). */
const MOST_RADIUS = 40;

/** Radii that share a shader, each up to the next: a slider's drag makes few of them. */
const NEAR = [4, 6, 8, 10, 12, 14, 15];
const FAR = [20, 24, 28, 34, MOST_RADIUS];

/** What a check or a bench may set: the bytes of a band, the way of the far radii at any, and the pixels a thread takes. */
export type RankHow = { bytes?: number; far?: boolean; abreast?: 2 | 4 };

type Buffers = 'bits' | 'found' | 'cells' | 'heads' | 'lists' | 'keys';
/** Where each is bound, the picture at 0, the numbers at 1 and the result at 5. */
const BOUND: Record<Buffers, number> = {
  bits: 2,
  found: 3,
  cells: 4,
  heads: 6,
  lists: 7,
  keys: 8,
};

/** A pass over cells: its shader, what it reads and writes, and the workgroups for so many cells. */
type CellPass = {
  code: string;
  uses: readonly (Buffers | 'input' | 'output')[];
  groups: (cells: number) => number;
};

type Way = {
  /** Pixels of a cell, what is listed to be gone over (again). */
  cell: readonly [number, number];
  reach: number;
  /** Cells a run takes: none keeps the GPU long. */
  run: number;
  /** Whether its passes read the keys themselves too. */
  keyed: boolean;
  passes: (keys: KeyBits) => readonly CellPass[];
  /** Bytes a run keeps between its passes. */
  heads: number;
  lists: (keys: KeyBits) => number;
};

/** Registers a thread may have: past them a GPU keeps the rest in memory, and is three times as slow (a Mac's, E-19). */
const REGISTERS = 96;

/**
 * Pixels a thread takes side by side: four where a window's row and three
 * pixels more are in a word, and its words and theirs in registers, which
 * the software adapter has no end of; else two.
 */
const abreastOf = (device: GPUDevice, reach: number) =>
  2 * reach + 4 <= 32 &&
  (isSoftwareDevice(device) || 5 * (2 * reach + 1) <= REGISTERS)
    ? 4
    : 2;

function wayOf(
  r: number,
  far: boolean,
  abreast: (reach: number) => number,
): Way {
  const reach = (far ? FAR : NEAR).find((most) => r <= most);
  if (!reach) {
    throw new Error(
      `The rank filter looks ${MOST_RADIUS} px round a pixel at the most, not ${r}.`,
    );
  }
  if (!far) {
    return {
      cell: NEAR_CELL,
      reach,
      run: 8192,
      keyed: false,
      passes: () => [
        {
          code: nearCode(reach, abreast(reach)),
          uses: ['input', 'bits', 'found', 'cells', 'output'],
          groups: (cells) => cells,
        },
      ],
      heads: 0,
      lists: () => 0,
    };
  }
  const run = 4096;
  const { words, head } = tileLayout(reach);
  return {
    cell: [TILE, TILE],
    reach,
    run,
    keyed: true,
    passes: (keys) => {
      const { search, gather, pick } = tileCode(reach, keys);
      return [
        {
          code: search,
          uses: ['bits', 'cells', 'heads'],
          groups: (cells) => cells,
        },
        {
          code: gather,
          uses: ['cells', 'heads', 'lists', 'keys'],
          groups: (cells) => Math.ceil((cells * 3 * words) / 64),
        },
        {
          code: pick,
          uses: ['input', 'found', 'cells', 'output', 'heads', 'lists'],
          groups: (cells) => cells,
        },
      ];
    },
    heads: run * 3 * head * 4,
    lists: (keys) => run * 3 * words * listedPlanes(keys) * 4,
  };
}

/** Pixels left clear beside each row, so a window past the picture's side has words to read. */
const PAD = 64;

type Limits = Pick<
  GPUSupportedLimits,
  'maxBufferSize' | 'maxStorageBufferBindingSize'
>;

/** How a go with keys of `planes` bits is laid out: words a row, bytes a row of each buffer, and bands of whole cells. */
function layoutOf(
  way: Way,
  limits: Limits,
  { width, height }: { width: number; height: number },
  planes: number,
  bytes: number,
) {
  const keys: KeyBits = planes > 16 ? 32 : 16;
  const words = Math.ceil((width + 2 * PAD) / 32) + 1;
  const rowOfBits = words * 3 * planes * 4;
  const rowOfKeys = way.keyed ? words * 3 * keys * 4 : 0;
  const most = Math.min(
    limits.maxBufferSize,
    limits.maxStorageBufferBindingSize,
  );
  const rows = Math.min(
    Math.floor(bytes / (rowOfBits + rowOfKeys)),
    Math.floor(most / Math.max(rowOfBits, rowOfKeys)),
  );
  const tall = way.cell[1];
  // What a window reads above and below the band.
  const more = 2 * way.reach;
  // Rows of cells a band has.
  const each = Math.max(1, Math.floor((rows - more) / tall));
  const bands = rowBands(height, 1, each * tall);
  const high = Math.min(each, Math.ceil(height / tall)) * tall + more;
  return {
    keys,
    words,
    each,
    bands,
    bits: rowOfBits * high,
    keyed: rowOfKeys * high,
    lists: way.lists(keys),
  };
}

/** Pixels across a block of cells: gone down before the next, so the planes a run reads are still in the GPU's caches. */
const BLOCK = 128;

/**
 * `cells` (x and y of each in a word) by their band, `each` rows of cells
 * of it, then by their block, otherwise as they come; and where each band
 * starts, the end of the last one last.
 */
export function inBlocks(
  cells: Uint32Array,
  each: number,
  bands: number,
  wide: number,
) {
  const of = Math.max(1, Math.floor(BLOCK / wide));
  const blocks = cells.reduce((most, cell) => Math.max(most, cell & 0xffff), 0);
  const across = Math.floor(blocks / of) + 1;
  const placeOf = (cell: number) =>
    Math.floor((cell >>> 16) / each) * across +
    Math.floor((cell & 0xffff) / of);
  const next = new Uint32Array(bands * across + 1);
  for (const cell of cells) next[placeOf(cell) + 1]++;
  for (let i = 1; i < next.length; i++) next[i] += next[i - 1];
  const starts = Array.from({ length: bands + 1 }, (_, i) => next[i * across]);
  const list = new Uint32Array(cells.length);
  for (const cell of cells) list[next[placeOf(cell)]++] = cell;
  return { list, starts };
}

/** The bits that hold every step from `-least` to `most`. */
const bitsOf = (most: number, least: number) =>
  Math.max(1, 32 - Math.clz32(most + least));

/**
 * Each channel of `picture` the value at place `target` of its window's
 * put in order (the square `r` px round each pixel); alpha kept. A new
 * picture. `told` hears how many cells each go takes.
 */
export async function planesRank(
  device: GPUDevice,
  picture: Picture,
  r: number,
  target: number,
  how: RankHow = {},
  told?: (cells: number) => void,
): Promise<Picture> {
  const { width, height } = picture;
  const { limits, queue } = device;
  const way = wayOf(
    r,
    how.far ?? r > NEAR[NEAR.length - 1],
    (reach) => how.abreast ?? abreastOf(device, reach),
  );
  const [wide, tall] = way.cell;
  const across = Math.ceil(width / wide);
  const down = Math.ceil(height / tall);
  const bandBytes = how.bytes ?? BAND_BYTES;
  const layout = (planes: number) =>
    layoutOf(way, limits, picture, planes, bandBytes);
  const cellBytes = across * down * 4;
  const foundBytes = 8 + Math.ceil((across * down) / 32) * 4;
  const heldBy = ({ bits, keyed, lists }: ReturnType<typeof layout>) =>
    bits + keyed + lists;
  // The second go's buffers, the largest there may be, take the first's place.
  const held =
    Math.max(heldBy(layout(PLANES)), heldBy(layout(32))) +
    way.heads +
    cellBytes +
    2 * foundBytes;
  return holding(held, async () => {
    const buffers = new Set<GPUBuffer>();
    const buffer = (size: number, usage: number) => {
      const made = device.createBuffer({ size, usage });
      buffers.add(made);
      return made;
    };
    const letGo = (...gone: (GPUBuffer | undefined)[]) => {
      for (const each of gone) {
        if (!each) continue;
        each.destroy();
        buffers.delete(each);
      }
    };
    const { STORAGE, UNIFORM, COPY_SRC, COPY_DST } = BUFFER;
    const uniform = buffer(48, UNIFORM | COPY_DST);
    const cells = buffer(cellBytes, STORAGE | COPY_DST);
    const found = buffer(foundBytes, STORAGE | COPY_SRC);
    const read = buffer(foundBytes, BUFFER.MAP_READ | COPY_DST);
    const heads = way.heads ? buffer(way.heads, STORAGE) : undefined;
    const result = newPicture(device, width, height);

    /** `some` cells (x and y of each in a word) worked out with keys of `planes` bits from `low` on, in the order they are given back. */
    const goOver = (
      some: Uint32Array,
      planes: number,
      low: number,
      clamped: boolean,
    ) => {
      told?.(some.length);
      const { keys, words, each, bands, bits, keyed, lists } = layout(planes);
      const { list, starts } = inBlocks(some, each, bands.length, wide);
      queue.writeBuffer(cells, 0, list);
      const kept: Partial<Record<Buffers, GPUBuffer>> = {
        bits: buffer(bits, STORAGE),
        keys: keyed ? buffer(keyed, STORAGE) : undefined,
        lists: lists ? buffer(lists, STORAGE) : undefined,
      };
      const views = {
        input: { binding: 0, resource: picture.texture.createView() },
        output: { binding: 5, resource: result.texture.createView() },
      };
      const passOf = (code: string, uses: CellPass['uses']) => {
        const pipeline = computePipeline(device, 'rank planes', code);
        const all = { ...kept, found, cells, heads };
        const group = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 1, resource: { buffer: uniform } },
            ...uses.map((name) => {
              if (name === 'input' || name === 'output') return views[name];
              const held = all[name];
              if (!held) throw new Error(`The rank filter has no ${name}.`);
              return { binding: BOUND[name], resource: { buffer: held } };
            }),
          ],
        });
        return { pipeline, group };
      };
      const laid = passOf(planesCode(planes, way.keyed ? keys : null), [
        'input',
        'bits',
        'found',
        ...(way.keyed ? (['keys'] as const) : []),
      ]);
      const passes = way
        .passes(keys)
        .map((pass) => ({ ...pass, ...passOf(pass.code, pass.uses) }));
      const submit = (
        top: number,
        first: number,
        count: number,
        run: (compute: GPUComputePassEncoder) => void,
      ) => {
        queue.writeBuffer(
          uniform,
          0,
          Int32Array.of(
            width,
            height,
            top,
            words,
            planes,
            low,
            r,
            target,
            first,
            count,
            clamped ? 1 : 0,
            PAD,
          ),
        );
        const encoder = device.createCommandEncoder({ label: 'rank planes' });
        const compute = encoder.beginComputePass();
        run(compute);
        compute.end();
        queue.submit([encoder.finish()]);
      };
      for (const [i, { y: top, rows }] of bands.entries()) {
        const first = starts[i];
        const last = starts[i + 1];
        if (last === first) continue;
        submit(top, 0, 0, (compute) => {
          compute.setPipeline(laid.pipeline);
          compute.setBindGroup(0, laid.group);
          compute.dispatchWorkgroups(
            Math.ceil(words / 64),
            Math.ceil(rows / tall) * tall + 2 * way.reach,
          );
        });
        for (let from = first; from < last; from += way.run) {
          const count = Math.min(way.run, last - from);
          submit(top, from, count, (compute) => {
            for (const { pipeline, group, groups } of passes) {
              compute.setPipeline(pipeline);
              compute.setBindGroup(0, group);
              compute.dispatchWorkgroups(groups(count));
            }
          });
        }
      }
      letGo(kept.bits, kept.keys, kept.lists);
      return list;
    };

    try {
      const all = new Uint32Array(across * down);
      for (let y = 0, i = 0; y < down; y++) {
        for (let x = 0; x < across; x++) all[i++] = x | (y << 16);
      }
      const gone = goOver(all, PLANES, FIRST_STEP, true);
      const encoder = device.createCommandEncoder({ label: 'rank found' });
      encoder.copyBufferToBuffer(found, 0, read, 0, foundBytes);
      queue.submit([encoder.finish()]);
      await read.mapAsync(MAP_READ);
      const words = new Uint32Array(read.getMappedRange());
      const [most, least] = words;
      const again = gone.filter(
        (_, i) => (words[2 + (i >> 5)] >>> (i & 31)) & 1,
      );
      if (again.length) goOver(again, bitsOf(most, least), -least, false);
      return result;
    } catch (error) {
      closePicture(device, result);
      throw error;
    } finally {
      letGo(...buffers);
    }
  });
}
