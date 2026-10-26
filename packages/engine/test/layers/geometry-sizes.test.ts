import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Size } from '../../src/core/types';
import { getLayerSpec, layerSize, layerSpecs } from '../../src/layers';
import { renderBorder } from '../../src/layers/border/render';
import { renderCanvas } from '../../src/layers/canvas/render';
import { renderCollage } from '../../src/layers/collage/render';
import { renderContentAwareScale } from '../../src/layers/content-aware-scale/render';
import { renderCrop } from '../../src/layers/crop/render';
import type { LayerRenderer, RenderContext } from '../../src/layers/define';
import { layerSchema } from '../../src/layers/define';
import { renderPerspectiveCrop } from '../../src/layers/perspective-crop/render';
import { renderResize } from '../../src/layers/resize/render';
import { renderTransform } from '../../src/layers/transform/render';
import { upscaledSize } from '../../src/layers/upscale/model';
import { renderUpscale } from '../../src/layers/upscale/render';
import { normalizeProps, type PropSchema } from '../../src/schema';

/*
 * A geometry layer's size from its values alone (`layerSize`, the spec's
 * `size`) is the size its renderer draws: so an edit that writes pixels
 * (Reveal All, a page fitted, trim marks) knows the canvas the worker
 * will draw before it has drawn it, a preview on or not (RT-184). The
 * renderers run here on canvases that only keep their size: they draw
 * nothing, but make the canvases they would.
 */

/** A canvas that keeps its size and answers every drawing call with nothing (or empty pixels). */
class SizedCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    const canvas = this;
    const pixels = (width: number, height: number) => ({
      data: new Uint8ClampedArray(Math.max(1, width * height) * 4),
      width,
      height,
    });
    return new Proxy(
      {},
      {
        get(_, key) {
          if (key === 'canvas') return canvas;
          if (key === 'getImageData')
            return (_x: number, _y: number, w: number, h: number) =>
              pixels(w, h);
          if (key === 'createImageData')
            return (w: number, h: number) => pixels(w, h);
          if (key === 'getTransform') return () => ({});
          return () => {};
        },
        set: () => true,
      },
    );
  }
}

class Pixels {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

const realCanvas = globalThis.OffscreenCanvas;
const realImageData = globalThis.ImageData;
beforeAll(() => {
  globalThis.OffscreenCanvas = SizedCanvas as never;
  globalThis.ImageData = (realImageData ?? Pixels) as never;
});
afterAll(() => {
  globalThis.OffscreenCanvas = realCanvas;
  globalThis.ImageData = realImageData;
});

const context = (scale = 1) =>
  ({
    output: null,
    split: null,
    pdf: null,
    artboards: null,
    photo: () => null,
    asset: async () => null,
    status: () => {},
    progress: () => {},
    check: () => {},
    scale,
    under: null,
    layer: async () => null,
    art: async () => null,
  }) as RenderContext;

/** What `kind`'s renderer draws of an `input` picture with `given` values (at a preview's `scale`). */
async function drawn(
  render: LayerRenderer<PropSchema>,
  kind: string,
  input: Size,
  given: Record<string, unknown>,
  scale = 1,
): Promise<Size> {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(kind);
  const props = normalizeProps(layerSchema(spec), given);
  const out = await render(input as ImageBitmap, props, context(scale));
  return { width: out.width, height: out.height };
}

const as = <S extends PropSchema>(render: LayerRenderer<S>) =>
  render as unknown as LayerRenderer<PropSchema>;

type Case = { input: Size; values: Record<string, unknown> };

/** Each geometry layer with a size from its values: its renderer and the values tried. */
const SIZED: Record<
  string,
  { render?: LayerRenderer<PropSchema>; cases: Case[] }
> = {
  crop: {
    render: as(renderCrop),
    cases: [
      { input: { width: 6000, height: 4000 }, values: {} },
      {
        input: { width: 6000, height: 4000 },
        values: { area: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 } },
      },
      {
        input: { width: 997, height: 641 },
        values: {
          area: { x: 0.13, y: 0.07, width: 0.71, height: 0.66 },
          aspect: '16:9',
        },
      },
      {
        input: { width: 6000, height: 4000 },
        values: {
          area: { x: 0.8, y: 0.9, width: 0.5, height: 0.5 },
          aspect: '1:1',
        },
      },
      {
        input: { width: 4000, height: 6000 },
        values: {
          area: { x: 0, y: 0, width: 1, height: 1 },
          aspect: '1080:566',
        },
      },
    ],
  },
  resize: {
    render: as(renderResize),
    cases: [
      { input: { width: 6000, height: 4000 }, values: { scale: 37.5 } },
      { input: { width: 6000, height: 4000 }, values: { scale: 100 } },
      {
        input: { width: 997, height: 641 },
        values: { mode: 'width', width: 1234 },
      },
      {
        input: { width: 997, height: 641 },
        values: { mode: 'width', width: 1234, enlarge: false },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { mode: 'height', height: 777 },
      },
      {
        input: { width: 4000, height: 6000 },
        values: { mode: 'longest', longest: 2048 },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { mode: 'fit', width: 1000, height: 1000 },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { mode: 'exact', width: 1080, height: 1350, fill: 'cover' },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { mode: 'exact', width: 1080, height: 1350, fill: 'contain' },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { mode: 'exact', width: 1080, height: 1350, fill: 'stretch' },
      },
      // Through a resampling filter (the pixels are worked, so small).
      {
        input: { width: 50, height: 40 },
        values: { mode: 'width', width: 77, smoothing: 'automatic' },
      },
      {
        input: { width: 50, height: 40 },
        values: { scale: 31, smoothing: 'bicubic-sharper' },
      },
    ],
  },
  canvas: {
    render: as(renderCanvas),
    cases: [
      {
        input: { width: 6000, height: 4000 },
        values: { width: 7000, height: 4200, anchor: 'top-left' },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { width: 1080.4, height: 999.6 },
      },
    ],
  },
  transform: {
    render: as(renderTransform),
    cases: [
      { input: { width: 6000, height: 4000 }, values: { rotate: 90 } },
      {
        input: { width: 6000, height: 4000 },
        values: { rotate: 270, flipH: true },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { rotate: 180, flipV: true },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { angle: 7.3, edges: 'crop' },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { rotate: 90, angle: -12.5, edges: 'expand' },
      },
      {
        input: { width: 4000, height: 6000 },
        values: { angle: 45, edges: 'crop' },
      },
      // Filled corners work the pixels: small.
      { input: { width: 40, height: 30 }, values: { angle: 3, edges: 'fill' } },
    ],
  },
  border: {
    render: as(renderBorder),
    cases: [
      { input: { width: 6000, height: 4000 }, values: { size: 5 } },
      {
        input: { width: 6000, height: 4000 },
        values: { size: 2.5, bottom: 12 },
      },
      {
        input: { width: 997, height: 641 },
        values: { mode: 'aspect', aspect: '4:5', size: 1 },
      },
      {
        input: { width: 6000, height: 4000 },
        values: { size: 0, radius: 10 },
      },
      { input: { width: 6000, height: 4000 }, values: { size: 400 } },
    ],
  },
  'content-aware-scale': {
    render: as(renderContentAwareScale),
    cases: [
      { input: { width: 24, height: 18 }, values: { width: 80 } },
      {
        input: { width: 24, height: 18 },
        values: { width: 133, height: 71, amount: 40 },
      },
      { input: { width: 24, height: 18 }, values: { height: 250 } },
    ],
  },
  'perspective-crop': {
    render: as(renderPerspectiveCrop),
    cases: [
      { input: { width: 60, height: 40 }, values: {} },
      {
        input: { width: 60, height: 40 },
        values: {
          top: { x1: 0.1, y1: 0.2, x2: 0.9, y2: 0.05 },
          bottom: { x1: 0.05, y1: 0.95, x2: 0.8, y2: 0.8 },
        },
      },
      {
        input: { width: 60, height: 40 },
        values: {
          top: { x1: 0.1, y1: 0.2, x2: 0.9, y2: 0.05 },
          bottom: { x1: 0.05, y1: 0.95, x2: 0.8, y2: 0.8 },
          aspect: '210:297',
        },
      },
    ],
  },
  collage: {
    render: as(renderCollage),
    cases: [
      { input: { width: 6000, height: 4000 }, values: {} },
      {
        input: { width: 6000, height: 4000 },
        values: { layout: 'big-top', cell: 'photo', width: 3333, gap: 2.2 },
      },
      {
        input: { width: 4000, height: 6000 },
        values: { layout: 'strip-4', cell: '4:5', padding: 0, gap: 0 },
      },
    ],
  },
  // Drawn by a model at full size; checked against what it is made to fit.
  upscale: {
    cases: [
      { input: { width: 1500, height: 1000 }, values: {} },
      { input: { width: 997, height: 641 }, values: { factor: '4' } },
    ],
  },
  // Developed again from its camera data at the size it is given (no data here).
  raw: {
    cases: [{ input: { width: 6000, height: 4000 }, values: {} }],
  },
};

/** Geometry whose size only drawing tells: what is trimmed, where a subject is, how shots line up. */
const DRAWN_ONLY = ['trim', 'framing', 'panorama'];

describe('a geometry layer’s size, known before it is drawn', () => {
  it('covers every geometry layer', () => {
    const geometry = Object.values(layerSpecs)
      .filter((spec) => spec.role === 'geometry')
      .map((spec) => spec.kind)
      .sort();
    expect(geometry).toEqual([...Object.keys(SIZED), ...DRAWN_ONLY].sort());
    for (const kind of DRAWN_ONLY) {
      expect(
        layerSize({ kind, props: {} }, { width: 100, height: 100 }),
      ).toBeNull();
    }
  });

  for (const [kind, { render, cases }] of Object.entries(SIZED)) {
    if (!render) continue;
    it(`${kind}: the size its renderer draws`, async () => {
      for (const { input, values } of cases) {
        const size = layerSize({ kind, props: values }, input);
        expect(size, JSON.stringify(values)).toEqual(
          await drawn(render, kind, input, values),
        );
      }
    });
  }

  it('upscale: the size its model draws, and its preview made that size', async () => {
    for (const { input, values } of SIZED.upscale.cases) {
      const size = layerSize({ kind: 'upscale', props: values }, input);
      const factor = values.factor === '4' ? 4 : 2;
      expect(size).toEqual(upscaledSize(input, factor, 1));
      // A half-size preview draws half of it.
      const half = { width: input.width / 2, height: input.height / 2 };
      expect(
        await drawn(as(renderUpscale), 'upscale', half, values, 0.5),
      ).toEqual({
        width: (size?.width ?? 0) / 2,
        height: (size?.height ?? 0) / 2,
      });
    }
  });

  it('raw: the size it is given', () => {
    const input = { width: 6000, height: 4000 };
    expect(layerSize({ kind: 'raw', props: {} }, input)).toEqual(input);
  });

  it('collage: a joined line takes the other photos’ shapes, known only drawn', () => {
    expect(
      layerSize(
        { kind: 'collage', props: { layout: 'join-row' } },
        { width: 6000, height: 4000 },
      ),
    ).toBeNull();
  });

  it('perspective crop: corners that make no shape hand the input on, as the failed step does', async () => {
    const input = { width: 60, height: 40 };
    const values = {
      top: { x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5 },
      bottom: { x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5 },
    };
    expect(
      layerSize({ kind: 'perspective-crop', props: values }, input),
    ).toEqual(input);
    await expect(
      drawn(as(renderPerspectiveCrop), 'perspective-crop', input, values),
    ).rejects.toThrow();
  });

  it('other layers keep the size', () => {
    const input = { width: 6000, height: 4000 };
    expect(layerSize({ kind: 'tone', props: {} }, input)).toEqual(input);
    expect(layerSize({ kind: 'nothing', props: {} }, input)).toEqual(input);
  });
});
