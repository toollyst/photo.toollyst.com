import type { PropSchema, PropsOf } from '../../../schema';
import { uploadTable } from '../asset-tables';
import { BUFFER } from '../flags';
import {
  computePipeline,
  type PointOp,
  runPoint,
  WGSL_COLOR,
  WGSL_SAMPLE,
  WGSL_TABLE_READS,
  WORKGROUP,
} from '../pass';
import { newPicture, type Picture } from '../picture';
import type { GpuRenderer } from '../renderer';

/*
 * Worker only. Layers that change each pixel's color alone (a point
 * pass: `PointOp`), several in a row, as one pass over the picture: each
 * pixel goes through them all in turn, held in registers, so a chain of
 * adjustments reads and writes the picture once instead of once a layer
 * (G5, docs/high-bit-pipeline.md). Each layer's own WGSL, and below full
 * opacity laid over what it changed as the blend lays a Normal layer: the
 * floats of running them one by one, but for how the GPU's compiler
 * rounds the code joined (Metal: 1.2e-5 at most after ten adjustments on
 * values past 0–1).
 */

/**
 * A layer whose GPU work is one point pass: the pass and its numbers for
 * these settings at this size, `'same'` when it changes nothing, or null
 * when it can't say from its settings alone (automatic levels count the
 * picture first).
 */
export type GpuPoint<S extends PropSchema> = (
  props: PropsOf<S>,
  size: { width: number; height: number },
) => PointOp | 'same' | null;

/** The layer's GPU renderer from its point: the pass run alone. */
export const pointRenderer =
  <S extends PropSchema>(point: GpuPoint<S>): GpuRenderer<S> =>
  (input, props, { device }) => {
    const op = point(props, input);
    if (op === 'same') return input;
    if (!op)
      throw new Error('This layer has no point pass for these settings.');
    return runPoint(device, op, input);
  };

/** One layer of a fused run: its point, laid at `opacity` (0–100). */
export type FusedLayer = { op: PointOp; opacity: number };

/** Top-level names a pass declares, renamed apart in a fused shader. */
const DECLARED =
  /^(?:fn|const|struct|alias|override|var(?:<[^>]*>)?)\s+([A-Za-z_]\w*)/gm;

/** `code` with each `table[i]` read from `base` on: `table[base + (i)]`. */
export function rebasedTable(code: string, base: string): string {
  let out = '';
  let from = 0;
  const reads = /(?<![\w.])table\[/g;
  for (;;) {
    reads.lastIndex = from;
    const found = reads.exec(code);
    if (!found) return out + code.slice(from);
    const open = found.index + found[0].length;
    let depth = 1;
    let at = open;
    while (depth > 0) {
      if (at >= code.length) throw new Error('A table read is not closed.');
      if (code[at] === '[') depth++;
      else if (code[at] === ']') depth--;
      at++;
    }
    const inner = rebasedTable(code.slice(open, at - 1), base);
    out += `${code.slice(from, found.index)}table[${base} + (${inner})]`;
    from = at;
  }
}

/**
 * Pass `k`'s code for a fused shader: its names suffixed `_k`, its values
 * read from `numbers` at `first` on (in the pass's order), its table from
 * the base `numbers` holds at `base` (as u32 bits).
 */
export function fusedPassCode(
  op: PointOp,
  k: number,
  first: number,
  base: number | null,
): string {
  const { pass } = op;
  if (/\binput\b/.test(pass.code.replace(/textureDimensions\(input\)/g, ''))) {
    throw new Error(`${pass.name} reads its input beyond the pixel.`);
  }
  let code = pass.code.replace(/(?<![\w.])values\.(\w+)/g, (_, name) => {
    const at = pass.values.indexOf(name);
    if (at < 0) throw new Error(`${pass.name} has no value "${name}".`);
    return `numbers[${first + at}u]`;
  });
  const names = new Set([...code.matchAll(DECLARED)].map((m) => m[1]));
  if (base !== null) {
    code = rebasedTable(code, `bitcast<u32>(numbers[${base}u])`);
    names.add('curve_at');
    names.add('lut3_at');
  }
  for (const name of names) {
    code = code.replace(
      new RegExp(`(?<![\\w.])${name}\\b`, 'g'),
      `${name}_${k}`,
    );
  }
  const reads =
    base === null
      ? ''
      : /* wgsl */ `
fn curve_at_${k}(v: f32, start: u32, count: u32) -> f32 {
  return curve_at(v, bitcast<u32>(numbers[${base}u]) + start, count);
}
fn lut3_at_${k}(c: vec3f, start: u32, size: u32) -> vec3f {
  return lut3_at(c, bitcast<u32>(numbers[${base}u]) + start, size);
}`;
  return `${reads}\n${code}`;
}

type Layout = {
  code: string;
  /** Each layer's numbers' first place in `numbers`, its table's base's and its opacity's. */
  places: { first: number; base: number | null; fade: number | null }[];
  count: number;
};

const passIds = new WeakMap<PointOp['pass'], number>();
let nextPassId = 0;
const layouts = new Map<string, Layout>();

/** The fused shader and where each layer's numbers go, made once for the same passes and fades. */
export function fusedLayout(layers: readonly FusedLayer[]): Layout {
  const key = layers
    .map(({ op, opacity }) => {
      let id = passIds.get(op.pass);
      if (id === undefined) {
        id = nextPassId++;
        passIds.set(op.pass, id);
      }
      return `${id}${opacity < 100 ? '~' : ''}`;
    })
    .join(' ');
  let layout = layouts.get(key);
  if (!layout) {
    layout = layoutOf(layers);
    layouts.set(key, layout);
  }
  return layout;
}

function layoutOf(layers: readonly FusedLayer[]): Layout {
  let count = 0;
  const places = layers.map(({ op, opacity }) => {
    const first = count;
    count += op.pass.values.length;
    const base = op.pass.table ? count++ : null;
    const fade = opacity < 100 ? count++ : null;
    return { first, base, fade };
  });
  const tables = places.some((place) => place.base !== null);
  const steps = places
    .map(({ fade }, k) =>
      fade === null
        ? `  c = pixel_${k}(c);`
        : `  c = laid(c, pixel_${k}(c), numbers[${fade}u]);`,
    )
    .join('\n');
  const code = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<storage, read> numbers: array<f32>;
${tables ? '@group(0) @binding(3) var<storage, read> table: array<f32>;' : ''}
var<private> here: vec2u;
${WGSL_COLOR}
${WGSL_SAMPLE}
${tables ? WGSL_TABLE_READS : ''}
// A Normal layer at \`alpha\` over \`b\`, as the blend lays one (\`blend.ts\`'s \`over\`).
fn laid(b: vec4f, s: vec4f, alpha: f32) -> vec4f {
  let sa = s.a * alpha;
  let cs = (1.0 - b.a) * s.rgb + b.a * s.rgb;
  let a = sa + b.a * (1.0 - sa);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((sa * cs + b.a * b.rgb * (1.0 - sa)) / a, a);
}
${layers.map(({ op }, k) => fusedPassCode(op, k, places[k].first, places[k].base)).join('\n')}
@compute @workgroup_size(${WORKGROUP}, ${WORKGROUP})
fn main(@builtin(global_invocation_id) id: vec3u) {
  _ = &numbers;
  ${tables ? '_ = &table;' : ''}
  let size = textureDimensions(output);
  if (id.x >= size.x || id.y >= size.y) { return; }
  here = id.xy;
  var c = textureLoad(input, id.xy, 0);
${steps}
  textureStore(output, id.xy, c);
}
`;
  return { code, places, count };
}

/**
 * `input` through `layers` in turn, each at its opacity over what was
 * under it, as one pass: a new picture the same size.
 */
export function fusedPicture(
  device: GPUDevice,
  input: Picture,
  layers: readonly FusedLayer[],
): Picture {
  const { code, places, count } = fusedLayout(layers);
  const numbers = new ArrayBuffer(Math.max(16, count * 4));
  const floats = new Float32Array(numbers);
  const bits = new Uint32Array(numbers);
  let tableLength = 0;
  layers.forEach(({ op, opacity }, k) => {
    const { first, base, fade } = places[k];
    op.pass.values.forEach((name, i) => {
      floats[first + i] = op.values[name];
    });
    if (base !== null) {
      if (!op.table) throw new Error(`${op.pass.name} needs its table.`);
      bits[base] = tableLength;
      tableLength += op.table.length;
    }
    if (fade !== null) floats[fade] = opacity / 100;
  });
  let table: Float32Array | null = null;
  if (tableLength) {
    table = new Float32Array(tableLength);
    for (const [k, { op }] of layers.entries()) {
      const base = places[k].base;
      if (base !== null && op.table) table.set(op.table, bits[base]);
    }
  }
  const output = newPicture(device, input.width, input.height);
  const numbersBuffer = device.createBuffer({
    size: numbers.byteLength,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(numbersBuffer, 0, numbers);
  const tableBuffer = places.some((place) => place.base !== null)
    ? uploadTable(device, table ?? new Float32Array(4))
    : null;
  const label = `fused: ${layers.map(({ op }) => op.pass.name).join(', ')}`;
  const pipeline = computePipeline(device, 'fused point passes', code);
  const encoder = device.createCommandEncoder({ label });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: input.texture.createView() },
        { binding: 1, resource: output.texture.createView() },
        { binding: 2, resource: { buffer: numbersBuffer } },
        ...(tableBuffer
          ? [{ binding: 3, resource: { buffer: tableBuffer } }]
          : []),
      ],
    }),
  );
  compute.dispatchWorkgroups(
    Math.ceil(output.width / WORKGROUP),
    Math.ceil(output.height / WORKGROUP),
  );
  compute.end();
  device.queue.submit([encoder.finish()]);
  numbersBuffer.destroy();
  tableBuffer?.destroy();
  return output;
}
