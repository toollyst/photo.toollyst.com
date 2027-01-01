import { describe, expect, it } from 'vitest';

import {
  addInkTint,
  addSwatch,
  addSwatches,
  applySwatch,
  changeSwatch,
  colorsOf,
  inkColor,
  inksOf,
  isOverprinted,
  markInks,
  type PhotoDocument,
  readDocument,
  savedDocument,
  setOverprint,
  setSwatchInk,
  withoutInks,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** A photo with two shapes, one filled from a swatch printed with an ink of its own, and one that only looks like it. */
function inked() {
  const one = layered(EMPTY, 'layer:shape', { values: { fill: '#000000' } });
  const two = layered(one.photo, 'layer:shape', {
    values: { fill: '#c8102e' },
  });
  const made = addSwatch(two.photo, { name: 'Brand red', color: '#c8102e' });
  if (!made) throw new Error('no swatch');
  const given = after(two.photo, made);
  const spot = after(given, setSwatchInk(given, made.result, {}));
  const photo = after(spot, applySwatch(spot, [one.id], made.result));
  return { photo, one: one.id, two: two.id, swatch: made.result };
}

const fillOf = (photo: Pick<PhotoDocument, 'steps'>, id: string) =>
  photo.steps.find((step) => step.id === id)?.values.fill as string;
const swatchesOf = (photo: PhotoDocument) => photo.library?.swatches ?? [];

describe('an ink of its own', () => {
  it('is a swatch’s, named as it is, and everything of it follows', () => {
    const { photo, one } = inked();
    expect(swatchesOf(photo)[0]).toMatchObject({
      global: true,
      ink: { name: 'Brand red', solid: '#c8102e', tint: 100 },
    });
    expect(inksOf(photo)).toHaveLength(1);
    // Changed as a swatch is: the ink is, and what follows it.
    const id = swatchesOf(photo)[0].id;
    const blue = after(photo, changeSwatch(photo, id, { color: '#0033a0' }));
    expect(swatchesOf(blue)[0].ink?.solid).toBe('#0033a0');
    expect(fillOf(blue, one)).toBe('#0033a0');
    // Followed no more, it has no ink.
    const plain = after(photo, changeSwatch(photo, id, { global: false }));
    expect(swatchesOf(plain)[0].ink).toBeUndefined();
    const mixed = after(photo, setSwatchInk(photo, id, null));
    expect(swatchesOf(mixed)[0]).toMatchObject({ global: true });
    expect(inksOf(mixed)).toEqual([]);
  });

  it('has tints, lighter on paper, that change with it', () => {
    const { photo, swatch } = inked();
    const made = addInkTint(photo, swatch, 50);
    const both = after(photo, made);
    const half = swatchesOf(both)[1];
    expect(half).toMatchObject({
      name: 'Brand red 50%',
      color: '#e48897',
      ink: { name: 'Brand red', tint: 50 },
    });
    expect(inksOf(both)).toHaveLength(1);
    expect(addInkTint(both, swatch, 50)).toBeNull();
    const named = after(
      both,
      setSwatchInk(both, swatch, { name: 'House red', solid: '#000000' }),
    );
    expect(swatchesOf(named)[1]).toMatchObject({
      color: '#808080',
      ink: { name: 'House red', solid: '#000000', tint: 50 },
    });
    // The tint alone is its own.
    const lighter = after(both, setSwatchInk(both, half.id, { tint: 20 }));
    expect(swatchesOf(lighter).map(({ ink }) => ink?.tint)).toEqual([100, 20]);
  });

  it('is marked for a file by a color nothing else has', () => {
    const { photo, one, two } = inked();
    const marked = markInks(photo);
    if (!marked) throw new Error('nothing marked');
    const mark = fillOf(marked, one);
    expect(marked.marks[mark]).toEqual({ ink: 0, tint: 1 });
    expect(marked.inks.map(({ name }) => name)).toEqual(['Brand red']);
    // Beside the color, so what is drawn of it looks the same.
    expect(mark).not.toBe('#c8102e');
    for (const at of [1, 3, 5]) {
      const [a, b] = [mark, '#c8102e'].map((hex) =>
        Number.parseInt(hex.slice(at, at + 2), 16),
      );
      expect(Math.abs(a - b)).toBeLessThanOrEqual(2);
    }
    // One that only looks like it is mixed.
    expect(fillOf(marked, two)).toBe('#c8102e');
    expect(
      marked.steps.flatMap(colorsOf).filter(({ color }) => color === mark),
    ).toHaveLength(1);
    expect(markInks(EMPTY)).toBeNull();
  });

  it('is laid over what is under it when its layer says so', () => {
    const { photo, one } = inked();
    const over = after(photo, setOverprint(photo, [one], true));
    expect(Object.values(markInks(over)?.marks ?? {})).toEqual([
      { ink: 0, tint: 1, over: true },
    ]);
    expect(setOverprint(over, [one], true)).toBeNull();
    const not = after(over, setOverprint(over, [one], false));
    expect(not.steps.some((step) => step.overprint)).toBe(false);
  });

  it('reaches what is on a layer inside the one it is set on', () => {
    const { photo, one } = inked();
    const { groupId = '' } = photo.steps.find(({ id }) => id === one) ?? {};
    expect(groupId).not.toBe('');
    const over = after(photo, setOverprint(photo, [groupId], true));
    expect(isOverprinted(over, [groupId])).toBe(true);
    expect(isOverprinted(over, [one])).toBe(true);
  });

  it('says which steps are nothing but ink', () => {
    const { photo, one } = inked();
    const over = after(photo, setOverprint(photo, [one], true));
    expect(markInks(over)?.over).toEqual([one]);
    // Also where its mark is the very color it has.
    const alone = {
      ...over,
      steps: over.steps.filter(
        ({ id, toolId }) => id === one || toolId === 'layer:board',
      ),
    };
    expect(markInks(alone)?.over).toEqual([one]);
  });

  it('is white in what the press’s four print, and not there when laid over', () => {
    const { photo, one } = inked();
    const of = (document: PhotoDocument | null) =>
      document?.steps.find(({ id }) => id === one)?.values;
    expect(of(withoutInks(photo))).toMatchObject({ fill: '#ffffff' });
    const over = after(photo, setOverprint(photo, [one], true));
    expect(of(withoutInks(over))).toMatchObject({ opacity: 0 });
    expect(withoutInks({ ...photo, library: {} })).toBeNull();
  });

  it('is added by the name of an ink there is, at another tint', () => {
    const { photo } = inked();
    const [{ name, solid }] = inksOf(photo);
    const made = addSwatch(photo, { name: '', ink: { name, tint: 20 } });
    const added = made?.library?.swatches?.at(-1);
    expect(added).toMatchObject({
      name: `${name} 20%`,
      global: true,
      ink: { name, solid, tint: 20 },
    });
    expect(added?.color).toBe(inkColor({ solid, tint: 20 }));
    // One nobody has takes a color.
    expect(addSwatch(photo, { name: 'x', ink: { name: 'New' } })).toBeNull();
  });

  it('comes from a file as an ink, and goes back to one of the four', () => {
    const made = addSwatches(EMPTY, [
      {
        name: 'Gold',
        color: '#C9A02D',
        global: true,
        spot: { cmyk: [20, 30, 80, 0] },
      },
    ]);
    const photo = { ...EMPTY, library: made?.library };
    expect(inksOf(photo)).toEqual([
      { name: 'Gold', solid: '#c9a02d', tint: 100, cmyk: [20, 30, 80, 0] },
    ]);
    const [id] = made?.result ?? [];
    const both = changeSwatch(photo, id, { name: 'Our gold', ink: null });
    expect(both?.library?.swatches).toEqual([
      { id, name: 'Our gold', color: '#c9a02d', global: true },
    ]);
  });

  it('is kept with the work', () => {
    const { photo, one } = inked();
    const over = after(photo, setOverprint(photo, [one], true));
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(over))));
    expect(read?.library?.swatches).toEqual(over.library?.swatches);
    expect(read?.steps.find(({ id }) => id === one)?.overprint).toBe(true);
  });
});
