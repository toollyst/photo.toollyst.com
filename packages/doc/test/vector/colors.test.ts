import { describe, expect, test } from 'vitest';

import {
  addSwatch,
  applySwatch,
  changeSwatch,
  colorsOf,
  editAppearance,
  type PhotoDocument,
  recolorSteps,
  removeSwatch,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error('no step');
  return step;
};

/** A shape with a gradient, two more fills on it and a mesh beside it, with a red global swatch. */
function painted() {
  const shape = layered(EMPTY, 'layer:shape', {
    values: {
      fillStyle: 'gradient',
      fill: '#111111',
      fillEnd: '#222222',
      fillStops: [
        { at: 30, color: '#333333' },
        { at: 60, color: '#444444' },
      ],
      appearance: [
        { type: 'stroke', color: '#555555' },
        {
          type: 'fill',
          paint: 'linear',
          color: '#666666',
          end: '#777777',
          stops: [{ at: 50, color: '#888888' }],
        },
      ],
    },
  });
  const mesh = layered(shape.photo, 'layer:gradient-mesh');
  const made = addSwatch(mesh.photo, {
    name: 'Brand',
    color: '#ff0000',
    global: true,
  });
  if (!made) throw new Error('no swatch');
  return {
    photo: after(mesh.photo, made),
    shape: shape.id,
    mesh: mesh.id,
    brand: made.result,
  };
}

const PLACES = [
  'fill',
  'fillEnd',
  'fillStops.1',
  'appearance.0',
  'appearance.1.end',
  'appearance.1.stops.0',
];

describe('the colors a layer has', () => {
  test('are said wherever they are, and whether they show', () => {
    const { photo, shape, mesh } = painted();
    const places = colorsOf(stepOf(photo, shape));
    const at = (key: string) => places.find((place) => place.at === key);
    expect(at('fillStops.0')).toEqual({
      at: 'fillStops.0',
      color: '#333333',
      swatch: null,
      used: true,
    });
    for (const place of PLACES) expect(at(place)?.used, place).toBe(true);
    // One color all along has no end.
    expect(at('appearance.0.end')?.used).toBe(false);
    expect(colorsOf(stepOf(photo, mesh)).map((place) => place.at)).toEqual(
      Array.from({ length: 9 }, (_, i) => `mesh.${i}`),
    );
  });

  test('follow a global swatch from anywhere, all as one edit', () => {
    const { photo: start, shape, mesh, brand } = painted();
    let photo = start;
    for (const place of PLACES) {
      photo = after(photo, applySwatch(photo, [shape], brand, place));
    }
    photo = after(photo, applySwatch(photo, [mesh], brand, 'mesh.4'));
    const of = (now: PhotoDocument) =>
      [shape, mesh]
        .flatMap((id) => colorsOf(stepOf(now, id)))
        .filter(({ swatch }) => swatch === brand)
        .map(({ at, color }) => `${at} ${color}`);
    const all = [...PLACES, 'mesh.4'];
    expect(of(photo).sort()).toEqual(all.map((at) => `${at} #ff0000`).sort());
    const blue = changeSwatch(photo, brand, { color: '#0000ff' });
    photo = after(photo, blue);
    expect(of(photo).sort()).toEqual(all.map((at) => `${at} #0000ff`).sort());
    // Nothing else is changed.
    expect(stepOf(photo, shape).values.fillStops).toEqual([
      { at: 30, color: '#333333' },
      { at: 60, color: '#0000ff', swatch: brand },
    ]);
    photo = after(photo, removeSwatch(photo, brand));
    expect(of(photo)).toEqual([]);
    expect(stepOf(photo, shape).values.fill).toBe('#0000ff');
  });

  test('keep what they follow as the list is put in another order', () => {
    const { photo, shape, brand } = painted();
    const on = after(photo, applySwatch(photo, [shape], brand, 'appearance.0'));
    const moved = after(
      on,
      editAppearance(on, shape, { action: 'move', from: 0, to: 1 }),
    );
    const green = after(
      moved,
      changeSwatch(moved, brand, { color: '#00ff00' }),
    );
    const at = (key: string) =>
      colorsOf(stepOf(green, shape)).find((place) => place.at === key);
    expect(at('appearance.1')).toMatchObject({
      color: '#00ff00',
      swatch: brand,
    });
    expect(at('appearance.0')).toMatchObject({
      color: '#666666',
      swatch: null,
    });
  });

  test('one changed by hand since stops following', () => {
    const { photo, shape, brand } = painted();
    const on = after(photo, applySwatch(photo, [shape], brand, 'fillStops.0'));
    const step = stepOf(on, shape);
    const stops = step.values.fillStops as { at: number; color: string }[];
    const byHand = {
      ...on,
      steps: on.steps.map((each) =>
        each === step
          ? {
              ...step,
              values: {
                ...step.values,
                fillStops: [{ ...stops[0], color: '#123456' }, stops[1]],
              },
            }
          : each,
      ),
    };
    const next = after(
      byHand,
      changeSwatch(byHand, brand, { color: '#0000ff' }),
    );
    expect(stepOf(next, shape).values.fillStops).toEqual([
      { at: 30, color: '#123456' },
      { at: 60, color: '#444444' },
    ]);
  });

  test('are changed for others in a mesh too, and one that doesn’t show stays', () => {
    const { photo, shape, mesh } = painted();
    const [first] = colorsOf(stepOf(photo, mesh));
    const done = after(
      photo,
      recolorSteps(photo, [], {
        map: [
          { from: first.color, to: '#abcdef' },
          { from: '#ffffff', to: '#000000' },
        ],
      }),
    );
    expect(colorsOf(stepOf(done, mesh))[0].color).toBe('#abcdef');
    // The end of the outline's gradient, which it has none of.
    expect(
      colorsOf(stepOf(done, shape)).find(({ at }) => at === 'appearance.0.end')
        ?.color,
    ).toBe('#ffffff');
  });
});
