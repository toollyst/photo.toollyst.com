import {
  Plane,
  type PlaneReader,
  type SpillPool,
} from '../../core/pixels/spill-plane';
import {
  PILE_BYTES,
  type RowSpan,
  rowsAround,
  sameRows,
} from '../../stack/band-rows';
import { isSoftwareDevice } from './device';
import { BUFFER, MAP_READ, TEXTURE } from './flags';
import {
  closeFloats,
  closePicture,
  newFloats,
  newPicture,
  type Picture,
} from './picture';

/*
 * Worker only. Passes that work out rows `from`–`to` of a new grid from
 * the rows of their inputs round them, the same shader whether the whole
 * picture is on the GPU (`rowsInMemory`: one pass, the inputs whole) or
 * the work is past the memory it may hold (`rowsSpilled`: a band of rows
 * at a time, each input's rows the band reads put up from a plane of a
 * spill pool, the band read back into one). Every place a pass works
 * from is the pixel's own (absolute rows and columns, the picture's own
 * size): an input's band only says where its rows start in the texture.
 * So a band works out the same floats as the whole picture, bit for bit,
 * when its inputs hold the rows its pixels read (`stack/band-rows.ts`).
 * A pass is WGSL for one pixel, `fn pixel(x: i32, y: i32) -> vec4f`, that
 * reads input k with `load(in<k>, band.inputs[k], x, y)` (edges held) or
 * by hand (`band.inputs[k]` is its width, height and first row held),
 * its numbers with `band_value(i)`, and with `table` an array of floats.
 * A pass that `notes` tells `note(c)` the colors it reads: the least and
 * most of them all, over every band and pass given the same `Noted`, read
 * once at the end (a `main` of its own calls `gather_notes(index)` last).
 * A pass over more grids than it can bind reads them as a `Pile`: for
 * each band, every one worked out into a layer of one texture array
 * (`pile_load(k, x, y)`, its own pixel's row). Pipelines are made once
 * per shader and device.
 */

/** RGBA floats, or one float a pixel, `width` × `height`: on the GPU whole, or in a spill pool's plane. */
export type Grid = {
  readonly width: number;
  readonly height: number;
  readonly channels: 1 | 4;
  /** Its texture, row 0 at row 0 (null: in `plane`). */
  texture: GPUTexture | null;
  /** Its plane in a spill pool, or where its rows are read from (null: on the GPU). */
  plane: PlaneReader | null;
  /** Its texture was made for it, and goes with it (`Rows.close`). */
  readonly owned: boolean;
  /**
   * For a grid read from elsewhere (`plane`): all of it as a texture where
   * it is on the GPU now, held till `done`; null where it isn't.
   */
  onGpu?(): Promise<{ texture: GPUTexture; done(): void } | null>;
};

/** A pass: `inputs` grids in (`in0`…, at most `MOST_INPUTS`), one out. */
export type BandKernel = {
  /** A name for errors and GPU debugging. */
  name: string;
  inputs: number;
  /** What it writes: RGBA floats, or one float a pixel (the first). */
  output: 1 | 4;
  /** Reads `table`, an array of f32 given with each run. */
  table?: boolean;
  /** WGSL: helpers and `fn pixel(x: i32, y: i32) -> vec4f`. */
  code: string;
  /**
   * The pixels a workgroup of its own works out, when `code` holds its
   * own `main` (shared memory, a run of pixels a thread): it writes rows
   * from `band.size.z` to `band.size.w`, and pixel (`x`, `y`) as `pixel`
   * would. `aligned`: its workgroups' rows start at whole multiples of
   * `height` (the first at or before `band.size.z`), so a band works out
   * the same runs as the whole picture.
   */
  group?: { width: number; height: number; aligned?: boolean };
  /**
   * WGSL for the same floats with no memory shared (`fn pixel`, as `code`
   * without a `group`), for the software adapter: there a workgroup that
   * waits on its threads costs far more than reading a pixel again.
   */
  direct?: string;
  /** Its `pixel` tells `note(c: vec3f)` colors, kept in the `Noted` given with each run. */
  notes?: boolean;
  /** Its `pixel` reads the `Pile` given with each run, layer k by `pile_load(k, x, y)`. */
  pile?: boolean;
};

/**
 * Grids past the most a pass binds, read as one: for each band, each
 * source worked out by `fill` (one input, RGBA out, the source's own
 * values) into a layer of one texture array.
 */
export type Pile = {
  fill: BandKernel;
  sources: {
    input: BandInput;
    values: number[];
    /** Its own table, for the fill (else the run's). */
    table?: GPUBuffer;
    /**
     * Its rows `top`–`bottom` (both in) made when a band reads them, a
     * texture of theirs let go by `done` (a source sized a band at a
     * time); else its grid's.
     */
    made?: (
      top: number,
      bottom: number,
    ) => { texture: GPUTexture; done(): void };
  }[];
  /**
   * Told as each band is worked out: the rows done, of all of them; the
   * next band waits on what it gives back (`stack/gpu.ts` keeps the GPU's
   * queue short so).
   */
  banded?: (rows: number, height: number) => void | Promise<void>;
};

/** An input and the rows of it rows `from`–`to` of the output read. */
export type BandInput = {
  grid: Grid;
  reads: (from: number, to: number) => RowSpan;
};

/** Where passes run: the whole picture on the GPU, or a band at a time. */
export interface Rows {
  readonly device: GPUDevice;
  /** A new grid (its values are what the next pass writes). */
  grid(width: number, height: number, channels: 1 | 4): Grid;
  /** Lets a grid made here go. */
  close(grid: Grid): void;
  /**
   * Waits until the GPU has checked every pass asked of it so far, and
   * throws for the first it found invalid (a shader past a limit, a
   * binding too large), by its name: never a picture left blank unheard.
   * A run after such a pass throws it too.
   */
  validated(): Promise<void>;
  /** Works out every row of `output` by `kernel`; `output` may be one of the inputs (read at its own pixel only). */
  run(
    kernel: BandKernel,
    inputs: BandInput[],
    output: Grid,
    values?: number[],
    table?: GPUBuffer,
    noted?: Noted,
    pile?: Pile,
  ): Promise<void>;
}

export const MOST_INPUTS = 16;
const MOST_VALUES = 8;
const WORKGROUP = 16;
/** `Band`: size (vec4i), inputs (16 vec4i), values (2 vec4f). */
const UNIFORM_BYTES = 16 + MOST_INPUTS * 16 + MOST_VALUES * 4;
const FIRST_INPUT = 3;
const NOTED = FIRST_INPUT + MOST_INPUTS;
const PILE = NOTED + 1;
/** Bytes a pixel of a pile's layer: RGBA floats. */
const PILE_PIXEL = 16;

const formatOf = (channels: 1 | 4): GPUTextureFormat =>
  channels === 4 ? 'rgba32float' : 'r32float';

/** `kernel` as it runs on `device`: on the software adapter, its `direct` where it has one. */
const kernelOn = (device: GPUDevice, kernel: BandKernel): BandKernel =>
  kernel.direct !== undefined && isSoftwareDevice(device)
    ? { ...kernel, code: kernel.direct, group: undefined }
    : kernel;

function shaderOf(kernel: BandKernel, software: boolean): string {
  const inputs = Array.from(
    { length: kernel.inputs },
    (_, k) =>
      `@group(0) @binding(${FIRST_INPUT + k}) var in${k}: texture_2d<f32>;`,
  ).join('\n');
  return /* wgsl */ `
struct Band {
  size: vec4i,
  inputs: array<vec4i, ${MOST_INPUTS}>,
  values: array<vec4f, ${MOST_VALUES / 4}>,
}
@group(0) @binding(0) var<uniform> band: Band;
@group(0) @binding(1) var written: texture_storage_2d<${formatOf(kernel.output)}, write>;
${kernel.table ? '@group(0) @binding(2) var<storage, read> table: array<f32>;' : ''}
${inputs}
${kernel.notes ? notesOf(software) : ''}
${kernel.pile ? PILE_LOAD : ''}
fn band_value(i: u32) -> f32 {
  return band.values[i / 4u][i % 4u];
}
fn load(t: texture_2d<f32>, s: vec4i, x: i32, y: i32) -> vec4f {
  return textureLoad(t, vec2i(clamp(x, 0, s.x - 1), clamp(y, 0, s.y - 1) - s.z), 0);
}
${kernel.code}
${
  kernel.group
    ? ''
    : kernel.notes
      ? NOTING_MAIN
      : /* wgsl */ `
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = i32(id.x);
  let y = band.size.z + i32(id.y);
  if (x >= band.size.x || y >= band.size.w) { return; }
  textureStore(written, vec2i(x, y - band.size.z), pixel(x, y));
}
`
}`;
}

/**
 * `note`: the least and most of the colors a thread was told, with 0 and
 * 1; each workgroup's gathered (on the software adapter each thread's own,
 * no waiting), then kept in `noted` as integers in the floats' order
 * (`ordered`).
 */
const notesOf = (software: boolean) => /* wgsl */ `
@group(0) @binding(${NOTED}) var<storage, read_write> noted: array<atomic<i32>, 2>;
var<private> noted_low: f32 = 0.0;
var<private> noted_high: f32 = 1.0;
fn note(c: vec3f) {
  noted_low = min(noted_low, min(c.r, min(c.g, c.b)));
  noted_high = max(noted_high, max(c.r, max(c.g, c.b)));
}
fn ordered(v: f32) -> i32 {
  let bits = bitcast<i32>(v);
  return select(bits, bits ^ 0x7fffffff, bits < 0);
}
${
  software
    ? `fn gather_notes(index: u32) {
  let low = ordered(noted_low);
  let high = ordered(noted_high);
  if (low < atomicLoad(&noted[0])) { atomicMin(&noted[0], low); }
  if (high > atomicLoad(&noted[1])) { atomicMax(&noted[1], high); }
}`
    : `var<workgroup> group_low: atomic<i32>;
var<workgroup> group_high: atomic<i32>;
// Every thread of the workgroup, once its notes are all told.
fn gather_notes(index: u32) {
  atomicMin(&group_low, ordered(noted_low));
  atomicMax(&group_high, ordered(noted_high));
  workgroupBarrier();
  if (index == 0u) {
    atomicMin(&noted[0], atomicLoad(&group_low));
    atomicMax(&noted[1], atomicLoad(&group_high));
  }
}`
}
`;

/**
 * Layer k of the pile at a pixel of the band: in layer k of the array's
 * layers, as many bands down as k passes them.
 */
const PILE_LOAD = /* wgsl */ `
@group(0) @binding(${PILE}) var pile: texture_2d_array<f32>;
fn pile_load(k: i32, x: i32, y: i32) -> vec4f {
  let layers = i32(textureNumLayers(pile));
  let down = (k / layers) * (band.size.w - band.size.z);
  return textureLoad(pile, vec2i(x, y - band.size.z + down), k % layers, 0);
}
`;

/** The usual `main`, every thread on to the workgroup's notes. */
const NOTING_MAIN = /* wgsl */ `
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(
  @builtin(global_invocation_id) id: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  let x = i32(id.x);
  let y = band.size.z + i32(id.y);
  if (x < band.size.x && y < band.size.w) {
    textureStore(written, vec2i(x, y - band.size.z), pixel(x, y));
  }
  gather_notes(index);
}
`;

/** A float's bits as an integer in the floats' order (`ordered`), and back. */
const ordered = (bits: number) => (bits < 0 ? bits ^ 0x7fffffff : bits);

/** The least and most passes that `notes` were told (with 0 and 1), kept on the GPU: read once. */
export type Noted = {
  readonly buffer: GPUBuffer;
  read(): Promise<[number, number]>;
  close(): void;
};

/** A new `Noted`: 0 and 1 so far. */
export function notedOn(device: GPUDevice): Noted {
  const start = new Int32Array(new Float32Array([0, 1]).buffer).map(ordered);
  const buffer = device.createBuffer({
    size: 8,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(buffer, 0, start);
  return {
    buffer,
    async read() {
      const read = device.createBuffer({
        size: 8,
        usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
      });
      try {
        const encoder = device.createCommandEncoder({ label: 'noted' });
        encoder.copyBufferToBuffer(buffer, 0, read, 0, 8);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(MAP_READ);
        const ints = new Int32Array(read.getMappedRange().slice(0)).map(
          ordered,
        );
        const [least, most] = new Float32Array(ints.buffer);
        return [least, most];
      } finally {
        read.destroy();
      }
    },
    close: () => buffer.destroy(),
  };
}

const pipelines = new WeakMap<GPUDevice, Map<string, GPUComputePipeline>>();

function pipelineOf(device: GPUDevice, code: string, label: string) {
  let made = pipelines.get(device);
  if (!made) {
    made = new Map();
    pipelines.set(device, made);
  }
  let pipeline = made.get(code);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label,
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label, code }),
        entryPoint: 'main',
      },
    });
    made.set(code, pipeline);
  }
  return pipeline;
}

/** An input as bound: its texture, the grid's size, and the grid's row its row 0 holds. */
type Bound = {
  texture: GPUTexture;
  width: number;
  height: number;
  top: number;
};

/**
 * The errors a pass is checked for: invalid (past a limit), internal (a
 * pipeline Metal could not make) and out of memory; each would otherwise
 * leave the pass unwritten.
 */
const FILTERS: GPUErrorFilter[] = ['out-of-memory', 'internal', 'validation'];

/** What the GPU says of the passes asked of it: the first that failed, by name, once each is checked. */
type Validation = {
  check(device: GPUDevice, name: string, work: () => void): void;
  /** Throws the first pass found invalid so far. */
  thrown(): void;
  settled(): Promise<void>;
};

function validation(): Validation {
  const pending: Promise<void>[] = [];
  let failed: Error | null = null;
  const thrown = () => {
    if (failed) throw failed;
  };
  return {
    check(device, name, work) {
      for (const filter of FILTERS) device.pushErrorScope(filter);
      try {
        work();
      } finally {
        for (const _ of FILTERS) {
          pending.push(
            device.popErrorScope().then((error) => {
              if (error && !failed)
                failed = new Error(`${name}: ${error.message}`);
            }),
          );
        }
      }
    },
    thrown,
    async settled() {
      await Promise.all(pending.splice(0));
      thrown();
    },
  };
}

/** Rows `from`–`to` of a `width` × `height` grid by `kernel`, into `target` (those rows from its row 0), checked by `checks`. */
function dispatch(
  checks: Validation,
  device: GPUDevice,
  kernel: BandKernel,
  bound: Bound[],
  target: GPUTextureView,
  size: { width: number; height: number; from: number; to: number },
  values: number[],
  table?: GPUBuffer,
  noted?: Noted,
  pile?: GPUTexture,
) {
  if (bound.length !== kernel.inputs) {
    throw new Error(`${kernel.name} needs ${kernel.inputs} inputs.`);
  }
  if (kernel.table && !table)
    throw new Error(`${kernel.name} needs its table.`);
  if (kernel.notes && !noted) {
    throw new Error(`${kernel.name} needs its notes.`);
  }
  if (kernel.pile && !pile) throw new Error(`${kernel.name} needs its pile.`);
  checks.check(device, kernel.name, () =>
    encode(device, kernel, bound, target, size, values, table, noted, pile),
  );
}

function encode(
  device: GPUDevice,
  asked: BandKernel,
  bound: Bound[],
  target: GPUTextureView,
  size: { width: number; height: number; from: number; to: number },
  values: number[],
  table?: GPUBuffer,
  noted?: Noted,
  pile?: GPUTexture,
) {
  const kernel = kernelOn(device, asked);
  const data = new ArrayBuffer(UNIFORM_BYTES);
  const ints = new Int32Array(data);
  ints.set([size.width, size.height, size.from, size.to]);
  for (const [k, b] of bound.entries()) {
    ints.set([b.width, b.height, b.top, 0], 4 + k * 4);
  }
  new Float32Array(data, 16 + MOST_INPUTS * 16).set(values);
  const uniform = device.createBuffer({
    size: UNIFORM_BYTES,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, data);
  const pipeline = pipelineOf(
    device,
    shaderOf(kernel, isSoftwareDevice(device)),
    kernel.name,
  );
  const encoder = device.createCommandEncoder({ label: kernel.name });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniform } },
        { binding: 1, resource: target },
        ...(kernel.table && table
          ? [{ binding: 2, resource: { buffer: table } }]
          : []),
        ...bound.map((b, k) => ({
          binding: FIRST_INPUT + k,
          resource: b.texture.createView(),
        })),
        ...(kernel.notes && noted
          ? [{ binding: NOTED, resource: { buffer: noted.buffer } }]
          : []),
        ...(kernel.pile && pile
          ? [
              {
                binding: PILE,
                resource: pile.createView({ dimension: '2d-array' }),
              },
            ]
          : []),
      ],
    }),
  );
  const group = kernel.group ?? { width: WORKGROUP, height: WORKGROUP };
  const first = group.aligned
    ? Math.floor(size.from / group.height) * group.height
    : size.from;
  compute.dispatchWorkgroups(
    Math.ceil(size.width / group.width),
    Math.ceil((size.to - first) / group.height),
  );
  compute.end();
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
}

/** A texture of one float a pixel, or a picture's (RGBA), from the pool when it can. */
function textureOf(
  device: GPUDevice,
  width: number,
  height: number,
  channels: 1 | 4,
): GPUTexture {
  if (channels === 4) return newPicture(device, width, height).texture;
  return newFloats(device, width, height);
}

/** Lets a texture made by `textureOf` go, back to the pool. */
function letGo(device: GPUDevice, texture: GPUTexture, channels: 1 | 4) {
  if (channels === 4) {
    closePicture(device, {
      texture,
      width: texture.width,
      height: texture.height,
    });
  } else {
    closeFloats(device, texture);
  }
}

/** The layers of a pile of `count`'s array: as many as a texture array holds, the rest down them. */
const pileLayers = (device: GPUDevice, count: number) =>
  Math.min(count, device.limits.maxTextureArrayLayers);

/** The most rows a band of a pile of `count` holds: what its array's side holds, and `bytes`. */
function pileRows(
  device: GPUDevice,
  count: number,
  width: number,
  bytes: number,
) {
  const down = Math.ceil(count / pileLayers(device, count));
  return Math.max(
    1,
    Math.min(
      Math.floor(device.limits.maxTextureDimension2D / down),
      Math.floor(bytes / (count * width * PILE_PIXEL)),
    ),
  );
}

/** A grid's input as bound for rows `from`–`to`, and its letting go once used. */
type Put = { bound: Bound; done(): void };

/**
 * The texture array a pile of `count` sources `width` wide is made in, a
 * band of up to `rows` rows at a time: made once for every band (a new
 * one a band, cleared each time, took ten times the filling).
 */
function pileTexture(
  device: GPUDevice,
  count: number,
  width: number,
  rows: number,
): GPUTexture {
  const layers = pileLayers(device, count);
  return device.createTexture({
    label: 'pile',
    size: [width, rows * Math.ceil(count / layers), layers],
    format: 'rgba32float',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.STORAGE_BINDING | TEXTURE.COPY_DST,
  });
}

/**
 * Rows `from`–`to` of `pile` (the output `width` × `height`) into
 * `texture` (`pileTexture`; every pixel a band reads written again):
 * source k worked out by the pile's `fill` into layer k (past the array's
 * layers, worked out apart and copied down them), each source's rows
 * bound by `put` and let go once it is.
 */
async function pileOf(
  checks: Validation,
  device: GPUDevice,
  pile: Pile,
  size: { width: number; height: number; from: number; to: number },
  put: (input: BandInput) => Promise<Put>,
  texture: GPUTexture,
  table?: GPUBuffer,
) {
  const { width, from, to } = size;
  const count = pile.sources.length;
  const layers = pileLayers(device, count);
  const rows = to - from;
  for (const [k, source] of pile.sources.entries()) {
    const { input, values } = source;
    const { bound, done } = source.made
      ? madeRows(input, size.from, size.to, source.made)
      : await put(input);
    const given = source.table ?? table;
    try {
      const down = Math.floor(k / layers);
      const layer = k % layers;
      if (!down) {
        const view = texture.createView({
          dimension: '2d',
          baseArrayLayer: layer,
          arrayLayerCount: 1,
        });
        dispatch(checks, device, pile.fill, [bound], view, size, values, given);
        continue;
      }
      const apart = bandTexture(device, width, rows, 4);
      dispatch(
        checks,
        device,
        pile.fill,
        [bound],
        apart.createView(),
        size,
        values,
        given,
      );
      const encoder = device.createCommandEncoder({ label: 'pile' });
      encoder.copyTextureToTexture(
        { texture: apart },
        { texture, origin: [0, down * rows, layer] },
        [width, rows],
      );
      device.queue.submit([encoder.finish()]);
      apart.destroy();
    } finally {
      done();
    }
  }
}

/** A source's rows a band reads, made for it (`Pile`'s `made`), bound where they start. */
function madeRows(
  { grid, reads }: BandInput,
  from: number,
  to: number,
  made: NonNullable<Pile['sources'][number]['made']>,
): Put {
  const [top, bottom] = reads(from, to);
  const { texture, done } = made(top, bottom);
  return {
    bound: { texture, width: grid.width, height: grid.height, top },
    done,
  };
}

/** A picture as an RGBA grid on the GPU, left to its keeper. */
export const gridOfPicture = (picture: Picture): Grid => ({
  width: picture.width,
  height: picture.height,
  channels: 4,
  texture: picture.texture,
  plane: null,
  owned: false,
});

/** `grid` read at each output pixel's own row. */
export const sameInput = (grid: Grid): BandInput => ({ grid, reads: sameRows });

/** `grid` read `reach` rows round each output pixel's row, as far as it goes. */
export const around = (grid: Grid, reach: number): BandInput => ({
  grid,
  reads: (from, to) => rowsAround(grid.height, reach, from, to),
});

/** A plane of a spill pool (RGBA, or one float a pixel), or rows read elsewhere, as a grid, left to its keeper. */
export const gridOfPlane = (plane: PlaneReader): Grid => ({
  width: plane.width,
  height: plane.height,
  channels: plane.channels === 1 ? 1 : 4,
  texture: null,
  plane,
  owned: false,
});

/* ---------- the whole picture on the GPU ---------- */

/** Passes over whole pictures on the GPU. */
export function rowsInMemory(
  device: GPUDevice,
  /** The most bytes a pile holds at once (`PILE_BYTES`): it is made a band at a time. */
  pileBytes = PILE_BYTES,
): Rows {
  const checks = validation();
  return {
    device,
    grid: (width, height, channels) => ({
      width,
      height,
      channels,
      texture: textureOf(device, width, height, channels),
      plane: null,
      owned: true,
    }),
    close(grid) {
      if (grid.owned && grid.texture) {
        letGo(device, grid.texture, grid.channels);
      }
      grid.texture = null;
    },
    validated: () => checks.settled(),
    async run(kernel, inputs, output, values = [], table, noted, pile) {
      checks.thrown();
      const whole = (grid: Grid): Bound => {
        if (!grid.texture) throw new Error(`${kernel.name}: a grid let go.`);
        return {
          texture: grid.texture,
          width: grid.width,
          height: grid.height,
          top: 0,
        };
      };
      const bound = inputs.map(({ grid }) => whole(grid));
      // Written over itself: into a new texture, then the old let go.
      const over =
        !output.texture || inputs.some(({ grid }) => grid === output);
      if (over && !output.owned) {
        throw new Error(`${kernel.name}: a grid it does not keep.`);
      }
      const target = over
        ? textureOf(device, output.width, output.height, output.channels)
        : (output.texture as GPUTexture);
      const { width, height } = output;
      try {
        if (!pile) {
          dispatch(
            checks,
            device,
            kernel,
            bound,
            target.createView(),
            { width, height, from: 0, to: height },
            values,
            table,
            noted,
          );
        } else {
          // A band of rows at a time, its pile within `pileBytes`.
          const most = pileRows(device, pile.sources.length, width, pileBytes);
          const put = async ({ grid }: BandInput): Promise<Put> => ({
            bound: whole(grid),
            done: () => {},
          });
          const piled = pileTexture(
            device,
            pile.sources.length,
            width,
            Math.min(most, height),
          );
          try {
            for (let from = 0; from < height; from += most) {
              const to = Math.min(height, from + most);
              const size = { width, height, from, to };
              await pileOf(checks, device, pile, size, put, piled, table);
              const all = to - from === height;
              const band = all
                ? target
                : bandTexture(device, width, to - from, output.channels);
              try {
                dispatch(
                  checks,
                  device,
                  kernel,
                  bound,
                  band.createView(),
                  size,
                  values,
                  table,
                  noted,
                  piled,
                );
                if (!all) {
                  const encoder = device.createCommandEncoder({
                    label: 'band in',
                  });
                  encoder.copyTextureToTexture(
                    { texture: band },
                    { texture: target, origin: [0, from] },
                    [width, to - from],
                  );
                  device.queue.submit([encoder.finish()]);
                }
              } finally {
                if (!all) band.destroy();
              }
              await pile.banded?.(to, height);
            }
          } finally {
            piled.destroy();
          }
        }
      } catch (error) {
        if (over) letGo(device, target, output.channels);
        throw error;
      }
      if (over) {
        if (output.texture) letGo(device, output.texture, output.channels);
        output.texture = target;
      }
    },
  };
}

/* ---------- a band at a time ---------- */

const bytesOf = (grid: Grid, rows: number) =>
  grid.width * rows * grid.channels * 4;

/** A texture for a band: one float a pixel, or RGBA. */
const bandTexture = (
  device: GPUDevice,
  width: number,
  rows: number,
  channels: 1 | 4,
) =>
  device.createTexture({
    size: [width, rows],
    format: formatOf(channels),
    usage:
      TEXTURE.TEXTURE_BINDING |
      TEXTURE.STORAGE_BINDING |
      TEXTURE.COPY_SRC |
      TEXTURE.COPY_DST,
  });

/** A band's floats read off the GPU, row by row, counted in `pool` (the caller gives them back). */
async function readBand(
  device: GPUDevice,
  texture: GPUTexture,
  channels: 1 | 4,
  pool: SpillPool,
): Promise<Float32Array> {
  const { width, height } = texture;
  const row = width * channels * 4;
  const stride = Math.ceil(row / 256) * 256;
  const buffer = device.createBuffer({
    size: stride * height,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  try {
    const encoder = device.createCommandEncoder({ label: 'band' });
    encoder.copyTextureToBuffer(
      { texture },
      { buffer, bytesPerRow: stride, rowsPerImage: height },
      [width, height],
    );
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(MAP_READ);
    const out = new Float32Array(width * height * channels);
    await pool.take(out.byteLength);
    const mapped = new Float32Array(buffer.getMappedRange());
    const rowFloats = row / 4;
    for (let y = 0; y < height; y++) {
      out.set(
        mapped.subarray((y * stride) / 4, (y * stride) / 4 + rowFloats),
        y * rowFloats,
      );
    }
    buffer.unmap();
    return out;
  } finally {
    buffer.destroy();
  }
}

/** The share of the pool's limit one band's parts may take: the rest is for its planes' tiles. */
const BAND_SHARE = 0.5;

/**
 * Passes a band of rows at a time, past the memory the work may hold:
 * grids are planes of `pool`'s, each band's input rows put up to the GPU,
 * worked out and read back. Grids on the GPU (`gridOfPicture`) are read
 * whole; one written on the GPU gets each band copied in.
 */
export function rowsSpilled(device: GPUDevice, pool: SpillPool): Rows {
  const room = Math.max(1, Math.floor(pool.limit * BAND_SHARE));
  const checks = validation();
  return {
    device,
    grid: (width, height, channels) => ({
      width,
      height,
      channels,
      texture: null,
      plane: pool.plane(width, height, channels),
      owned: true,
    }),
    close(grid) {
      if (grid.owned && grid.plane instanceof Plane) grid.plane.close();
      grid.plane = null;
    },
    validated: () => checks.settled(),
    async run(kernel, inputs, output, values = [], table, noted, pile) {
      checks.thrown();
      const { width, height } = output;
      const sources = pile?.sources.map(({ input }) => input) ?? [];
      const piled = sources.length * width * PILE_PIXEL;
      // Each output row's bytes and the input rows it reads (a pile's
      // sources one at a time, its layers all), on the CPU and the GPU
      // at once.
      let perRow = bytesOf(output, 1) + piled;
      for (const { grid } of inputs) {
        if (grid.plane) perRow += bytesOf(grid, grid.height / height);
      }
      let source = 0;
      for (const { grid } of sources) {
        if (grid.plane) {
          source = Math.max(source, bytesOf(grid, grid.height / height));
        }
      }
      perRow += source;
      const side = pile
        ? pileRows(device, sources.length, width, Number.POSITIVE_INFINITY)
        : device.limits.maxTextureDimension2D;
      const most = Math.max(1, Math.min(side, Math.floor(room / (2 * perRow))));
      const readBytes = (
        { grid, reads }: BandInput,
        from: number,
        to: number,
      ) => {
        if (!grid.plane) return 0;
        const [top, bottom] = reads(from, to);
        return bytesOf(grid, bottom - top + 1);
      };
      /** A band's bytes: its rows, and the rows of the inputs it reads. */
      const bandBytes = (from: number, to: number) => {
        let bytes = bytesOf(output, to - from) + piled * (to - from);
        for (const input of inputs) bytes += readBytes(input, from, to);
        let most = 0;
        for (const input of sources) {
          most = Math.max(most, readBytes(input, from, to));
        }
        return bytes + most;
      };
      /**
       * An input's rows that rows `from`–`to` read: a grid on the GPU
       * whole, as is one kept elsewhere that is there now; one in a plane
       * put up, let go once it is used.
       */
      const put = async (
        { grid, reads }: BandInput,
        from: number,
        to: number,
      ): Promise<Put> => {
        if (grid.texture) {
          return {
            bound: {
              texture: grid.texture,
              width: grid.width,
              height: grid.height,
              top: 0,
            },
            done: () => {},
          };
        }
        const there = await grid.onGpu?.();
        if (there) {
          const { width, height } = grid;
          return {
            bound: { texture: there.texture, width, height, top: 0 },
            done: there.done,
          };
        }
        if (!grid.plane) throw new Error(`${kernel.name}: a grid let go.`);
        const [top, bottom] = reads(from, to);
        const lines = bottom - top + 1;
        const data = await grid.plane.read({
          x: 0,
          y: top,
          width: grid.width,
          height: lines,
        });
        try {
          const bytes = bytesOf(grid, lines);
          await pool.take(bytes);
          const texture = bandTexture(device, grid.width, lines, grid.channels);
          const done = () => {
            texture.destroy();
            pool.done(bytes);
          };
          try {
            device.queue.writeTexture(
              { texture },
              data as Float32Array,
              {
                bytesPerRow: grid.width * grid.channels * 4,
                rowsPerImage: lines,
              },
              [grid.width, lines],
            );
          } catch (error) {
            done();
            throw error;
          }
          return {
            bound: { texture, width: grid.width, height: grid.height, top },
            done,
          };
        } finally {
          pool.done(data);
        }
      };
      /** The pile's texture, made for the first band and kept for the rest. */
      let piles: { texture: GPUTexture; bytes: number } | null = null;
      try {
        for (let from = 0, rows = most; from < height; from += rows) {
          // Fewer rows where what a band reads round them is more (a box
          // reaching far), down to one.
          rows = most;
          while (
            rows > 1 &&
            2 * bandBytes(from, Math.min(height, from + rows)) > room
          ) {
            rows = Math.ceil(rows / 2);
          }
          const to = Math.min(height, from + rows);
          const made: { texture: GPUTexture; bytes: number }[] = [];
          const puts: Put[] = [];
          try {
            const bound: Bound[] = [];
            for (const input of inputs) {
              const one = await put(input, from, to);
              puts.push(one);
              bound.push(one.bound);
            }
            if (pile && !piles) {
              const bytes = piled * Math.min(most, height);
              await pool.take(bytes);
              piles = {
                texture: pileTexture(
                  device,
                  pile.sources.length,
                  width,
                  Math.min(most, height),
                ),
                bytes,
              };
            }
            if (pile && piles) {
              await pileOf(
                checks,
                device,
                pile,
                { width, height, from, to },
                (input) => put(input, from, to),
                piles.texture,
                table,
              );
            }
            const bytes = bytesOf(output, to - from);
            await pool.take(bytes);
            const target = bandTexture(
              device,
              width,
              to - from,
              output.channels,
            );
            made.push({ texture: target, bytes });
            dispatch(
              checks,
              device,
              kernel,
              bound,
              target.createView(),
              { width, height, from, to },
              values,
              table,
              noted,
              piles?.texture,
            );
            if (output.texture) {
              const encoder = device.createCommandEncoder({ label: 'band in' });
              encoder.copyTextureToTexture(
                { texture: target },
                { texture: output.texture, origin: [0, from] },
                [width, to - from],
              );
              device.queue.submit([encoder.finish()]);
            } else if (output.plane instanceof Plane) {
              const floats = await readBand(
                device,
                target,
                output.channels,
                pool,
              );
              try {
                await output.plane.write(floats, {
                  x: 0,
                  y: from,
                  width,
                  height: to - from,
                });
              } finally {
                pool.done(floats);
              }
            } else {
              throw new Error(`${kernel.name}: a grid let go.`);
            }
          } finally {
            for (const one of puts) one.done();
            for (const { texture, bytes } of made) {
              texture.destroy();
              pool.done(bytes);
            }
          }
          if (pile) await pile.banded?.(to, height);
        }
      } finally {
        if (piles) {
          piles.texture.destroy();
          pool.done(piles.bytes);
        }
      }
    },
  };
}
