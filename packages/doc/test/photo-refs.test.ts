import { layerSchema, layerSpecs } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type PhotoDocument,
  photosRead,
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
        'collage',
        'displace',
        'image',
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
