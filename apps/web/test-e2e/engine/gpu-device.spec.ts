import { decodePngFloat } from '@photo/engine/testing';
import { expect, photo, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  exported,
  openImage,
  photoOf,
  setValues,
  start,
  undo,
} from './agent';
import { gate, gpuTimeout } from './gpu-gates';

/*
 * G8 (docs/high-bit-pipeline.md §4): a lost GPU device (the GPU process
 * restarted, the machine slept) loses nothing. The engine opens a new one
 * and computes what the old one held again from the layers, to the same
 * values. The test hook destroys the render worker's device
 * (`bench-gates.ts`'s `lose-device`). Until P7 the photo's pipeline draws
 * in 8 bits and holds nothing on the GPU, so the photo test asks little of
 * it then; from P7 on, its cache holds GPU pictures, and this is the gate.
 * And the engine runs on the adapter its project asks for: the Mac's GPU,
 * or SwiftShader (`engine-gpu-swiftshader`, the same results computed on
 * the CPU).
 */

type Loss = {
  reason: string;
  newDevice: boolean;
  apart: Record<string, number>;
};

test('the GPU engine computes the same again on a new device after losing one (G8)', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  const loss = await gate<Loss>(page, 'device-loss');
  console.log(JSON.stringify(loss));
  expect(loss.reason).toBe('destroyed');
  expect(loss.newDevice).toBe(true);
  expect(Object.keys(loss.apart).length).toBeGreaterThan(0);
  // Nothing made on the old device is used on the new one: the same
  // values, exactly.
  for (const [kind, levels] of Object.entries(loss.apart)) {
    expect.soft(levels, kind).toBe(0);
  }
});

/** The photo's file at 16 bits, read back with our decoder. */
async function saved(page: Parameters<typeof start>[0], photoId: string) {
  const file = await exported(page, { photoId, bits: 16 });
  return decodePngFloat(new Uint8Array(file.bytes));
}

/** The largest difference between two pictures' values, in levels of 255. */
function apart(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let most = 0;
  for (let i = 0; i < a.length; i++) {
    most = Math.max(most, Math.abs(a[i] - b[i]) * 255);
  }
  return most;
}

test('a photo still renders after the GPU device is lost, and nothing is lost (G8)', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  const photoId = await openImage(page, photo('lost.png', 600, 400));
  const exposure = await addLayer(
    page,
    'layer:exposure',
    { exposure: 0.8 },
    null,
    photoId,
  );
  const { layerId } = await addLayer(
    page,
    'layer:shape',
    { shape: 'ellipse', fill: '#3060ff', placement: box(0.2, 0.2, 0.5, 0.5) },
    null,
    photoId,
  );
  await setValues(
    page,
    layerId as string,
    {
      styleShadow: true,
      styleShadowOpacity: 80,
      styleShadowDistance: 3,
      styleShadowSize: 3,
    },
    null,
    photoId,
  );
  const before = await saved(page, photoId);
  const layers = await photoOf(page, photoId, 'layers');

  await gate(page, 'lose-device');

  // Drawn again from its layers on the new device: the same values, and
  // the same layers.
  const after = await saved(page, photoId);
  expect(apart(after.data, before.data)).toBe(0);
  expect(await photoOf(page, photoId, 'layers')).toEqual(layers);
  // The screen's frame too.
  await call(
    page,
    'render_photo',
    { photoId, longestSide: null, region: null, channel: null },
    'ask',
  );
  // Edited after the loss, and taken back.
  await setValues(
    page,
    exposure.stepId as string,
    { exposure: 0.2 },
    null,
    photoId,
  );
  expect(apart((await saved(page, photoId)).data, before.data)).toBeGreaterThan(
    1,
  );
  await undo(page, photoId);
  expect(apart((await saved(page, photoId)).data, before.data)).toBe(0);
});

test('the engine runs on the adapter its project asks for (G8)', async ({
  page,
}) => {
  gpuTimeout(60_000);
  await start(page);
  const adapter = await gate<{
    vendor: string;
    architecture: string;
    description: string;
    fallback: boolean | null;
  }>(page, 'adapter');
  console.log(JSON.stringify(adapter));
  const swiftShader =
    adapter.fallback === true ||
    /swiftshader/i.test(`${adapter.architecture} ${adapter.description}`);
  expect(swiftShader, JSON.stringify(adapter)).toBe(
    test.info().project.metadata?.adapter === 'swiftshader',
  );
});
