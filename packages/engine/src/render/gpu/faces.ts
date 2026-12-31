import { CELL_NUMBERS } from '../../core/cell-pages';
import { rowBands } from '../../core/pixels/picture-tiles';
import type { Affine } from '../../core/place/affine';
import {
  drawFacePages,
  type Face,
  type FacePage,
  pageBytes,
} from '../face-pages';
import { holdWorking } from '../memory-budget';
import { isSoftwareDevice } from './device';
import { BUFFER, TEXTURE } from './flags';
import { type GatherPass, runGatherPass } from './gather';
import {
  closePicture,
  copyInto,
  type Picture,
  type PictureBox,
  pictureBytes,
  READ_BAND_BYTES,
} from './picture';

/*
 * Worker only. A 3D object's faces laid on what is drawn so far on the GPU:
 * their pages (`render/face-pages.ts`) taken up one at a time and each laid
 * in one render pass, a box for each cell, blended in the order they are
 * drawn, in floats. Blending holds a color premultiplied and a picture
 * holds it straight, so the part the faces lie on is made premultiplied
 * first and straight again after, a band of rows at a time, in the picture
 * itself: besides it, a page's canvas and texture and one band are held.
 */

const PREMULTIPLIED: GatherPass = {
  name: 'faces: premultiplied',
  inputs: 1,
  values: ['x', 'y'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p + vec2i(i32(values.x), i32(values.y)));
  return vec4f(c.rgb * c.a, c.a);
}
`,
};

const STRAIGHT: GatherPass = {
  name: 'faces: straight',
  inputs: 1,
  values: ['x', 'y'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let c = load0(p + vec2i(i32(values.x), i32(values.y)));
  if (c.a <= 0.0) { return vec4f(0.0); }
  return vec4f(c.rgb / c.a, c.a);
}
`,
};

/** A cell as the pass takes it: its box in the picture and its corner on the page (16 bits each), its color (8 bits a channel). */
const CELL_BYTES = 16;

const LAY = /* wgsl */ `
@group(0) @binding(0) var page: texture_2d<f32>;
@group(0) @binding(1) var<uniform> size: vec2f;
struct Corner {
  @builtin(position) at: vec4f,
  @location(0) @interpolate(flat) to_page: vec2i,
  @location(1) @interpolate(flat) color: vec3f,
}
@vertex
fn corner(
  @builtin(vertex_index) i: u32,
  @location(0) box: vec4u,
  @location(1) cell: vec2u,
  @location(2) color: vec4f,
) -> Corner {
  let p = vec2f(box.xy + vec2u(i & 1u, i >> 1u) * box.zw);
  var out: Corner;
  out.at = vec4f(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
  out.to_page = vec2i(cell) - vec2i(box.xy);
  out.color = color.rgb;
  return out;
}
@fragment
fn lay(in: Corner) -> @location(0) vec4f {
  let a = textureLoad(page, vec2i(in.at.xy) + in.to_page, 0).a;
  if (a <= 0.0) { discard; }
  return vec4f(in.color * a, a);
}
`;

const pipelines = new WeakMap<GPUDevice, GPURenderPipeline>();

function pipelineOf(device: GPUDevice): GPURenderPipeline {
  const known = pipelines.get(device);
  if (known) return known;
  const module = device.createShaderModule({ label: 'faces', code: LAY });
  const over: GPUBlendComponent = {
    srcFactor: 'one',
    dstFactor: 'one-minus-src-alpha',
    operation: 'add',
  };
  const pipeline = device.createRenderPipeline({
    label: 'faces',
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'corner',
      buffers: [
        {
          arrayStride: CELL_BYTES,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'uint16x4' },
            { shaderLocation: 1, offset: 8, format: 'uint16x2' },
            { shaderLocation: 2, offset: 12, format: 'unorm8x4' },
          ],
        },
      ],
    },
    fragment: {
      module,
      entryPoint: 'lay',
      targets: [{ format: 'rgba32float', blend: { color: over, alpha: over } }],
    },
    primitive: { topology: 'triangle-strip' },
  });
  pipelines.set(device, pipeline);
  return pipeline;
}

/** Whether the device blends floats (every Mac's does): without it faces are laid one by one. */
export const laysFaces = (device: GPUDevice) =>
  device.features.has('float32-blendable');

/** The part of `picture` in `box` made anew by `pass`, a band of rows at a time, in place. */
function remade(
  device: GPUDevice,
  pass: GatherPass,
  picture: Picture,
  box: PictureBox,
) {
  const rowBytes = pictureBytes({ ...picture, width: box.width, height: 1 });
  for (const { y, rows } of rowBands(box.height, rowBytes, READ_BAND_BYTES)) {
    const at = { x: box.x, y: box.y + y };
    const held = rows * rowBytes;
    holdWorking(held);
    try {
      const band = runGatherPass(device, pass, [picture], box.width, rows, at);
      copyInto(device, band, picture, at.x, at.y);
      closePicture(device, band);
    } finally {
      holdWorking(-held);
    }
  }
}

/** A page's cells as the pass takes them. */
function instancesOf(faces: readonly Face[], { cells, from, to }: FacePage) {
  const data = new ArrayBuffer((to - from) * CELL_BYTES);
  const places = new Uint16Array(data);
  const colors = new Uint8Array(data);
  for (let cell = from; cell < to; cell++) {
    const at = cell * CELL_NUMBERS;
    const into = (cell - from) * CELL_BYTES;
    for (let k = 0; k < 6; k++) places[into / 2 + k] = cells[at + k];
    const rgb = Number.parseInt(faces[cells[at + 6]].color.slice(1), 16);
    colors[into + 12] = rgb >> 16;
    colors[into + 13] = rgb >> 8;
    colors[into + 14] = rgb;
    colors[into + 15] = 255;
  }
  return data;
}

/** The box round every cell. */
function boxOf(cells: Int32Array): PictureBox {
  let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0];
  for (let at = 0; at < cells.length; at += CELL_NUMBERS) {
    x0 = Math.min(x0, cells[at]);
    y0 = Math.min(y0, cells[at + 1]);
    x1 = Math.max(x1, cells[at] + cells[at + 2]);
    y1 = Math.max(y1, cells[at + 1] + cells[at + 3]);
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * `faces`, each over the ones before it, drawn through `transform` over
 * `picture`, which its maker is still building; `clear` when nothing is on
 * it yet.
 */
export function layFaces(
  device: GPUDevice,
  picture: Picture,
  clear: boolean,
  faces: readonly Face[],
  transform: Affine,
) {
  let page: GPUTexture | null = null;
  let uniform: GPUBuffer | null = null;
  let held = 0;
  /** Where the faces lie, once the first page says. */
  let box: PictureBox | null = null;
  try {
    drawFacePages(faces, transform, picture, (drawn) => {
      if (!page || !uniform || !box) {
        const { width, height } = drawn.canvas;
        held = pageBytes(width, height);
        holdWorking(held);
        page = device.createTexture({
          label: 'faces',
          size: [width, height],
          format: 'rgba8unorm',
          usage:
            TEXTURE.TEXTURE_BINDING |
            TEXTURE.COPY_DST |
            TEXTURE.RENDER_ATTACHMENT,
        });
        uniform = device.createBuffer({
          size: 16,
          usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
        });
        device.queue.writeBuffer(
          uniform,
          0,
          new Float32Array([picture.width, picture.height]),
        );
        box = boxOf(drawn.cells);
        if (!clear) remade(device, PREMULTIPLIED, picture, box);
      }
      takeUp(device, drawn, page);
      layPage(device, picture, page, uniform, faces, drawn);
    });
    if (box) remade(device, STRAIGHT, picture, box);
  } finally {
    (page as GPUTexture | null)?.destroy();
    (uniform as GPUBuffer | null)?.destroy();
    holdWorking(-held);
  }
}

/**
 * A page's canvas put in its texture. On the software adapter the canvas
 * is the CPU's too: read and written it takes a tenth of a copy (4,096 px
 * square in 98 ms, not 934).
 */
function takeUp(
  device: GPUDevice,
  { canvas, width, height }: FacePage,
  page: GPUTexture,
) {
  const context = isSoftwareDevice(device) ? canvas.getContext('2d') : null;
  if (context) {
    const { data } = context.getImageData(0, 0, width, height);
    device.queue.writeTexture(
      { texture: page },
      data,
      { bytesPerRow: width * 4 },
      [width, height],
    );
    return;
  }
  device.queue.copyExternalImageToTexture(
    { source: canvas },
    { texture: page, premultipliedAlpha: true },
    [width, height],
  );
}

/** A page's cells laid on the picture (premultiplied), in order, in one pass. */
function layPage(
  device: GPUDevice,
  picture: Picture,
  page: GPUTexture,
  uniform: GPUBuffer,
  faces: readonly Face[],
  drawn: FacePage,
) {
  const pipeline = pipelineOf(device);
  const data = instancesOf(faces, drawn);
  const instances = device.createBuffer({
    size: data.byteLength,
    usage: BUFFER.VERTEX | BUFFER.COPY_DST,
  });
  try {
    device.queue.writeBuffer(instances, 0, data);
    const encoder = device.createCommandEncoder({ label: 'faces' });
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: picture.texture.createView(),
          loadOp: 'load',
          storeOp: 'store',
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: page.createView() },
          { binding: 1, resource: { buffer: uniform } },
        ],
      }),
    );
    pass.setVertexBuffer(0, instances);
    pass.draw(4, drawn.to - drawn.from);
    pass.end();
    device.queue.submit([encoder.finish()]);
  } finally {
    instances.destroy();
  }
}
