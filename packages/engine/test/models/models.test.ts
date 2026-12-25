import { describe, expect, it } from 'vitest';

import {
  BIREFNET_LITE,
  canRun,
  currentModel,
  LAMA,
  MODEL_ITEMS,
  MODEL_LICENSES,
  MODELS,
  type ModelEntry,
  ModelFileError,
  modelFile,
  modelItem,
  modelPath,
  onWebgpu,
  REAL_ESRGAN_PLUS,
  REALESR_GENERAL,
  U2NETP,
} from '../../src/models';
import { joinParts, sha256 } from '../../src/models/fetch';

/** Weights we must never ship: licenses with conditions, or no commercial use (docs/local-models.md §2). */
const BLOCKED = [
  /FLUX\.1-dev/i,
  /FLUX\.2-dev/i,
  /FLUX\.2-klein-9B/i,
  /RMBG-2\.0/i,
  /sam3/i,
  /stable-diffusion-xl/i,
  /GFPGAN/i,
  /Depth-Anything-V2-(Base|Large)/i,
  /DA3-LARGE/i,
  /CodeFormer/i,
];

describe('the model catalog', () => {
  it.each(MODELS)(
    '$id is pinned, checked and licensed for commercial use',
    (model) => {
      expect(MODEL_LICENSES).toContain(model.license);
      expect(model.licenseUrl).toMatch(/^https:\/\//);
      expect(model.files.length).toBeGreaterThan(0);
      for (const file of model.files) {
        expect(file.url).toMatch(/^https:\/\//);
        expect(file.url).not.toMatch(/latest|\/main\/|@main|resolve\/main/);
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(file.bytes).toBeGreaterThan(0);
        for (const blocked of BLOCKED) expect(file.url).not.toMatch(blocked);
      }
    },
  );

  it('has one id per model and per item, each model under its own item', () => {
    const ids = MODELS.map((model) => model.id);
    expect(new Set(ids).size).toBe(ids.length);
    const items = MODEL_ITEMS.map((item) => item.id);
    expect(new Set(items).size).toBe(items.length);
    for (const item of MODEL_ITEMS) {
      expect(item.models.length).toBeGreaterThan(0);
      expect(item.features.length).toBeGreaterThan(0);
      for (const model of item.models) expect(model.item).toBe(item.id);
      // Every device runs some model of every item.
      expect(item.models.some((model) => canRun(model, {}))).toBe(true);
    }
  });

  it('gives each device the first model it can run', () => {
    const cutout = modelItem('cutout');
    if (!cutout) throw new Error('No cutout item.');
    expect(currentModel(cutout, { webgpu: true, f16: true })).toBe(
      BIREFNET_LITE,
    );
    // Its numbers are half floats: a GPU without them runs the small one.
    expect(currentModel(cutout, { webgpu: true })).toBe(U2NETP);
    expect(currentModel(cutout, { webgpu: false })).toBe(U2NETP);
    expect(currentModel(cutout)).toBe(U2NETP);
    // Upscaling: the model per scale on WebGPU, the small one on any device.
    const upscale = modelItem('upscale');
    if (!upscale) throw new Error('No upscale item.');
    expect(currentModel(upscale, { webgpu: true })).toBe(REAL_ESRGAN_PLUS);
    expect(currentModel(upscale)).toBe(REALESR_GENERAL);
    expect(onWebgpu(REALESR_GENERAL, { webgpu: true })).toBe(true);
  });

  it('runs a model on WebGPU when it needs it, or runs faster there and the device has it', () => {
    expect(onWebgpu(BIREFNET_LITE)).toBe(true);
    expect(onWebgpu(U2NETP, { webgpu: true })).toBe(false);
    expect(onWebgpu(LAMA, { webgpu: true })).toBe(true);
    expect(onWebgpu(LAMA, { webgpu: false })).toBe(false);
    expect(canRun(LAMA)).toBe(true);
  });
});

describe('modelFile', () => {
  const bytes = new TextEncoder().encode('model weights');
  const entry = async (): Promise<ModelEntry> => ({
    id: 'test-model-1',
    item: 'tests',
    model: 'Test model',
    runner: 'mediapipe-face-landmarker',
    license: 'MIT',
    licenseUrl: 'https://example.com/license',
    files: [
      {
        name: 'model.bin',
        url: 'https://example.com/v1/model.bin',
        sha256: await sha256(bytes),
        bytes: bytes.length,
      },
    ],
  });
  const keeping = () => {
    const kept = new Map<string, Blob>();
    return {
      kept,
      read: async (path: string) => kept.get(path) ?? null,
      size: async (path: string) => kept.get(path)?.size ?? null,
      write: async (path: string, data: Blob) => void kept.set(path, data),
    };
  };
  const serving = (body: Uint8Array) => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      return new Response(body as BodyInit);
    }) as unknown as typeof fetch;
    return { calls, fake };
  };

  it('downloads once, checks it and keeps it', async () => {
    const model = await entry();
    const store = keeping();
    const server = serving(bytes);
    const progress: number[] = [];
    const first = await modelFile(model, model.files[0], {
      keeping: store,
      fetch: server.fake,
      onProgress: (received) => progress.push(received),
    });
    expect(await first.file.text()).toBe('model weights');
    expect(first.kept).toBe(true);
    expect(progress.at(-1)).toBe(bytes.length);
    expect(store.kept.has(modelPath(model, model.files[0]))).toBe(true);
    const again = await modelFile(model, model.files[0], {
      keeping: store,
      fetch: server.fake,
    });
    expect(await again.file.text()).toBe('model weights');
    expect(again.kept).toBe(true);
    expect(server.calls).toHaveLength(1);
  });

  it('hands the parts that came to be joined and checked elsewhere', async () => {
    const model = await entry();
    const store = keeping();
    const server = serving(bytes);
    let given = 0;
    const got = await modelFile(model, model.files[0], {
      keeping: store,
      fetch: server.fake,
      join: async (parts) => {
        given = parts.reduce((sum, part) => sum + part.length, 0);
        return joinParts(parts);
      },
    });
    expect(given).toBe(bytes.length);
    expect(await got.file.text()).toBe('model weights');
  });

  it('refuses a file whose hash is not the pinned one, and keeps nothing', async () => {
    const model = await entry();
    const store = keeping();
    const server = serving(new TextEncoder().encode('model weightz'));
    await expect(
      modelFile(model, model.files[0], { keeping: store, fetch: server.fake }),
    ).rejects.toBeInstanceOf(ModelFileError);
    expect(store.kept.size).toBe(0);
  });

  it('still gives the file when it cannot be kept, and says so', async () => {
    const model = await entry();
    const server = serving(bytes);
    const broken = {
      read: async () => null,
      size: async () => null,
      write: async () => {
        throw new Error('full');
      },
    };
    const got = await modelFile(model, model.files[0], {
      keeping: broken,
      fetch: server.fake,
    });
    expect([got.file.size, got.kept]).toEqual([bytes.length, false]);
  });

  it('keeps nothing when stopped after the last bytes came', async () => {
    const model = await entry();
    const store = keeping();
    const server = serving(bytes);
    const stop = new AbortController();
    await expect(
      modelFile(model, model.files[0], {
        keeping: store,
        fetch: server.fake,
        signal: stop.signal,
        onProgress: (received, total) => {
          if (received === total) stop.abort();
        },
      }),
    ).rejects.toHaveProperty('name', 'AbortError');
    expect(store.kept.size).toBe(0);
  });
});
