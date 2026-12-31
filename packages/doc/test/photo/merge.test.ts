import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MERGE,
  MERGE_KINDS,
  mergedName,
  mergeStep,
  normalizeMerge,
  readMerged,
  referenceOf,
  stopsOf,
} from '../../src';

describe('several shots merged into one', () => {
  it('is the engine’s layer, with values it has', () => {
    for (const kind of MERGE_KINDS) {
      const { toolId, values } = mergeStep(kind, DEFAULT_MERGE, ['a', 'b']);
      const fields = Object.keys(getTool(toolId)?.fields ?? {});
      expect(fields).toEqual(expect.arrayContaining(Object.keys(values)));
      expect(values.photos).toEqual(['a', 'b']);
    }
  });

  it('takes from the settings what its kind has', () => {
    const given = normalizeMerge({ ghosts: 'high', way: 'lighten' });
    expect(mergeStep('hdr', given, [], true).values).toMatchObject({
      mode: 'hdr',
      ghosts: 'high',
      showGhosts: true,
    });
    expect(mergeStep('stack', given, [], true).values).toMatchObject({
      mode: 'lighten',
      ghosts: 'off',
      showGhosts: false,
    });
    expect(
      mergeStep(
        'panorama',
        normalizeMerge({ edges: 'stretch', stretch: 40 }),
        [],
      ).values,
    ).toMatchObject({ boundaryWarp: 40, crop: true, fillEdges: false });
    expect(
      mergeStep('panorama', normalizeMerge({ edges: 'fill' }), []).values,
    ).toMatchObject({ boundaryWarp: 0, crop: false, fillEdges: true });
  });

  it('counts the light a shot was given in stops', () => {
    const shot = { shutter: 1 / 100, aperture: 8, iso: 100 };
    const more = stopsOf({ ...shot, shutter: 1 / 25 }) ?? 0;
    expect(more - (stopsOf(shot) ?? 0)).toBeCloseTo(2);
    expect(
      (stopsOf({ ...shot, aperture: 4 }) ?? 0) - (stopsOf(shot) ?? 0),
    ).toBeCloseTo(2);
    expect(
      (stopsOf({ ...shot, iso: 800 }) ?? 0) - (stopsOf(shot) ?? 0),
    ).toBeCloseTo(3);
    // A lens the camera knows nothing of.
    expect(stopsOf({ shutter: 1, aperture: 0 })).toBe(0);
    expect(stopsOf({ iso: 100 })).toBeNull();
    expect(stopsOf(null)).toBeNull();
  });

  it('lines the others up on the middle exposure, the middle shot or the first', () => {
    const light = [0.9, 0.5, 0.1, 0.7, 0.3];
    expect(referenceOf('hdr', light)).toBe(1);
    expect(referenceOf('panorama', light)).toBe(2);
    expect(referenceOf('focus', [0, 0, 0, 0])).toBe(1);
    expect(referenceOf('stack', light)).toBe(0);
  });

  it('keeps what it was made of, and reads nothing that isn’t that', () => {
    const merged = {
      kind: 'hdr' as const,
      settings: DEFAULT_MERGE,
      of: ['a', 'b', 'c'],
      reference: 'b',
    };
    expect(readMerged(JSON.parse(JSON.stringify(merged)))).toEqual(merged);
    expect(readMerged({ ...merged, kind: 'other' })).toBeNull();
    expect(readMerged({ ...merged, reference: 'z' })).toBeNull();
    expect(readMerged(null)).toBeNull();
  });

  it('is named after its reference', () => {
    expect(mergedName('IMG_2041.CR3', 'hdr')).toBe('IMG_2041-HDR.png');
    expect(mergedName('north wall', 'panorama')).toBe('north wall-Pano.png');
  });
});
