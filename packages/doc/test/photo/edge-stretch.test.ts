import { describe, expect, it } from 'vitest';

import {
  type EdgesFound,
  edgesKeep,
  findEdges,
  type PhotoDocument,
  setEdges,
  toggleStep,
} from '../../src';
import { after, EMPTY } from '../fixtures';
import { ovalFace } from './oval-face';

const SIZE = { width: 6000, height: 4000 };

const asked = (
  faces: number[][],
  {
    mm = 20,
    keeps = 'lines',
  }: { mm?: number | null; keeps?: 'lines' | 'faces' } = {},
): Promise<EdgesFound> =>
  findEdges(SIZE, keeps, { faces: async () => faces, focal35: async () => mm });

const lens = (photo: PhotoDocument) =>
  photo.steps.find(({ toolId }) => toolId === 'layer:lens-correction');

describe('edges fitted to faces', () => {
  it('takes back as much as the most stretched face needs, no more', async () => {
    const team = [0.1, 0.35, 0.62, 0.9].map((x) => ovalFace(x, 0.45));
    const { projection, said, guessed } = await asked(team);
    expect(said).toBeNull();
    expect(guessed).toBeUndefined();
    // 60 is all that 20 mm does.
    expect(projection).toBeGreaterThan(35);
    expect(projection).toBeLessThanOrEqual(60);
    const nearer = await asked([ovalFace(0.75, 0.45)]);
    expect(nearer.projection).toBeLessThanOrEqual(projection ?? 0);
  });

  it('says why there is nothing to do', async () => {
    expect(await asked([])).toMatchObject({ projection: null, said: 'none' });
    expect(await asked([ovalFace(0.5, 0.4)])).toMatchObject({
      projection: null,
      said: 'fine',
    });
    expect(await asked([ovalFace(0.9, 0.5)], { mm: 85 })).toMatchObject({
      projection: null,
      said: 'fine',
    });
  });

  it('says that a face in a corner stays stretched, and takes it back when faces are kept', async () => {
    const corner = [ovalFace(0.93, 0.1)];
    expect((await asked(corner, { mm: 16 })).said).toBe('corners');
    const round = await asked(corner, { mm: 16, keeps: 'faces' });
    expect(round.said).toBeNull();
    expect(round.projection).toBeGreaterThan(65);
  });

  it('says when the file doesn’t tell the lens', async () => {
    const found = await asked([ovalFace(0.95, 0.5)], { mm: null });
    expect(found.guessed).toBe(true);
    expect(found.projection).toBeGreaterThan(0);
  });

  it('is one edit of the photo’s own lens, what is selected as it was', () => {
    const first = setEdges(EMPTY, 40);
    expect(first).toMatchObject({
      label: 'Edge stretch',
      selection: EMPTY.selection,
      again: { find: 'edges', keeps: 'lines' },
    });
    expect(first?.key).toBeUndefined();
    const one = after(EMPTY, first);
    expect(lens(one)?.values).toMatchObject({ projection: 40 });
    expect(first?.result).toBe(lens(one)?.id);
    expect(setEdges(one, 40)).toBeNull();
    const two = after(one, setEdges(one, 55, [], 'faces'));
    expect(two.steps).toHaveLength(1);
    expect(edgesKeep(two)).toBe('faces');
    // What is kept stays as it was chosen.
    expect(edgesKeep(after(two, setEdges(two, 20)))).toBe('faces');
  });

  it('leaves a lens that is hidden alone', () => {
    const one = after(EMPTY, setEdges(EMPTY, 40));
    const hidden = after(one, toggleStep(one, 0));
    expect(setEdges(hidden, 60)).toBeNull();
  });
});
