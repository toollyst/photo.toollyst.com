import { describe, expect, it } from 'vitest';

import { getLayerSpec, kindsWith, layerIs, layerSpecs } from '../../src/layers';
import type { LayerSpec } from '../../src/layers/define';
import type { VectorLayer } from '../../src/layers/vector';
import type { StepJob } from '../../src/render/protocol';
import { prop } from '../../src/schema';
import { svgIds, vectorMarkup } from '../../src/svg/vectors';
import { drawPart } from '../../src/vector/drawing';
import { type VectorPart, vectorPlan } from '../../src/vector/plan';

/*
 * What a kind can do is said once, on its spec: a new kind with a
 * capability is picked up everywhere that asks, with no list to edit.
 */

const IMAGE = { width: 200, height: 100 };

/** A kind of its own: a dot, drawn over the photo. */
const dot = (extra: Partial<LayerSpec> = {}): LayerSpec => ({
  kind: 'dot',
  label: 'Dot',
  description: 'A dot.',
  role: 'pixel',
  overlay: true,
  props: { color: prop.color({ label: 'Color', default: '#ff0000' }) },
  ...extra,
});

/** A circle in the middle, in its color. */
const circle: VectorLayer = {
  draw: (props, image) => ({
    place: null,
    marks: [
      {
        trace: (to) =>
          to.ellipse(image.width / 2, image.height / 2, 10, 10, 0, 0, 7),
        fill: { type: 'color', color: String(props.color) },
      },
    ],
  }),
};

/** Runs with `spec` among the engine's kinds, as if its folder were added. */
async function withKind(spec: LayerSpec, run: () => unknown) {
  const specs = layerSpecs as unknown as Record<string, LayerSpec>;
  specs[spec.kind] = spec;
  try {
    await run();
  } finally {
    delete specs[spec.kind];
  }
}

const step = (kind: string, props: Record<string, unknown> = {}): StepJob => ({
  id: kind,
  enabled: true,
  layers: [{ id: 'a', kind, props }],
});

describe('capability flags', () => {
  it('are what the kinds declare', () => {
    expect(kindsWith('picture')).toEqual([
      'gradient-mesh',
      'image',
      'bitmap',
      'video',
    ]);
    expect(kindsWith('retouch')).toEqual([
      'clone',
      'heal',
      'inpaint',
      'patch',
      'dodge',
      'rub',
    ]);
    expect(kindsWith('content')).toEqual([
      'gradient-mesh',
      'live-paint',
      'gradient',
      'fill',
      'pattern',
      'image',
      'instance',
      'symbols',
      'tree',
      'picture-frame',
      'flame',
      'path',
      'shape',
      'graph',
      'dimension',
      'paint',
      'text',
    ]);
  });

  it('switch a new kind on by its spec alone', async () => {
    await withKind(dot({ picture: true }), () => {
      expect(layerIs('dot', 'picture')).toBe(true);
      expect(kindsWith('picture')).toContain('dot');
      expect(layerIs('dot', 'content')).toBe(false);
    });
    expect(getLayerSpec('dot')).toBeUndefined();
  });
});

describe('vector capability', () => {
  it('is what puts a kind in a vector file as vectors', async () => {
    await withKind(dot(), () => {
      expect(vectorPlan([step('dot')]).parts).toEqual([
        { type: 'picture', start: 0, end: 0 },
      ]);
      expect(vectorMarkup('dot', {}, IMAGE, svgIds())).toBeNull();
    });
    await withKind(dot({ vector: circle }), () => {
      expect(vectorPlan([step('dot')]).parts).toEqual([
        { type: 'vector', layer: expect.anything(), index: 0 },
      ]);
      const markup = vectorMarkup('dot', { opacity: 50 }, IMAGE, svgIds());
      expect(markup).toContain('d="M 110 50 A 10 10 0 1 1 90 50');
      expect(markup).toContain('fill="#ff0000"');
      expect(markup).toContain('opacity="0.5"');
    });
  });

  it('keeps a layer whose kind says it can’t be vectors as a picture', async () => {
    await withKind(dot({ vector: { ...circle, can: () => false } }), () => {
      expect(vectorPlan([step('dot')]).parts[0]).toMatchObject({
        type: 'picture',
      });
    });
  });

  it('draws what a kind loads once it loads, else a picture', async () => {
    const loads = (value: unknown): VectorLayer => ({
      ...circle,
      load: async () => value,
    });
    const part = (): VectorPart => ({
      type: 'vector',
      layer: { id: 'a', kind: 'dot', props: {} },
      index: 0,
    });
    await withKind(dot({ vector: loads('ready') }), async () => {
      expect(vectorMarkup('dot', {}, IMAGE, svgIds())).toBeNull();
      expect(vectorMarkup('dot', {}, IMAGE, svgIds(), 'ready')).toContain(
        'fill="#ff0000"',
      );
      const drawn = await drawPart(part(), IMAGE);
      expect(drawn?.layers).toHaveLength(1);
      expect(drawn?.board).toBeNull();
      // What loads is not something to clip by.
      const clipped = vectorPlan([
        {
          ...step('shape', { mask: 'layer', maskLayer: 'dot' }),
          clips: { dot: [step('dot')] },
        },
      ]);
      expect(clipped.parts[0]).toMatchObject({ type: 'picture' });
    });
    await withKind(dot({ vector: loads(null) }), async () => {
      expect(await drawPart(part(), IMAGE)).toBeNull();
    });
  });
});
