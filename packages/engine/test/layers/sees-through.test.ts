import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { getLayerSpec, layerSpecs } from '../../src/layers';

/*
 * What a model saw on a layer (a board) is kept only while what it saw is
 * the same (`doc`'s `answer-seen.ts`): what is under the layer counts
 * where something on it reads that. A kind that does says so on its spec
 * (`seesThrough`); one that read it and didn't say would leave a mask of
 * the old picture there without a word.
 */

const layers = `${import.meta.dirname}/../../src/layers`;
const inside = (folder: string) => readdirSync(folder, { withFileTypes: true });

/** Whether a kind's renderer reads the pixels under its layer, by its source. */
function readsUnder(kind: string): boolean {
  const folder = `${layers}/${kind}`;
  if (!inside(folder).some(({ name }) => name === 'render.ts')) return false;
  const code = readFileSync(`${folder}/render.ts`, 'utf8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    // Taken from the context, or only asked for whether it is there.
    .replace(/\{\s*under\s*\},|!under\b/g, '');
  // Other `under`s: the fills and strokes drawn under a text's own.
  const own = /\{ under, over \}|\bof under\b|const under = |under\(\)/g;
  return /samplePicture\(|context\.under|\bunder\b/.test(code.replace(own, ''));
}

describe('a kind that reads what is under its layer', () => {
  it('says so on its spec, and none other does', () => {
    const kinds = inside(layers)
      .filter((entry) => entry.isDirectory() && entry.name in layerSpecs)
      .map(({ name }) => name);
    expect(kinds.length).toBeGreaterThan(100);
    const reading = kinds.filter(readsUnder).sort();
    const saying = kinds
      .filter((kind) => getLayerSpec(kind)?.seesThrough)
      .sort();
    // The retouching brushes read through `render/strokes/retouch.ts`.
    expect(saying.filter((kind) => !reading.includes(kind))).toEqual([
      'clone',
      'dodge',
      'heal',
    ]);
    expect(reading.filter((kind) => !saying.includes(kind))).toEqual([]);
  });

  it('is asked with its values', () => {
    const asks = (kind: string, props: Record<string, unknown>) => {
      const through = getLayerSpec(kind)?.seesThrough;
      return typeof through === 'function' ? through(props) : !!through;
    };
    expect(asks('inpaint', { sample: 'all' })).toBe(true);
    expect(asks('inpaint', { sample: 'layer' })).toBe(false);
    expect(asks('displace', { from: 'photo' })).toBe(false);
    expect(asks('paint', { strokes: [{ points: [] }] })).toBe(false);
    expect(asks('paint', { strokes: [{ points: [], autoMask: 20 }] })).toBe(
      true,
    );
    expect(asks('light-wrap', {})).toBe(true);
    expect(asks('cast-shadow', {})).toBe(false);
  });
});
