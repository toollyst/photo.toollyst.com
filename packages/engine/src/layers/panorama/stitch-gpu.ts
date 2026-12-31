import { type TileBox, tileBoxes } from '../../core/pixels/picture-tiles';
import type { Plane, SpillPool } from '../../core/pixels/spill-plane';
import { BUFFER, MAP_READ } from '../../render/gpu/flags';
import { computePipeline } from '../../render/gpu/pass';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
} from '../../render/gpu/picture';
import type { TiledPicture } from '../../render/gpu/tiles';
import {
  CYLINDER_END,
  gridPlaces,
  lightOf,
  mixInto,
  type PanoramaPlan,
  pixelsRound,
  type StitchLayout,
  type StitchSeams,
  stitchLayout,
  stitchSeams,
  toPanorama,
} from '../../stack/panorama';

/*
 * Worker only. Every pixel of a panorama gathered on the GPU
 * (`stack/panorama.ts`'s `stitch` is its reference, which walks them on
 * the CPU: 18 s for two 24 MP shots). Where the shots meet, their seams
 * and exposures are still worked out on the CPU, on a small grid, from
 * the few pixels of each shot the grid reads (`gridOf`); then each output
 * pixel mixes the shots over it by those (`Stitcher`).
 *
 * Where a pixel lies in a shot is worked out in doubles for the corner of
 * the `BLOCK` px square of the panorama it is in, and the shader adds only
 * how far the rest of the square lies from there, so a float is as good
 * as a double to about 1/100,000 px however far across the panorama. The
 * squares are the panorama's own, not a part's, so a panorama made in
 * parts (a band at a time, tiles, past memory through a scratch) is the
 * one made at once, to the bit.
 */

/** A shot at the size the plan placed it at, read a box at a time. */
export type ShotRead = {
  width: number;
  height: number;
  /** `use` on the shot's pixels (0–1 floats) that hold `box`: a picture whose first pixel is the shot's (`x`, `y`). It is let go after. */
  read(
    box: TileBox,
    use: (picture: Picture, x: number, y: number) => void | Promise<void>,
  ): Promise<void>;
};

/** The side of the squares placed in doubles, in pixels. */
const BLOCK = 32;
/** Floats a square has for a shot (`Place` in WGSL). */
const PLACE = 20;
/** The most bytes of a part's sums on the GPU at once. */
const SUM_BYTES = 1 << 27;
/** Pixels round what a square's corners say of a shot, read with them. */
const MARGIN = 4;

/* ---------- the grid ---------- */

/**
 * Four pixels of a shot for each grid cell on it (`places`, their columns
 * and rows), read where this tile of the shot (from `x`, `y`) holds them.
 */
const GATHER = /* wgsl */ `
struct Values { x: u32, y: u32, cells: u32, across: u32 }
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var shot: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> places: array<vec4u>;
@group(0) @binding(3) var<storage, read_write> texels: array<vec4f>;
@compute @workgroup_size(64)
fn main(
  @builtin(workgroup_id) group: vec3u,
  @builtin(local_invocation_index) index: u32,
) {
  let cell = (group.y * values.across + group.x) * 64u + index;
  if (cell >= values.cells) { return; }
  let at = places[cell];
  let size = textureDimensions(shot);
  for (var i = 0u; i < 4u; i++) {
    let p = vec2u(select(at.x, at.z, (i & 1u) == 1u), select(at.y, at.w, i > 1u));
    if (p.x < values.x || p.y < values.y) { continue; }
    let q = p - vec2u(values.x, values.y);
    if (any(q >= size)) { continue; }
    texels[cell * 4u + i] = textureLoad(shot, q, 0);
  }
}
`;
/** Workgroups across a dispatch of cells: more than 65,535 in one row is refused. */
const ACROSS = 1024;

function bufferOf(device: GPUDevice, data: ArrayBufferView, usage: number) {
  const buffer = device.createBuffer({
    size: Math.max(16, Math.ceil(data.byteLength / 16) * 16),
    usage: usage | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(
    buffer,
    0,
    data.buffer,
    data.byteOffset,
    data.byteLength,
  );
  return buffer;
}

/** One compute pass, its resources bound in order. */
function dispatch(
  device: GPUDevice,
  label: string,
  code: string,
  resources: GPUBindingResource[],
  groups: [number, number],
) {
  const pipeline = computePipeline(device, label, code);
  const encoder = device.createCommandEncoder({ label });
  const pass = encoder.beginComputePass({ label });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: resources.map((resource, binding) => ({ binding, resource })),
    }),
  );
  pass.dispatchWorkgroups(...groups);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

/**
 * How far into each shot each grid cell lies and how light it is there
 * (in levels, as `stitch`): each shot read `side` px at a time, only the
 * pixels the cells fall on read back.
 */
async function gridOf(
  device: GPUDevice,
  layout: StitchLayout,
  shots: ShotRead[],
  side: number,
  read: () => void,
) {
  const cells = layout.gw * layout.gh;
  const reach = shots.map(() => new Float32Array(cells));
  const light = shots.map(() => new Float32Array(cells));
  const color = new Float64Array(3);
  for (const [k, shot] of shots.entries()) {
    const at: number[] = [];
    const places: number[] = [];
    const mixes: number[] = [];
    gridPlaces(layout, k, shot, (cell, deep, x, y) => {
      const [x0, y0, x1, y1, tx, ty] = pixelsRound(shot, x, y);
      reach[k][cell] = deep;
      at.push(cell);
      places.push(x0, y0, x1, y1);
      mixes.push(tx, ty);
    });
    if (at.length) {
      const spots = bufferOf(device, Uint32Array.from(places), BUFFER.STORAGE);
      const bytes = at.length * 64;
      const texels = device.createBuffer({
        size: bytes,
        usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
      });
      const back = device.createBuffer({
        size: bytes,
        usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
      });
      try {
        const groups = Math.ceil(at.length / 64);
        for (const box of tileBoxes(shot.width, shot.height, side)) {
          await shot.read(box, (picture, x, y) => {
            const values = bufferOf(
              device,
              Uint32Array.of(x, y, at.length, ACROSS),
              BUFFER.UNIFORM,
            );
            dispatch(
              device,
              'panorama grid',
              GATHER,
              [
                { buffer: values },
                picture.texture.createView(),
                { buffer: spots },
                { buffer: texels },
              ],
              [Math.min(ACROSS, groups), Math.ceil(groups / ACROSS)],
            );
            values.destroy();
          });
        }
        const encoder = device.createCommandEncoder({ label: 'panorama grid' });
        encoder.copyBufferToBuffer(texels, 0, back, 0, bytes);
        device.queue.submit([encoder.finish()]);
        await back.mapAsync(MAP_READ);
        const data = new Float32Array(back.getMappedRange());
        for (const [i, cell] of at.entries()) {
          const o = i * 16;
          const [tx, ty] = [mixes[i * 2], mixes[i * 2 + 1]];
          mixInto(data, o, o + 4, o + 8, o + 12, tx, ty, color);
          light[k][cell] = lightOf(color) * 255;
        }
      } finally {
        for (const buffer of [spots, texels, back]) buffer.destroy();
      }
    }
    read();
  }
  return { reach, light };
}

/* ---------- the panorama ---------- */

const WGSL_PART = /* wgsl */ `
struct Values {
  // The part: its corner on the whole panorama, and its size.
  part: vec2u,
  size: vec2u,
  // The first square of the table, and how many across.
  square: vec2u,
  across: u32,
  // This shot's weights among the masks.
  mask: u32,
  // The shot's size, and the corner of what was read of it.
  shot: vec2u,
  corner: vec2u,
  grid: vec2u,
  // Cells a pixel, the shot's gain, and the cylinder's focal length (0: none).
  cells: f32,
  gain: f32,
  focal: f32,
  end: f32,
}
`;

/**
 * One shot laid into a part's sums: for each pixel, where it lies in the
 * shot (from its square's corner), the seams' weight there (bilinear on
 * the grid), and the shot's color (bilinear) by it and the shot's gain.
 * The first shot over a pixel is kept beside, for where the seams give
 * none.
 */
const LAY = /* wgsl */ `
${WGSL_PART}
struct Place {
  // The corner's place in the shot, whole and the rest; where in the grid, the same.
  whole: vec2f,
  rest: vec2f,
  cell: vec2f,
  cellRest: vec2f,
  // How far a pixel across and a pixel down move, and what they divide by.
  across: vec2f,
  down: vec2f,
  under: vec2f,
  // On a cylinder: the corner's turn, its tangent and secant, and its height.
  turn: f32,
  tangent: f32,
  secant: f32,
  high: f32,
  on: f32,
  spare: f32,
}
@group(0) @binding(0) var<uniform> values: Values;
@group(0) @binding(1) var shot: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> places: array<Place>;
@group(0) @binding(3) var<storage, read> masks: array<f32>;
@group(0) @binding(4) var<storage, read_write> sums: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> firsts: array<vec4f>;

fn mask_at(p: vec2i) -> f32 {
  return masks[values.mask + u32(p.y) * values.grid.x + u32(p.x)];
}
fn color_at(p: vec2i) -> vec3f {
  let last = vec2i(textureDimensions(shot)) - 1;
  return textureLoad(shot, clamp(p - vec2i(values.corner), vec2i(0), last), 0).rgb;
}
// tan of a small angle, to a float.
fn small_tan(t: f32) -> f32 {
  let s = t * t;
  return t * (1.0 + s * (1.0 / 3.0 + s * (2.0 / 15.0 + s * (17.0 / 315.0 + s * (62.0 / 2835.0)))));
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) thread: vec3u) {
  // The squares given, a pixel a thread; the part may begin and end inside one.
  let here = values.square * ${BLOCK}u + thread.xy;
  if (any(here < values.part) || any(here >= values.part + values.size)) { return; }
  let square = thread.xy / ${BLOCK}u;
  let place = places[square.y * values.across + square.x];
  if (place.on == 0.0) { return; }
  let d = vec2f(thread.xy - square * ${BLOCK}u);
  var moved = (place.across * d.x + place.down * d.y) / (1.0 + dot(place.under, d));
  if (values.focal > 0.0) {
    let turned = moved.x / values.focal;
    if (abs(place.turn + turned) >= values.end) { return; }
    let t = small_tan(turned);
    let more = t * (1.0 + place.tangent * place.tangent) / (1.0 - place.tangent * t);
    let tangent = place.tangent + more;
    let secant = sqrt(1.0 + tangent * tangent);
    moved = vec2f(
      values.focal * more,
      moved.y * secant + place.high * more * (tangent + place.tangent) / (secant + place.secant),
    );
  }
  // Whole pixels and a fraction, kept apart: exact however wide the shot.
  let along = place.rest + moved;
  let low = floor(along);
  let whole = vec2i(place.whole + low);
  let part = along - low;
  let last = vec2i(values.shot) - 1;
  if (any(whole < vec2i(-1)) || any((whole == vec2i(-1)) & (part < vec2f(0.5)))) { return; }
  if (any(whole > last) || any((whole == last) & (part > vec2f(0.5)))) { return; }

  let cells = place.cellRest + d * values.cells;
  let cellLow = floor(cells);
  let cellWhole = vec2i(place.cell + cellLow);
  let end = vec2i(values.grid) - 1;
  let g0 = clamp(cellWhole, vec2i(0), end);
  let g1 = min(end, g0 + 1);
  let gt = select(select(cells - cellLow, vec2f(1.0), cellWhole > end), vec2f(0.0), cellWhole < vec2i(0));
  let above = mask_at(g0) + (mask_at(vec2i(g1.x, g0.y)) - mask_at(g0)) * gt.x;
  let below = mask_at(vec2i(g0.x, g1.y)) + (mask_at(g1) - mask_at(vec2i(g0.x, g1.y))) * gt.x;
  let weight = above + (below - above) * gt.y;

  let at = here - values.part;
  let i = at.y * values.size.x + at.x;
  let first = firsts[i].a == 0.0;
  if (!first && weight <= 1e-4) { return; }
  let p0 = clamp(whole, vec2i(0), last);
  let p1 = min(last, p0 + 1);
  let t = select(part, vec2f(0.0), whole < vec2i(0));
  let a = color_at(p0);
  let b = color_at(vec2i(p1.x, p0.y));
  let c = color_at(vec2i(p0.x, p1.y));
  let e = color_at(p1);
  let upper = a + (b - a) * t.x;
  let color = (upper + (c + (e - c) * t.x - upper) * t.y) * values.gain;
  if (first) { firsts[i] = vec4f(color, 1.0); }
  if (weight > 1e-4) { sums[i] += vec4f(color * weight, weight); }
}
`;

/** A part's sums as its picture: the mean, the first shot where the seams give none, clear where no shot is. */
const FINISH = /* wgsl */ `
@group(0) @binding(0) var<storage, read> sums: array<vec4f>;
@group(0) @binding(1) var<storage, read> firsts: array<vec4f>;
@group(0) @binding(2) var output: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(output);
  if (any(id.xy >= size)) { return; }
  let i = id.y * size.x + id.x;
  let sum = sums[i];
  if (sum.a > 0.0) {
    textureStore(output, id.xy, vec4f(sum.rgb / sum.a, 1.0));
  } else {
    textureStore(output, id.xy, firsts[i]);
  }
}
`;

/** Squares of the panorama, by their own columns and rows. */
type Squares = { x: number; y: number; across: number; down: number };

/** The squares a part of the panorama (in its pixels, before any crop) is on. */
function squaresOf(part: TileBox): Squares {
  const x = Math.floor(part.x / BLOCK);
  const y = Math.floor(part.y / BLOCK);
  return {
    x,
    y,
    across: Math.floor((part.x + part.width - 1) / BLOCK) - x + 1,
    down: Math.floor((part.y + part.height - 1) / BLOCK) - y + 1,
  };
}

/**
 * Where the squares lie in shot `k`: `Place`s, in doubles from the plan,
 * and the box of the shot they read; null when none of them reads any.
 */
function placesOf(
  layout: StitchLayout,
  k: number,
  shot: { width: number; height: number },
  squares: Squares,
): { table: Float32Array; box: TileBox } | null {
  const { focal, scale, g, minX, minY } = layout;
  const { inverse, size } = layout.placed[k];
  if (!inverse) return null;
  const table = new Float32Array(squares.across * squares.down * PLACE);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  // The corners of the squares, each worked out once for the four round it.
  const wide = squares.across + 1;
  const corners = new Float64Array(wide * (squares.down + 1) * 2);
  for (let j = 0; j <= squares.down; j++) {
    for (let i = 0; i <= squares.across; i++) {
      const at = layout.maps[k](
        ...toPanorama(layout, (squares.x + i) * BLOCK, (squares.y + j) * BLOCK),
      );
      corners.set(at ?? [Number.NaN, Number.NaN], (j * wide + i) * 2);
    }
  }
  for (let j = 0; j < squares.down; j++) {
    for (let i = 0; i < squares.across; i++) {
      const o = (j * squares.across + i) * PLACE;
      // Whether any of it is on the shot, by its corners and a little more
      // (a corner past the cylinder's end says nothing: it is looked at).
      let left = Number.POSITIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      let known = 0;
      for (const c of [0, 1, wide, wide + 1]) {
        const p = (j * wide + i + c) * 2;
        const [cx, cy] = [corners[p], corners[p + 1]];
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
        known++;
        left = Math.min(left, cx);
        right = Math.max(right, cx);
        top = Math.min(top, cy);
        bottom = Math.max(bottom, cy);
      }
      if (!known) continue;
      left = Math.floor(left) - MARGIN;
      top = Math.floor(top) - MARGIN;
      right = Math.ceil(right) + MARGIN;
      bottom = Math.ceil(bottom) + MARGIN;
      if (right < 0 || bottom < 0 || left >= shot.width || top >= shot.height) {
        continue;
      }
      const ox = (squares.x + i) * BLOCK;
      const oy = (squares.y + j) * BLOCK;
      const px = minX + ox / scale;
      const py = minY + oy / scale;
      const [a, b, c, d, e, f, gx, gy, w] = inverse;
      const under = gx * px + gy * py + w;
      const u = (a * px + b * py + c) / under;
      const v = (d * px + e * py + f) / under;
      const by = under * scale;
      let [x, y] = [u, v];
      let [turn, tangent, secant] = [0, 0, 1];
      if (focal !== null) {
        turn = u / focal;
        tangent = Math.tan(turn);
        secant = Math.sqrt(1 + tangent * tangent);
        x = size.width / 2 + focal * tangent;
        y = size.height / 2 + v * secant;
      }
      const cellX = ox * g - 0.5;
      const cellY = oy * g - 0.5;
      const place = [
        Math.floor(x),
        Math.floor(y),
        x - Math.floor(x),
        y - Math.floor(y),
        Math.floor(cellX),
        Math.floor(cellY),
        cellX - Math.floor(cellX),
        cellY - Math.floor(cellY),
        (a - u * gx) / by,
        (d - v * gx) / by,
        (b - u * gy) / by,
        (e - v * gy) / by,
        gx / by,
        gy / by,
        turn,
        tangent,
        secant,
        v,
        1,
        0,
      ];
      if (!place.every(Number.isFinite)) continue;
      table.set(place, o);
      x0 = Math.min(x0, left);
      y0 = Math.min(y0, top);
      x1 = Math.max(x1, right);
      y1 = Math.max(y1, bottom);
    }
  }
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(shot.width - 1, x1);
  y1 = Math.min(shot.height - 1, y1);
  if (x1 < x0 || y1 < y0) return null;
  return {
    table,
    box: { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 },
  };
}

/** A panorama worked out and ready to be gathered, any part of it at a time. */
export class Stitcher {
  private readonly masks: GPUBuffer;

  private constructor(
    private readonly device: GPUDevice,
    private readonly layout: StitchLayout,
    private readonly shots: ShotRead[],
    private readonly seams: StitchSeams,
    /** The most a picture is a side. */
    private readonly side: number,
  ) {
    const cells = layout.gw * layout.gh;
    const all = new Float32Array(cells * shots.length);
    seams.masks.forEach((mask, k) => {
      all.set(mask, k * cells);
    });
    this.masks = bufferOf(device, all, BUFFER.STORAGE);
  }

  /** The seams and exposures of `shots` (by photo) as `plan` places them; `read` hears each shot read. */
  static async of(
    device: GPUDevice,
    plan: PanoramaPlan,
    photos: ShotRead[],
    options: { blend: boolean; crop: boolean },
    side: number,
    read: () => void = () => {},
  ) {
    const layout = stitchLayout(plan);
    const shots = plan.placed.map(({ index }) => photos[index]);
    const { reach, light } = await gridOf(device, layout, shots, side, read);
    const seams = stitchSeams(layout, plan, reach, light, options);
    return new Stitcher(device, layout, shots, seams, side);
  }

  /** The panorama's size, cropped when asked. */
  get size() {
    const { width, height } = this.seams.box;
    return { width, height };
  }

  close() {
    this.masks.destroy();
  }

  /** The rows of a `width` px wide part whose sums the GPU holds at once. */
  private rowsOf(width: number) {
    const most = Math.min(
      SUM_BYTES,
      this.device.limits.maxStorageBufferBindingSize,
    );
    return Math.max(1, Math.floor(most / (width * 16)));
  }

  /** `part` of the panorama (in the kept box's pixels): a new picture. */
  private async partOf(part: TileBox): Promise<Picture> {
    const { device, seams } = this;
    const whole = {
      ...part,
      x: part.x + seams.box.x,
      y: part.y + seams.box.y,
    };
    const made = () =>
      device.createBuffer({
        size: part.width * part.height * 16,
        usage: BUFFER.STORAGE,
      });
    const [sums, firsts] = [made(), made()];
    try {
      for (const k of this.shots.keys()) {
        await this.lay(k, whole, squaresOf(whole), sums, firsts);
      }
      const picture = newPicture(device, part.width, part.height);
      dispatch(
        device,
        'panorama finish',
        FINISH,
        [{ buffer: sums }, { buffer: firsts }, picture.texture.createView()],
        [Math.ceil(part.width / 8), Math.ceil(part.height / 8)],
      );
      return picture;
    } finally {
      sums.destroy();
      firsts.destroy();
    }
  }

  /** Shot `k` laid into the sums of `part` where it is on `squares`; halved while what they read of it is past the GPU's side. */
  private async lay(
    k: number,
    part: TileBox,
    squares: Squares,
    sums: GPUBuffer,
    firsts: GPUBuffer,
  ): Promise<void> {
    const { device, layout, seams, side } = this;
    const shot = this.shots[k];
    const found = placesOf(layout, k, shot, squares);
    if (!found) return;
    const { table, box } = found;
    if (
      (box.width > side || box.height > side) &&
      squares.across * squares.down > 1
    ) {
      const wide = squares.across >= squares.down;
      const half = (wide ? squares.across : squares.down) >> 1;
      const [one, other] = wide
        ? [
            { ...squares, across: half },
            {
              ...squares,
              x: squares.x + half,
              across: squares.across - half,
            },
          ]
        : [
            { ...squares, down: half },
            { ...squares, y: squares.y + half, down: squares.down - half },
          ];
      await this.lay(k, part, one, sums, firsts);
      await this.lay(k, part, other, sums, firsts);
      return;
    }
    const places = bufferOf(device, table, BUFFER.STORAGE);
    try {
      await shot.read(box, (picture, x, y) => {
        const words = new ArrayBuffer(80);
        const whole = new Uint32Array(words);
        const floats = new Float32Array(words);
        whole.set([part.x, part.y, part.width, part.height]);
        whole.set([squares.x, squares.y, squares.across], 4);
        whole[7] = k * layout.gw * layout.gh;
        whole.set([shot.width, shot.height, x, y, layout.gw, layout.gh], 8);
        floats.set(
          [layout.g, seams.gains[k], layout.focal ?? 0, CYLINDER_END],
          14,
        );
        const values = bufferOf(device, new Uint8Array(words), BUFFER.UNIFORM);
        dispatch(
          device,
          'panorama lay',
          LAY,
          [
            { buffer: values },
            picture.texture.createView(),
            { buffer: places },
            { buffer: this.masks },
            { buffer: sums },
            { buffer: firsts },
          ],
          [(squares.across * BLOCK) / 8, (squares.down * BLOCK) / 8],
        );
        values.destroy();
      });
    } finally {
      places.destroy();
    }
  }

  /** The whole panorama as tiles of at most `side` px a side (as its shots are read, unless given). */
  async tiles(side = this.side): Promise<TiledPicture> {
    const { device } = this;
    const { width, height } = this.size;
    const tiles: TiledPicture['tiles'] = [];
    try {
      for (const box of tileBoxes(width, height, side)) {
        const rows = this.rowsOf(box.width);
        if (box.height <= rows) {
          tiles.push({ box, picture: await this.partOf(box) });
          continue;
        }
        const picture = newPicture(device, box.width, box.height);
        tiles.push({ box, picture });
        for (let y = 0; y < box.height; y += rows) {
          const part = await this.partOf({
            ...box,
            y: box.y + y,
            height: Math.min(rows, box.height - y),
          });
          const encoder = device.createCommandEncoder({ label: 'panorama' });
          encoder.copyTextureToTexture(
            { texture: part.texture },
            { texture: picture.texture, origin: [0, y] },
            [part.width, part.height],
          );
          device.queue.submit([encoder.finish()]);
          closePicture(device, part);
        }
      }
    } catch (error) {
      for (const { picture } of tiles) closePicture(device, picture);
      throw error;
    }
    return { width, height, tiles };
  }

  /** The whole panorama in a plane of `pool`'s, its floats times `scale`: the same pixels, a band at a time. */
  async plane(pool: SpillPool, scale: number): Promise<Plane> {
    const { device, side } = this;
    const { width, height } = this.size;
    const out = pool.plane(width, height, 4);
    // Its two sums and each shot's part of it, with it.
    const rows = pool.bandRows(width * 16 * (this.shots.length + 3));
    for (let y = 0; y < height; y += rows) {
      const band = Math.min(rows, height - y);
      for (const box of tileBoxes(width, band, side)) {
        const part = { ...box, y: y + box.y };
        const picture = await this.partOf(part);
        const bytes = box.width * box.height * 16;
        await pool.take(bytes);
        try {
          const floats = await floatsOf(device, picture);
          if (scale !== 1) {
            for (let i = 0; i < floats.length; i++) floats[i] *= scale;
          }
          await out.write(floats, part);
        } finally {
          pool.done(bytes);
          closePicture(device, picture);
        }
      }
    }
    return out;
  }
}
