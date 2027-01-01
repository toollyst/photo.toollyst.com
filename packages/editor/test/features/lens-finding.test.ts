import { type LensDatabase, readLcp } from '@photo/engine';
import {
  findLens,
  LCP_50,
  lcpFile,
  readLensDatabase,
} from '@photo/engine/testing';
import { describe, expect, it } from 'vitest';

import {
  findProfile,
  type LensPlaces,
  type PhotoTaken,
  searchLenses,
} from '../../src/features/lens-profile/lib/find';

/* Where a photo's lens is looked for: a person's own first, lensfun's after. */

const LENSFUN = readLensDatabase(`<lensdatabase>
  <camera><maker>Canon</maker><model>Canon EOS 80D</model><mount>Canon EF-S</mount><cropfactor>1.6</cropfactor></camera>
  <lens><maker>Canon</maker><model>Canon EF 50mm f/1.8 STM</model><mount>Canon EF</mount><cropfactor>1</cropfactor><calibration><distortion model="poly3" focal="50" k1="-0.01"/></calibration></lens>
  <lens><maker>Canon</maker><model>Canon EF 24-70mm f/2.8L II USM</model><mount>Canon EF</mount><cropfactor>1</cropfactor><calibration><distortion model="poly3" focal="24" k1="-0.03"/></calibration></lens>
</lensdatabase>`);
const NONE: LensDatabase = { cameras: [], lenses: [] };

const places = (own: LensDatabase, there = true): LensPlaces => ({
  own,
  files: () =>
    there ? Promise.resolve(LENSFUN) : Promise.reject(new Error('offline')),
});

const taken = (
  lens: string,
  more: Partial<PhotoTaken> = {},
  camera = 'Canon EOS-1Ds Mark III',
): PhotoTaken => ({
  file: { camera, lens, focalLength: 50, aperture: 11 },
  raw: false,
  done: null,
  turn: 0,
  ...more,
});

const found = async (...args: Parameters<typeof findProfile>) => {
  const got = await findProfile(...args);
  if (typeof got === 'string') throw new Error(got);
  return got;
};

const raw50 = readLcp(lcpFile([{ ...LCP_50, raw: true }]));
const left50 = readLcp(lcpFile([LCP_50]));

describe('a photo’s lens', () => {
  it('is a person’s own where they added it, with no network too', async () => {
    for (const there of [true, false]) {
      const { lens, camera, profile } = await found(
        taken('EF50mm f/1.4 USM'),
        places(raw50, there),
      );
      expect(lens).toBe('Canon EF50mm f/1.4 USM');
      expect(camera).toBe('Canon EOS-1Ds Mark III');
      expect(profile.distortion).toHaveLength(6);
    }
  });

  it('is lensfun’s where that is nearer, or there is no other', async () => {
    const old = readLcp(
      lcpFile([{ ...LCP_50, lens: 'EF24-70mm f/2.8L USM', focal: 24 }]),
    );
    const photo = taken('EF24-70mm f/2.8L II USM');
    expect((await found(photo, places(old))).lens).toBe(
      'Canon EF 24-70mm f/2.8L II USM',
    );
    // The nearest there is while the rest can't be had.
    expect((await found(photo, places(old, false))).lens).toBe(
      'Canon EF24-70mm f/2.8L USM',
    );
    expect(await findProfile(photo, places(NONE, false))).toBe('offline');
    expect(await findProfile(taken('Nope 10mm'), places(NONE))).toBe(
      'not-found',
    );
  });

  it('bends less on a smaller sensor than it was measured on', async () => {
    const bend = async (camera: string) => {
      const { profile } = await found(
        taken('EF50mm f/1.4 USM', {}, camera),
        places(raw50),
      );
      return profile.distortion[1];
    };
    const [whole, part] = [
      await bend('Canon EOS-1Ds Mark III'),
      await bend('Canon EOS 80D'),
    ];
    expect(part / whole).toBeCloseTo((0.999143 / 1.6) ** 2, 3);
  });

  it('is left alone where the camera undid it, and no raw file is', async () => {
    const photo = taken('EF50mm f/1.4 USM', { done: ['distortion'] });
    expect((await found(photo, places(raw50))).profile.done).toEqual([
      'distortion',
    ]);
    expect(
      (await found({ ...photo, raw: true }, places(raw50))).profile.done,
    ).toBeUndefined();
    // What was measured from the camera's own pictures is what it left.
    expect((await found(photo, places(left50))).profile.done).toBeUndefined();
    // Of both, the one of the like of the photo.
    const both = { cameras: [], lenses: [...left50.lenses, ...raw50.lenses] };
    expect(
      findLens(both, { lens: 'EF50mm f/1.4 USM', raw: true })[0].lens.from,
    ).toBe('raw');
  });

  it('is among the lenses of a name, a person’s own first', async () => {
    const photo = { file: null, raw: false };
    expect(await searchLenses(photo, places(raw50), '50mm', 10)).toEqual([
      'Canon EF50mm f/1.4 USM',
      'Canon EF 50mm f/1.8 STM',
    ]);
    expect(await searchLenses(photo, places(raw50, false), '50mm', 10)).toEqual(
      ['Canon EF50mm f/1.4 USM'],
    );
    await expect(
      searchLenses(photo, places(NONE, false), '50mm', 10),
    ).rejects.toThrow();
  });
});

describe('what a RAW tells of its lens itself', () => {
  const told = {
    bend: Array.from({ length: 50 }, (_, i) => {
      const r = (i + 1) / 47;
      return [r, r * (1 - 0.08 * r * r)] as const;
    }),
  };
  const raw = { raw: true, inRaw: ['vignetting' as const], told };

  it('goes before lensfun’s, which has the rest', async () => {
    const { profile, lens } = await found(
      taken('Canon EF 50mm f/1.8 STM', raw),
      places(NONE),
    );
    expect(lens).toBe('Canon EF 50mm f/1.8 STM');
    expect(profile.told).toEqual(['distortion']);
    expect(profile.distortion[1]).toBeCloseTo(-0.08, 4);
    expect(profile.done).toEqual(['vignetting']);
  });

  it('is there for a lens in no list, and with no network', async () => {
    for (const there of [true, false]) {
      const { profile, lens } = await found(
        taken('XF90mm', raw, 'X-T5'),
        places(NONE, there),
      );
      expect(lens).toBe('XF90mm');
      expect(profile).toMatchObject({ name: 'XF90mm', told: ['distortion'] });
    }
  });

  it('leaves a lens named, or a person’s own, as they have it', async () => {
    const named = await found(
      taken('XF90mm', raw),
      places(NONE),
      'Canon EF 50mm f/1.8 STM',
    );
    expect(named.profile.told).toBeUndefined();
    const own = await found(taken('EF50mm f/1.4 USM', raw), places(raw50));
    expect(own.profile.told).toBeUndefined();
  });
});
