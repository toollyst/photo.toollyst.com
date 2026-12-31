import { describe, expect, it } from 'vitest';

import {
  FIT_KINDS,
  featuresFor,
  fitLayerOf,
  fitsOf,
  fitToBackground,
  isFitted,
  layerToFit,
  lockLayers,
  type PhotoDocument,
  setFit,
} from '../../src';
import { add, after, EMPTY, layered, tools } from '../fixtures';

/** A photo with a person's picture put on it. */
const { photo, id: picture } = layered(
  add(EMPTY, 'layer:adjust'),
  'layer:image',
  { values: { source: ['person.png'] } },
);
const layer = photo.steps.find(({ id }) => id === picture)?.groupId ?? '';

const onLayer = (of: PhotoDocument) =>
  of.steps
    .filter(({ groupId }) => groupId === layer)
    .map(({ toolId }) => toolId.slice('layer:'.length));

describe('a picture made to belong where it is put', () => {
  it('is the layer a picture is on, from the picture or the layer', () => {
    expect(fitLayerOf(photo, picture)).toBe(layer);
    expect(fitLayerOf(photo, layer)).toBe(layer);
    expect(layerToFit(photo)).toBe(layer);
    const words = layered(photo, 'layer:text');
    expect(fitLayerOf(words.photo, words.id)).toBeNull();
    expect(layerToFit(words.photo)).toBeNull();
  });

  it('has its colors, grain and edge set at once, in the order that works, in one edit', () => {
    const fitted = after(photo, fitToBackground(photo, layer));
    expect(onLayer(fitted).slice(-4)).toEqual([
      'image',
      'harmonize',
      'match-grain',
      'light-wrap',
    ]);
    expect(isFitted(fitted, layer)).toBe(true);
    // What was there is as it was, and so is what is selected.
    expect(fitted.selection).toEqual(photo.selection);
    expect(tools(fitted)[0]).toBe('layer:adjust');
    expect(fitToBackground(fitted, layer)).toBeNull();
  });

  it('takes each on its own, in its place whatever the order they are asked in', () => {
    let now = photo;
    for (const kind of [...FIT_KINDS].reverse()) {
      now = after(now, setFit(now, layer, kind, true));
    }
    expect(onLayer(now).slice(-5)).toEqual([...FIT_KINDS]);
  });

  it('turns one off and on again as it was set', () => {
    let now = after(photo, setFit(photo, layer, 'light-wrap', true));
    const { id } = fitsOf(now, layer)['light-wrap'] ?? { id: '' };
    now = {
      ...now,
      steps: now.steps.map((step) =>
        step.id === id
          ? { ...step, values: { ...step.values, amount: 77 } }
          : step,
      ),
    };
    const off = after(now, setFit(now, layer, 'light-wrap', false));
    expect(fitsOf(off, layer)['light-wrap']?.enabled).toBe(false);
    const on = after(off, setFit(off, layer, 'light-wrap', true));
    expect(fitsOf(on, layer)['light-wrap']).toMatchObject({
      id,
      enabled: true,
      values: { amount: 77 },
    });
    // All at once turns on what was off, and no second one.
    const all = after(off, fitToBackground(off, layer));
    expect(onLayer(all).filter((kind) => kind === 'light-wrap')).toHaveLength(
      1,
    );
    expect(isFitted(all, layer)).toBe(true);
  });

  it('leaves a locked layer as it is', () => {
    const held = after(photo, lockLayers(photo, [layer], true));
    expect(setFit(held, layer, 'harmonize', true)).toBeNull();
    expect(fitToBackground(held, layer)).toBeNull();
  });

  it('is offered for a picture on the photo, and for nothing else', () => {
    const offered = (of: PhotoDocument) =>
      featuresFor(of).some(({ id }) => id === 'fit-background');
    expect(offered(photo)).toBe(true);
    expect(offered(layered(photo, 'layer:shape').photo)).toBe(false);
    expect(offered(EMPTY)).toBe(false);
  });

  it('is found from one of the five selected', () => {
    const fitted = after(photo, setFit(photo, layer, 'cast-shadow', true));
    const stepId = fitsOf(fitted, layer)['cast-shadow']?.id ?? '';
    expect(layerToFit({ ...fitted, selection: { kind: 'step', stepId } })).toBe(
      layer,
    );
  });
});
