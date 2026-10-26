import type { Plane, SpillPool } from '../../core/spill-plane';
import { type RowSpan, rowsAround, sameRows } from '../../stack/band-rows';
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
 * once at the end (a `main` of its own calls `gather_notes(index)` last). Pipelines are made once per shader and device.
 */

/** RGBA floats, or one float a pixel, `width` × `height`: on the GPU whole, or in a spill pool's plane. */
export type Grid = {
  readonly width: number;
  readonly height: number;
  readonly channels: 1 | 4;
  /** Its texture, row 0 at row 0 (null: in `plane`). */
  texture: GPUTexture | null;
  /** Its plane in a spill pool (null: on the GPU). */
  plane: Plane | null;
  /** Its texture was made for it, and goes with it (`Rows.close`). */
  readonly owned: boolean;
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
  /** Its `pixel` tells `note(c: vec3f)` colors, kept in the `Noted` given with each run. */
  notes?: boolean;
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
  /** Works out every row of `output` by `kernel`; `output` may be one of the inputs (read at its own pixel only). */
  run(
    kernel: BandKernel,
    inputs: BandInput[],
    output: Grid,
    values?: number[],
    table?: GPUBuffer,
    noted?: Noted,
  ): Promise<void>;
}

export const MOST_INPUTS = 16;
const MOST_VALUES = 8;
const WORKGROUP = 16;
/** `Band`: size (vec4i), inputs (16 vec4i), values (2 vec4f). */
const UNIFORM_BYTES = 16 + MOST_INPUTS * 16 + MOST_VALUES * 4;
const FIRST_INPUT = 3;
const NOTED = FIRST_INPUT + MOST_INPUTS;

const formatOf = (channels: 1 | 4): GPUTextureFormat =>
  channels === 4 ? 'rgba32float' : 'r32float';

function shaderOf(kernel: BandKernel): string {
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
${kernel.notes ? NOTES : ''}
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
 * 1; each workgroup's gathered, then kept in `noted` as integers in the
 * floats' order (`ordered`).
 */
const NOTES = /* wgsl */ `
@group(0) @binding(${NOTED}) var<storage, read_write> noted: array<atomic<i32>, 2>;
var<private> noted_low: f32 = 0.0;
var<private> noted_high: f32 = 1.0;
var<workgroup> group_low: atomic<i32>;
var<workgroup> group_high: atomic<i32>;
fn note(c: vec3f) {
  noted_low = min(noted_low, min(c.r, min(c.g, c.b)));
  noted_high = max(noted_high, max(c.r, max(c.g, c.b)));
}
fn ordered(v: f32) -> i32 {
  let bits = bitcast<i32>(v);
  return select(bits, bits ^ 0x7fffffff, bits < 0);
}
// Every thread of the workgroup, once its notes are all told.
fn gather_notes(index: u32) {
  atomicMin(&group_low, ordered(noted_low));
  atomicMax(&group_high, ordered(noted_high));
  workgroupBarrier();
  if (index == 0u) {
    atomicMin(&noted[0], atomicLoad(&group_low));
    atomicMax(&noted[1], atomicLoad(&group_high));
  }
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

/** Rows `from`–`to` of a `width` × `height` grid by `kernel`, into `target` (those rows from its row 0). */
function dispatch(
  device: GPUDevice,
  kernel: BandKernel,
  bound: Bound[],
  target: GPUTexture,
  size: { width: number; height: number; from: number; to: number },
  values: number[],
  table?: GPUBuffer,
  noted?: Noted,
) {
  if (bound.length !== kernel.inputs) {
    throw new Error(`${kernel.name} needs ${kernel.inputs} inputs.`);
  }
  if (kernel.table && !table)
    throw new Error(`${kernel.name} needs its table.`);
  if (kernel.notes && !noted) {
    throw new Error(`${kernel.name} needs its notes.`);
  }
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
  const pipeline = pipelineOf(device, shaderOf(kernel), kernel.name);
  const encoder = device.createCommandEncoder({ label: kernel.name });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniform } },
        { binding: 1, resource: target.createView() },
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

/** A plane of a spill pool (RGBA, or one float a pixel) as a grid, left to its keeper. */
export const gridOfPlane = (plane: Plane): Grid => ({
  width: plane.width,
  height: plane.height,
  channels: plane.channels === 1 ? 1 : 4,
  texture: null,
  plane,
  owned: false,
});

/* ---------- the whole picture on the GPU ---------- */

/** Passes over whole pictures on the GPU. */
export function rowsInMemory(device: GPUDevice): Rows {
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
    async run(kernel, inputs, output, values = [], table, noted) {
      const bound = inputs.map(({ grid }) => {
        if (!grid.texture) throw new Error(`${kernel.name}: a grid let go.`);
        return {
          texture: grid.texture,
          width: grid.width,
          height: grid.height,
          top: 0,
        };
      });
      // Written over itself: into a new texture, then the old let go.
      const over =
        !output.texture || inputs.some(({ grid }) => grid === output);
      if (over && !output.owned) {
        throw new Error(`${kernel.name}: a grid it does not keep.`);
      }
      const target = over
        ? textureOf(device, output.width, output.height, output.channels)
        : (output.texture as GPUTexture);
      dispatch(
        device,
        kernel,
        bound,
        target,
        {
          width: output.width,
          height: output.height,
          from: 0,
          to: output.height,
        },
        values,
        table,
        noted,
      );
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
      if (grid.owned) grid.plane?.close();
      grid.plane = null;
    },
    async run(kernel, inputs, output, values = [], table, noted) {
      const { width, height } = output;
      // Each output row's bytes and the input rows it reads, on the
      // CPU and the GPU at once.
      let perRow = bytesOf(output, 1);
      for (const { grid } of inputs) {
        if (grid.plane) perRow += bytesOf(grid, grid.height / height);
      }
      const side = device.limits.maxTextureDimension2D;
      const most = Math.max(1, Math.min(side, Math.floor(room / (2 * perRow))));
      /** A band's bytes: its rows, and the rows of the inputs it reads. */
      const bandBytes = (from: number, to: number) => {
        let bytes = bytesOf(output, to - from);
        for (const { grid, reads } of inputs) {
          if (!grid.plane) continue;
          const [top, bottom] = reads(from, to);
          bytes += bytesOf(grid, bottom - top + 1);
        }
        return bytes;
      };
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
        try {
          const bound: Bound[] = [];
          for (const { grid, reads } of inputs) {
            if (grid.texture) {
              bound.push({
                texture: grid.texture,
                width: grid.width,
                height: grid.height,
                top: 0,
              });
              continue;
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
              const texture = bandTexture(
                device,
                grid.width,
                lines,
                grid.channels,
              );
              made.push({ texture, bytes });
              device.queue.writeTexture(
                { texture },
                data as Float32Array,
                {
                  bytesPerRow: grid.width * grid.channels * 4,
                  rowsPerImage: lines,
                },
                [grid.width, lines],
              );
              bound.push({
                texture,
                width: grid.width,
                height: grid.height,
                top,
              });
            } finally {
              pool.done(data);
            }
          }
          const bytes = bytesOf(output, to - from);
          await pool.take(bytes);
          const target = bandTexture(device, width, to - from, output.channels);
          made.push({ texture: target, bytes });
          dispatch(
            device,
            kernel,
            bound,
            target,
            { width, height, from, to },
            values,
            table,
            noted,
          );
          if (output.texture) {
            const encoder = device.createCommandEncoder({ label: 'band in' });
            encoder.copyTextureToTexture(
              { texture: target },
              { texture: output.texture, origin: [0, from] },
              [width, to - from],
            );
            device.queue.submit([encoder.finish()]);
          } else if (output.plane) {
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
          for (const { texture, bytes } of made) {
            texture.destroy();
            pool.done(bytes);
          }
        }
      }
    },
  };
}
