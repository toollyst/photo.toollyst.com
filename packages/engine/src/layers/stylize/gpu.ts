import { rgbOfHex } from '../../core/color-space';
import {
  EXTRUDE_COLOR,
  EXTRUDE_KEPT,
  EXTRUDE_LIGHTS,
  type ExtrudeSettings,
  extrudeMap,
} from '../../filters/extrude';
import { hash } from '../../filters/hash';
import { TEXTURE } from '../../render/gpu/flags';
import { type GatherPass, runGatherPass } from '../../render/gpu/gather';
import { WGSL_HASH } from '../../render/gpu/hash';
import { kuwaharaPicture } from '../../render/gpu/kuwahara';
import { type PixelPass, runPixelPass } from '../../render/gpu/pass';
import {
  closePicture,
  newPicture,
  type Picture,
  pictureOfFloats,
  withRows,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { type RowPass, runRowPass } from '../../render/gpu/rows';
import type { stylize } from './spec';

/*
 * Worker only. Stylize on the GPU (`filters/stylize.ts`, `filters/extrude.ts`):
 * the same formulas on the picture's values, nothing rounded. Brightness is
 * Photoshop's gray in levels of 255 where a filter compares it with a
 * number of levels. Where the 8-bit filter rounds a random place, the GPU
 * rounds the hash's own bits (or the CPU works the places out), so both
 * pick the same pixels. Extrude's blocks are worked out on the CPU and
 * painted by a pass (`extruded`); the rest are passes.
 */

/** Emboss: gray, its relief the difference between two pixels across the light. */
const EMBOSS: GatherPass = {
  name: 'stylize emboss',
  inputs: 1,
  values: ['tx', 'ty', 'ax', 'ay', 'k'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let toward = load0(p + vec2i(i32(values.tx), i32(values.ty)));
  let away = load0(p + vec2i(i32(values.ax), i32(values.ay)));
  let v = 128.0 / 255.0 + (gray601_of(toward.rgb) - gray601_of(away.rgb)) * values.k;
  return vec4f(v, v, v, load0(p).a);
}
`,
};

/** Find Edges: each channel's Sobel slope, dark on white. */
const EDGES: GatherPass = {
  name: 'stylize edges',
  inputs: 1,
  values: [],
  code: /* wgsl */ `
fn at(p: vec2i, x: i32, y: i32) -> vec3f { return load0(p + vec2i(x, y)).rgb; }
fn pixel(p: vec2i) -> vec4f {
  let gx = at(p, 1, -1) + 2.0 * at(p, 1, 0) + at(p, 1, 1)
    - at(p, -1, -1) - 2.0 * at(p, -1, 0) - at(p, -1, 1);
  let gy = at(p, -1, 1) + 2.0 * at(p, 0, 1) + at(p, 1, 1)
    - at(p, -1, -1) - 2.0 * at(p, 0, -1) - at(p, 1, -1);
  return vec4f(1.0 - sqrt(gx * gx + gy * gy) / 2.0, load0(p).a);
}
`,
};

/** Solarize: the bright half turned negative. */
const SOLARIZE: PixelPass = {
  name: 'stylize solarize',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(select(color.rgb, 1.0 - color.rgb, color.rgb > vec3f(0.5)), color.a);
}
`,
};

/**
 * Diffuse: each pixel takes a neighbour's color, up to `r` away. A whole
 * reach of 1 or 2 rounds the hash's bits as the CPU rounds its double
 * (`shift`); a preview's part reach rounds the float.
 */
const DIFFUSE: GatherPass = {
  name: 'stylize diffuse',
  inputs: 1,
  values: ['r', 'shift', 'mode'],
  code: /* wgsl */ `
${WGSL_HASH}
fn offset_of(h: u32) -> i32 {
  if (values.shift > 0.0) {
    return i32(((h >> u32(values.shift)) + 1u) >> 1u) - i32(values.r);
  }
  return i32(floor((f32(h) / 4294967296.0 * 2.0 - 1.0) * values.r + 0.5));
}
fn pixel(p: vec2i) -> vec4f {
  let here = load0(p);
  let x = u32(p.x);
  let y = u32(p.y);
  let source = load0(p + vec2i(offset_of(hash_bits(x, y, 11u)), offset_of(hash_bits(x, y, 12u))));
  let darker = gray601_of(source.rgb) < gray601_of(here.rgb);
  if ((values.mode == 1.0 && !darker) || (values.mode == 2.0 && darker)) { return here; }
  return vec4f(source.rgb, here.a);
}
`,
};

const DIFFUSE_MODES: Record<string, number> = {
  normal: 0,
  darken: 1,
  lighten: 2,
};

/**
 * Wind: along each row from the side it blows from, a streak starts at
 * each edge where it gets 16 levels lighter and trails the light color
 * over darker pixels, fading.
 */
const WIND: RowPass = {
  name: 'stylize wind',
  values: ['left', 'base', 'stagger'],
  code: /* wgsl */ `
${WGSL_HASH}
fn level_of(c: vec4f) -> f32 { return gray601_of(c.rgb) * 255.0; }
fn row(y: i32) {
  let width = i32(textureDimensions(input0).x);
  let back = select(1, -1, values.left == 1.0);
  var carry = vec4f(0.0);
  var carried = false;
  var left = 0.0;
  var span = 1.0;
  for (var k = 0; k < width; k++) {
    let x = select(width - 1 - k, k, values.left == 1.0);
    let p = vec2i(x, y);
    let c = load0(p);
    let l = level_of(c);
    if (carried && left > 0.0 && level_of(carry) > l) {
      put(p, vec4f(c.rgb + (carry.rgb - c.rgb) * (left / span), c.a));
      left -= 1.0;
      continue;
    }
    put(p, c);
    if (l - level_of(load0(vec2i(x + back, y))) > 16.0) {
      carry = c;
      carried = true;
      span = values.base;
      if (values.stagger == 1.0) {
        span = max(2.0, floor(values.base * (0.25 + 1.5 * hash(u32(x), u32(y), 13u)) + 0.5));
      }
      left = span;
    } else {
      left = max(0.0, left - 1.0);
    }
  }
}
`,
};

/**
 * Tiles: each tile moved its own way (`table`: the columns' and rows'
 * edges, then each tile's move, worked out on the CPU as the 8-bit filter
 * works them); a pixel shows the last tile drawn over it, else the gaps'
 * fill.
 */
const TILES: GatherPass = {
  name: 'stylize tiles',
  inputs: 1,
  values: ['columns', 'rows', 'size', 'fill', 'r', 'g', 'b'],
  table: true,
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let size = vec2i(textureDimensions(input0));
  let columns = i32(values.columns);
  let rows = i32(values.rows);
  let moves = u32(columns + rows + 2);
  var best = -1;
  var shown = vec4f(0.0);
  let ci = i32(floor(f32(p.x) / values.size));
  let cj = i32(floor(f32(p.y) / values.size));
  for (var j = max(0, cj - 3); j <= min(rows - 1, cj + 3); j++) {
    for (var i = max(0, ci - 3); i <= min(columns - 1, ci + 3); i++) {
      let order = j * columns + i;
      if (order < best) { continue; }
      let m = moves + u32(order) * 2u;
      let source = p - vec2i(i32(table[m]), i32(table[m + 1u]));
      let x0 = i32(table[i]);
      let x1 = min(size.x, i32(table[i + 1]));
      let y0 = i32(table[u32(columns + 1 + j)]);
      let y1 = min(size.y, i32(table[u32(columns + 2 + j)]));
      if (source.x >= x0 && source.x < x1 && source.y >= y0 && source.y < y1) {
        best = order;
        shown = load0(source);
      }
    }
  }
  if (best >= 0) { return shown; }
  let c = load0(p);
  if (values.fill == 0.0) { return vec4f(values.r, values.g, values.b, c.a); }
  if (values.fill == 1.0) { return vec4f(1.0 - c.rgb, c.a); }
  return c;
}
`,
};

const TILE_FILLS: Record<string, number> = {
  background: 0,
  inverse: 1,
  unaltered: 2,
};

/** The tiles' edges and moves, as `TILES` reads them (`filters/stylize.ts`'s `tiles`). */
function tileTable(
  width: number,
  height: number,
  count: number,
  offset: number,
) {
  const size = Math.max(1, Math.min(width, height) / Math.max(1, count));
  const shift = (size * Math.min(100, Math.max(0, offset))) / 100;
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const table = new Float32Array(columns + rows + 2 + columns * rows * 2);
  for (let i = 0; i <= columns; i++) table[i] = Math.round(i * size);
  for (let j = 0; j <= rows; j++) table[columns + 1 + j] = Math.round(j * size);
  let at = columns + rows + 2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      table[at++] = Math.round((hash(i, j, 21) * 2 - 1) * shift);
      table[at++] = Math.round((hash(i, j, 22) * 2 - 1) * shift);
    }
  }
  return { table, columns, rows, size };
}

/** Trace Contour: lines on each channel where it crosses the level, on white. */
const CONTOUR: GatherPass = {
  name: 'stylize contour',
  inputs: 1,
  values: ['level', 'upper'],
  code: /* wgsl */ `
fn on(c: vec4f) -> vec3<bool> {
  // In levels of 255, as the level is; the slack keeps a pixel exactly on
  // a whole level from passing it by float rounding.
  return c.rgb * 255.0 > vec3f(values.level + 0.0002);
}
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p);
  let mine = on(c);
  var crosses = vec3<bool>(false);
  for (var k = 0; k < 4; k++) {
    let d = select(vec2i(select(1, -1, k == 2), 0), vec2i(0, select(1, -1, k == 3)), k % 2 == 1);
    crosses = crosses | (on(load0(p + d)) != mine);
  }
  let kept = select(!mine, mine, values.upper == 1.0);
  return vec4f(select(vec3f(1.0), vec3f(0.0), kept & crosses), c.a);
}
`,
};

/**
 * Extrude: where every pixel ends up worked out on the CPU as the 8-bit
 * filter works it (`extrudeMap`: the same doubles decide, the tiles' sums
 * taken from the picture's levels as it holds them, read off the GPU
 * once), then painted on the GPU from the picture's floats by that map.
 * What a pixel shows is its own color, a face's pixel of the picture, or
 * a tile's mean times a face's light; its alpha is its own.
 */
async function extruded(
  device: GPUDevice,
  input: Picture,
  settings: ExtrudeSettings,
): Promise<Picture> {
  const { width, height } = input;
  const { map, colors, columns, rows } = await withRows(
    device,
    input,
    (lines) =>
      extrudeMap(width, height, settings, (x, y, w, h) => {
        let r = 0;
        let g = 0;
        let b = 0;
        for (let j = y; j < y + h; j++) {
          const line = lines[j];
          for (let q = x * 4; q < (x + w) * 4; q += 4) {
            r += Math.fround(line[q] * 255);
            g += Math.fround(line[q + 1] * 255);
            b += Math.fround(line[q + 2] * 255);
          }
        }
        const n = w * h;
        return [r / n, g / n, b / n];
      }),
  );
  const shows = device.createTexture({
    size: [width, height],
    format: 'r32uint',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
  });
  device.queue.writeTexture(
    { texture: shows },
    map,
    { bytesPerRow: width * 4, rowsPerImage: height },
    [width, height],
  );
  // Each tile's mean in floats, a pixel a tile.
  const means = new Float32Array(columns * rows * 4);
  colors.forEach((color, index) => {
    if (!color) return;
    for (let c = 0; c < 3; c++) means[index * 4 + c] = color[c] / 255;
  });
  const tiles = pictureOfFloats(device, columns, rows, means);
  const output = newPicture(device, width, height);
  let pipeline = extrudePipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'stylize extrude',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          label: 'stylize extrude',
          code: EXTRUDE,
        }),
        entryPoint: 'main',
      },
    });
    extrudePipelines.set(device, pipeline);
  }
  const encoder = device.createCommandEncoder({ label: 'stylize extrude' });
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: input.texture.createView() },
        { binding: 1, resource: shows.createView() },
        { binding: 2, resource: tiles.texture.createView() },
        { binding: 3, resource: output.texture.createView() },
      ],
    }),
  );
  pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
  pass.end();
  device.queue.submit([encoder.finish()]);
  shows.destroy();
  closePicture(device, tiles);
  return output;
}

/** Extrude's paint (`extrudeMap`'s codes): kept, a face's pixel + 1, or a tile's color by a light. */
const EXTRUDE = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var shows: texture_2d<u32>;
@group(0) @binding(2) var tiles: texture_2d<f32>;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(output);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let own = textureLoad(input, id.xy, 0);
  let code = textureLoad(shows, id.xy, 0).r;
  var rgb = own.rgb;
  if (code >= ${EXTRUDE_COLOR}u) {
    var lights = array<f32, ${EXTRUDE_LIGHTS.length}>(${EXTRUDE_LIGHTS.join(', ')});
    let tile = code & 0x0fffffffu;
    let columns = textureDimensions(tiles).x;
    let color = textureLoad(tiles, vec2u(tile % columns, tile / columns), 0).rgb;
    rgb = color * lights[(code >> 28u) & 7u];
  } else if (code != ${EXTRUDE_KEPT}u) {
    let at = code - 1u;
    rgb = textureLoad(input, vec2u(at % size.x, at / size.x), 0).rgb;
  }
  textureStore(output, id.xy, vec4f(rgb, own.a));
}
`;

const extrudePipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

export const gpuStylize: GpuRenderer<typeof stylize.props> = (
  input,
  props,
  { device, scale },
) => {
  const { width, height } = input;
  switch (props.method) {
    case 'edges':
      return runGatherPass(device, EDGES, [input], width, height);
    case 'solarize':
      return runPixelPass(device, SOLARIZE, input, {});
    case 'oil':
      return kuwaharaPicture(device, input, props.brush * scale);
    case 'diffuse': {
      const r = Math.max(1, scale * 2);
      // Whole reaches of 1 and 2: the hash's bits shifted to round.
      const shift = r === 1 ? 30 : r === 2 ? 29 : 0;
      return runGatherPass(device, DIFFUSE, [input], width, height, {
        r,
        shift,
        mode: DIFFUSE_MODES[props.diffuse] ?? 0,
      });
    }
    case 'wind':
      return runRowPass(device, WIND, input, {
        left: props.from === 'left' ? 1 : 0,
        base:
          Math.max(2, Math.min(width, height) * 0.02) *
          (props.wind === 'blast' ? 3 : 1),
        stagger: props.wind === 'stagger' ? 1 : 0,
      });
    case 'tiles': {
      const { table, columns, rows, size } = tileTable(
        width,
        height,
        props.tiles,
        props.offset,
      );
      const [r, g, b] = rgbOfHex(props.background);
      return runGatherPass(
        device,
        TILES,
        [input],
        width,
        height,
        {
          columns,
          rows,
          size,
          fill: TILE_FILLS[props.gaps] ?? 0,
          r: r / 255,
          g: g / 255,
          b: b / 255,
        },
        table,
      );
    }
    case 'extrude':
      return extruded(device, input, {
        type: props.extrude as ExtrudeSettings['type'],
        size: props.blockSize * scale,
        depth: props.depth * scale,
        depthBy: props.depthBy as ExtrudeSettings['depthBy'],
        solid: props.solid,
        maskIncomplete: props.maskIncomplete,
      });
    case 'contour':
      return runGatherPass(device, CONTOUR, [input], width, height, {
        level: props.level,
        upper: props.edge === 'upper' ? 1 : 0,
      });
    default: {
      // Emboss. A pixel's whole place plus the light's offset rounds as the
      // offset alone does: the offsets are whole numbers.
      const rad = (props.angle * Math.PI) / 180;
      const reach = Math.max(1, props.height * scale);
      const dx = Math.cos(rad) * reach;
      const dy = -Math.sin(rad) * reach;
      return runGatherPass(device, EMBOSS, [input], width, height, {
        tx: Math.round(dx),
        ty: Math.round(dy),
        ax: Math.round(-dx),
        ay: Math.round(-dy),
        k: props.amount / 100,
      });
    }
  }
};
