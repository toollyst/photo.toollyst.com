import { layerSchema, layerSpecs } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  documentAssets,
  type PhotoDocument,
  photosRead,
  retargetAssets,
  retargetPhotos,
  stepRefs,
} from '../src';
import { EMPTY } from './fixtures';

/** Every layer kind that reads other photos, and the setting it reads them by. */
const READERS = Object.values(layerSpecs).flatMap((spec) =>
  Object.entries(layerSchema(spec))
    .filter(([, prop]) => prop.type === 'photos')
    .map(([key]) => ({ kind: spec.kind, key })),
);

describe('the photos a document’s layers read (RT-72)', () => {
  it('finds every kind that reads them', () => {
    expect(READERS.map((each) => each.kind).sort()).toEqual(
      [
        'apply-image',
        'clone',
        'collage',
        'displace',
        'heal',
        'image',
        'inpaint',
        'match',
        'panorama',
        'pdf',
        'stack',
      ].sort(),
    );
  });

  for (const { kind, key } of READERS) {
    it(`${kind}: points at the photos they became, others as they were`, () => {
      const photo: PhotoDocument = {
        ...EMPTY,
        steps: [
          {
            id: 's',
            toolId: `layer:${kind}`,
            values: { [key]: ['old', 'kept'] },
            enabled: true,
          },
        ],
      };
      const moved = retargetPhotos(photo, { old: 'new' });
      expect(moved.steps[0].values[key]).toEqual(['new', 'kept']);
      // What the layer draws reads the new one (some read only the first).
      expect(stepRefs(moved.steps)).toContain('new');
      expect(stepRefs(moved.steps)).not.toContain('old');
      expect(photosRead(moved.steps).sort()).toEqual(['kept', 'new']);
      // Nothing to move: the document as it was.
      expect(retargetPhotos(photo, { other: 'x' })).toBe(photo);
    });
  }
});

describe('a project’s assets under ids of their own (RT-168)', () => {
  const photo: PhotoDocument = {
    ...EMPTY,
    steps: [
      {
        id: 's',
        toolId: 'layer:bitmap',
        values: { asset: 'taken' },
        enabled: true,
      },
      {
        id: 't',
        toolId: 'layer:bitmap',
        values: { asset: 'free' },
        enabled: true,
      },
    ],
    library: {
      fonts: [{ id: 'taken', name: 'A.ttf', family: 'A', style: 'Regular' }],
    },
  };

  it('names the new id wherever the document named the old one', () => {
    const moved = retargetAssets(photo, { taken: 'own' });
    expect(documentAssets(moved).sort()).toEqual(['free', 'own']);
    expect(moved.steps[1]).toBe(photo.steps[1]);
    expect(moved.steps[0].id).toBe('s');
  });

  it('leaves a document naming none of them as it was', () => {
    expect(retargetAssets(photo, { other: 'x' })).toBe(photo);
    expect(retargetAssets(photo, {})).toBe(photo);
  });
});
