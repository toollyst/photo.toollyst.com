import { fitSide } from '../screen/copy-sizes';
import { scaledPicture } from './copies';
import { BUFFER } from './flags';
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
 * For an SDR display values past white are clipped there, and only there;
 * the frame is 8 bits, dithered at each pixel as an 8-bit file is
 * (`readout.ts`), so a smooth sky shows on screen as it saves, without
 * bands. Premultiplied, as a canvas holds it: color and alpha each
 * dithered with the pixel's one threshold, so color never exceeds alpha.
 *
 * `SCREEN_HDR` (P9, docs/high-bit-pipeline.md) shows values past white
 * on a display that can (`toneMapping: 'extended'`, half floats, no
 * dither). Off until P9.
 */

/** Values past white on an HDR display (P9). Off: SDR, clipped at white. */
export const SCREEN_HDR = false;

const SCREEN_WGSL = /* wgsl */ `
struct Values {
  hdr: u32,
}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<uniform> values: Values;
${WGSL_DITHER}

@vertex
fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  // One triangle that covers the frame.
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn shade(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = vec2u(floor(position.xy));
  let c = textureLoad(input, p, 0);
  if (values.hdr == 1u) {
    let a = clamp(c.a, 0.0, 1.0);
    return vec4f(max(c.rgb, vec3f(0.0)) * a, a);
  }
  let a = clamp(c.a, 0.0, 1.0);
  let shown = vec4f(clamp(c.rgb, vec3f(0.0), vec3f(1.0)) * a, a);
  return vec4f(dither_levels(shown, p)) / 255.0;
}
`;

type Screen = {
  canvas: OffscreenCanvas;
  context: GPUCanvasContext;
  hdr: boolean | null;
  pipelines: Map<GPUTextureFormat, GPURenderPipeline>;
};

const screens = new WeakMap<GPUDevice, Screen>();

const formatOf = (hdr: boolean): GPUTextureFormat =>
  hdr ? 'rgba16float' : 'rgba8unorm';

function screenOf(device: GPUDevice): Screen {
  const kept = screens.get(device);
  if (kept) return kept;
  const canvas = new OffscreenCanvas(1, 1);
  const context = canvas.getContext('webgpu') as GPUCanvasContext | null;
  if (!context) throw new Error('WebGPU can’t draw frames here.');
  const screen: Screen = { canvas, context, hdr: null, pipelines: new Map() };
  screens.set(device, screen);
  return screen;
}

function pipelineOf(device: GPUDevice, screen: Screen, hdr: boolean) {
  const format = formatOf(hdr);
  let pipeline = screen.pipelines.get(format);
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
    screen.pipelines.set(format, pipeline);
  }
  return pipeline;
}

/**
 * The picture as a frame for the screen, shrunk to `maxSide` on its long
 * side when larger (0: as it is). The caller owns (and closes) the
 * bitmap; `picture` is left to it.
 */
export function screenFrameOf(
  device: GPUDevice,
  picture: Picture,
  maxSide = 0,
  hdr = SCREEN_HDR,
): ImageBitmap {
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
  const pipeline = pipelineOf(device, screen, hdr);
  const uniform = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  device.queue.writeBuffer(uniform, 0, new Uint32Array([hdr ? 1 : 0, 0, 0, 0]));
  const encoder = device.createCommandEncoder({ label: 'screen frame' });
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: context.getCurrentTexture().createView(),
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
  device.queue.submit([encoder.finish()]);
  uniform.destroy();
  if (shrunk) closePicture(device, shown);
  return canvas.transferToImageBitmap();
}
