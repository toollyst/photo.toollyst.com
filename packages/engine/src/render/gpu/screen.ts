import { WGSL_SDR_LIGHT } from '../../core/sdr-curve';
import { fitSide } from '../screen/copy-sizes';
import { scaledPicture } from './copies';
import { isSoftwareDevice } from './device';
import { BUFFER, MAP_READ, TEXTURE } from './flags';
import { WGSL_COLOR } from './pass';
import { closePicture, type Picture } from './picture';
import { WGSL_DITHER } from './readout';

/*
 * Worker only. A picture as a frame for the screen: drawn on the GPU into
 * a WebGPU canvas (an OffscreenCanvas in the worker) and handed over with
 * `transferToImageBitmap`, never read back to the CPU. The stage gets an
 * ImageBitmap as it does from the 8-bit engine (`frames.ts`'s `copyOf`),
 * so its double buffer (`StageLayer`) and everything after it stay as
 * they are.
 *
 * For an SDR display values past white are clipped there, and only there
 * (an HDR photo's pressed in under white: its SDR picture); the frame is
 * 8 bits, dithered at each pixel as an 8-bit file is
 * (`readout.ts`), so a smooth sky shows on screen as it saves, without
 * bands. Premultiplied, as a canvas holds it: color and alpha each
 * dithered with the pixel's one threshold, so color never exceeds alpha.
 *
 * `past` (docs/high-bit-pipeline.md, P9) shows values past white on a
 * display that can (`toneMapping: 'extended'`, half floats, no dither).
 */

/** What becomes of light past white: cut at it, pressed in under it (`sdrLight`), or shown past it. */
export type ScreenTone = 'cut' | 'pressed' | 'past';

const TONES: Record<ScreenTone, number> = { cut: 0, past: 1, pressed: 2 };

const SCREEN_WGSL = /* wgsl */ `
struct Values {
  tone: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<uniform> values: Values;
${WGSL_DITHER}
${WGSL_COLOR}
${WGSL_SDR_LIGHT}
// As sdrPicture gives it.
fn pressed(c: vec3f) -> vec3f {
  let l = vec3f(linear_of(c.r), linear_of(c.g), linear_of(c.b));
  let most = max(l.r, max(l.g, l.b));
  let shown = sdr_light(most);
  if (shown == most) { return c; }
  let s = l * (shown / most);
  return vec3f(encoded_of(s.r), encoded_of(s.g), encoded_of(s.b));
}

@vertex
fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  // One triangle that covers the frame.
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn shade(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = vec2u(floor(position.xy));
  var c = textureLoad(input, p, 0);
  if (values.tone == 1u) {
    let a = clamp(c.a, 0.0, 1.0);
    return vec4f(max(c.rgb, vec3f(0.0)) * a, a);
  }
  if (values.tone == 2u) { c = vec4f(pressed(c.rgb), c.a); }
  let a = clamp(c.a, 0.0, 1.0);
  let shown = vec4f(clamp(c.rgb, vec3f(0.0), vec3f(1.0)) * a, a);
  return vec4f(dither_levels(shown, p)) / 255.0;
}
`;

type Screen = {
  canvas: OffscreenCanvas;
  context: GPUCanvasContext;
  hdr: boolean | null;
};

const screens = new WeakMap<GPUDevice, Screen>();
const pipelines = new WeakMap<
  GPUDevice,
  Map<GPUTextureFormat, GPURenderPipeline>
>();

const formatOf = (hdr: boolean): GPUTextureFormat =>
  hdr ? 'rgba16float' : 'rgba8unorm';

function screenOf(device: GPUDevice): Screen {
  const kept = screens.get(device);
  if (kept) return kept;
  const canvas = new OffscreenCanvas(1, 1);
  const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
  if (!context) throw new Error('WebGPU can’t draw frames here.');
  const screen: Screen = { canvas, context, hdr: null };
  screens.set(device, screen);
  return screen;
}

function pipelineOf(device: GPUDevice, hdr: boolean) {
  const format = formatOf(hdr);
  let made = pipelines.get(device);
  if (!made) {
    made = new Map();
    pipelines.set(device, made);
  }
  let pipeline = made.get(format);
  if (!pipeline) {
    const module = device.createShaderModule({
      label: 'screen frame',
      code: SCREEN_WGSL,
    });
    pipeline = device.createRenderPipeline({
      label: 'screen frame',
      layout: 'auto',
      vertex: { module, entryPoint: 'corner' },
      fragment: { module, entryPoint: 'shade', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
    });
    made.set(format, pipeline);
  }
  return pipeline;
}

/** The frame pass: `shown` drawn into `target`, clipped and dithered for SDR; its uniform, to destroy once submitted. */
function drawFrame(
  device: GPUDevice,
  encoder: GPUCommandEncoder,
  target: GPUTextureView,
  shown: Picture,
  tone: ScreenTone,
): GPUBuffer {
  const pipeline = pipelineOf(device, tone === 'past');
  const uniform = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, new Uint32Array([TONES[tone], 0, 0, 0]));
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: target,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: 'clear',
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
        { binding: 0, resource: shown.texture.createView() },
        { binding: 1, resource: { buffer: uniform } },
      ],
    }),
  );
  pass.draw(3);
  pass.end();
  return uniform;
}

/**
 * The picture as a frame for the screen, shrunk to `maxSide` on its long
 * side when larger (0: as it is). The caller owns (and closes) the
 * bitmap; `picture` is left to it. Handed over from the screen's canvas
 * (`screenFrameOf`), but on the software adapter, whose WebGPU canvas
 * loses the device (`readFrame`).
 */
export function screenFrame(
  device: GPUDevice,
  picture: Picture,
  maxSide = 0,
  tone: ScreenTone = 'cut',
): Promise<ImageBitmap> {
  return isSoftwareDevice(device)
    ? readFrame(device, picture, maxSide, tone)
    : Promise.resolve(screenFrameOf(device, picture, maxSide, tone));
}

/**
 * The frame drawn into the screen's canvas and handed over, never read
 * back: for a device whose canvas presents (`screenFrame` chooses).
 */
export function screenFrameOf(
  device: GPUDevice,
  picture: Picture,
  maxSide = 0,
  tone: ScreenTone = 'cut',
): ImageBitmap {
  const hdr = tone === 'past';
  const size = fitSide(picture, maxSide);
  const shrunk = size.width !== picture.width || size.height !== picture.height;
  const shown = shrunk ? scaledPicture(device, picture, size) : picture;
  const screen = screenOf(device);
  const { canvas, context } = screen;
  if (canvas.width !== size.width) canvas.width = size.width;
  if (canvas.height !== size.height) canvas.height = size.height;
  if (screen.hdr !== hdr) {
    context.configure({
      device,
      format: formatOf(hdr),
      alphaMode: 'premultiplied',
      colorSpace: 'srgb',
      toneMapping: { mode: hdr ? 'extended' : 'standard' },
    });
    screen.hdr = hdr;
  }
  const encoder = device.createCommandEncoder({ label: 'screen frame' });
  const uniform = drawFrame(
    device,
    encoder,
    context.getCurrentTexture().createView(),
    shown,
    tone,
  );
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
  if (shrunk) closePicture(device, shown);
  return canvas.transferToImageBitmap();
}

/**
 * The frame pass drawn into a texture of its own and read back, for the
 * software adapter (SwiftShader): it computes on the CPU, so reading back
 * costs what the canvas would, and its WebGPU canvas loses the device
 * (Chromium: "A valid external Instance reference no longer exists").
 * The canvas's frame exactly: its premultiplied, dithered levels, given
 * to the bitmap straight, which premultiplies them back to those levels
 * (a level each way rounds within half a level of the same).
 */
async function readFrame(
  device: GPUDevice,
  picture: Picture,
  maxSide: number,
  tone: ScreenTone,
): Promise<ImageBitmap> {
  const size = fitSide(picture, maxSide);
  const shrunk = size.width !== picture.width || size.height !== picture.height;
  const shown = shrunk ? scaledPicture(device, picture, size) : picture;
  const { width, height } = size;
  const target = device.createTexture({
    label: 'screen frame',
    size: { width, height },
    format: formatOf(false),
    usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.COPY_SRC,
  });
  // A copy's rows are whole multiples of 256 bytes.
  const stride = Math.ceil((width * 4) / 256) * 256;
  const buffer = device.createBuffer({
    size: stride * height,
    usage: BUFFER.MAP_READ | BUFFER.COPY_DST,
  });
  const encoder = device.createCommandEncoder({ label: 'screen frame' });
  const uniform = drawFrame(
    device,
    encoder,
    target.createView(),
    shown,
    // Eight bits to read back: never past white.
    tone === 'past' ? 'pressed' : tone,
  );
  encoder.copyTextureToBuffer(
    { texture: target },
    { buffer, bytesPerRow: stride, rowsPerImage: height },
    { width, height },
  );
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
  target.destroy();
  if (shrunk) closePicture(device, shown);
  try {
    await buffer.mapAsync(MAP_READ);
    const rows = new Uint8Array(buffer.getMappedRange());
    const straight = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from = y * stride + x * 4;
        const to = (y * width + x) * 4;
        const a = rows[from + 3];
        straight[to + 3] = a;
        if (!a) continue;
        for (let c = 0; c < 3; c++) {
          straight[to + c] = Math.round((rows[from + c] * 255) / a);
        }
      }
    }
    buffer.unmap();
    return await createImageBitmap(new ImageData(straight, width, height));
  } finally {
    buffer.destroy();
  }
}
