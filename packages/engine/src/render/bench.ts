import { getLayerSpec } from '../layers';
import type { PropSchema } from '../schema';
import { assetPixels } from './assets';
import { createCanvas } from './canvas';
import { computeStep } from './pipeline';
import type { BenchResult } from './protocol';
import { NO_SETTINGS } from './state';

/*
 * Worker only. How long one layer takes on a picture of a given size: the
 * step computed as a run computes it (the layer, then its blend), on a
 * made-up photo, its own settings moved a quarter of the way from their
 * defaults so it has work to do. The engine's speed budget is measured with
 * it, the same way for every engine.
 */

let picture: { key: string; bitmap: ImageBitmap } | null = null;

/** A photo-like picture: soft gradients, hard edges and fine grain. */
function pictureOf(width: number, height: number): ImageBitmap {
  const key = `${width}x${height}`;
  if (picture?.key === key) return picture.bitmap;
  picture?.bitmap.close();
  const [canvas, context] = createCanvas(width, height);
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#1d3b6e');
  sky.addColorStop(0.55, '#f3c27a');
  sky.addColorStop(1, '#2b2118');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  const sun = context.createRadialGradient(
    width * 0.7,
    height * 0.45,
    0,
    width * 0.7,
    height * 0.45,
    height * 0.4,
  );
  sun.addColorStop(0, 'rgb(255 244 214 / 0.9)');
  sun.addColorStop(1, 'rgb(255 244 214 / 0)');
  context.fillStyle = sun;
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#3a5a40';
  for (let i = 0; i < 24; i++) {
    const x = ((i * 0.618) % 1) * width;
    context.fillRect(x, height * 0.6, width / 40, height * 0.4);
  }
  const grain = context.getImageData(0, 0, width, height);
  let seed = 1;
  for (let i = 0; i < grain.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed % 9) - 4;
    grain.data[i] += n;
    grain.data[i + 1] += n;
    grain.data[i + 2] += n;
  }
  context.putImageData(grain, 0, 0);
  picture = { key, bitmap: canvas.transferToImageBitmap() };
  return picture.bitmap;
}

/**
 * The layer's own settings moved a quarter of the way from their defaults,
 * toward the far end; everything else (opacity, blend, mask) as it is.
 */
export function benchProps(kind: string): Record<string, unknown> {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  const props: Record<string, unknown> = {};
  for (const [name, prop] of Object.entries(spec.props as PropSchema)) {
    if (prop.type !== 'number') continue;
    const value = prop.default;
    const far = value < prop.max ? prop.max : prop.min;
    props[name] = value + (far - value) * 0.25;
  }
  return props;
}

/** Waits for drawing queued on `bitmap` by reading one of its pixels. */
function settled(bitmap: ImageBitmap) {
  const [, context] = createCanvas(1, 1);
  context.drawImage(bitmap, 0, 0, 1, 1, 0, 0, 1, 1);
  context.getImageData(0, 0, 1, 1);
}

export async function benchLayer(
  kind: string,
  width: number,
  height: number,
  runs: number,
): Promise<BenchResult> {
  const props = benchProps(kind);
  const input = pictureOf(width, height);
  const step = {
    id: 'bench',
    enabled: true,
    layers: [{ id: 'layer', kind, props }],
  };
  const ms: number[] = [];
  let passthrough = false;
  // The first run is not counted: it loads what the layer needs.
  for (let run = -1; run < runs; run++) {
    const start = performance.now();
    const done = await computeStep(
      input,
      step,
      NO_SETTINGS,
      () => {},
      new Map(),
      1,
      { clip: async () => null, asset: assetPixels },
    );
    settled(done.bitmap);
    if (run >= 0) ms.push(performance.now() - start);
    passthrough = done.passthrough;
    if (done.bitmap !== input) done.bitmap.close();
  }
  return { kind, props, ms, passthrough };
}
