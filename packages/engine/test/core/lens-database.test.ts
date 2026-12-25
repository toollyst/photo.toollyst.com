import { describe, expect, it } from 'vitest';

import {
  findCamera,
  findLens,
  lensProfileFor,
  nameWords,
  readLensDatabase,
} from '../../src/core/lens-database';
import {
  normalizeLensProfile,
  profileFringes,
  profileLift,
  profileStretch,
} from '../../src/core/lens-profile';

/** A database file as lensfun writes them, a few entries of it. */
const XML = `<!DOCTYPE lensdatabase SYSTEM "lensfun-database.dtd">
<lensdatabase version="2">
  <camera><maker>Sony</maker><model>ILCE-7M3</model><mount>Sony E</mount><cropfactor>1.0</cropfactor></camera>
  <camera><maker>Sony</maker><model>ILCE-7M4</model><mount>Sony E</mount><cropfactor>1.0</cropfactor></camera>
  <camera><maker>Sony</maker><model>NEX-7</model><mount>Sony E</mount><cropfactor>1.534</cropfactor></camera>
  <camera><maker>Sony</maker><model>DSC-RX100</model><mount>sonyRX100</mount><cropfactor>2.73</cropfactor></camera>
  <lens>
    <maker>Sony</maker><model>E 16mm f/2.8</model><mount>Sony E</mount><cropfactor>1.534</cropfactor>
    <calibration>
      <!-- Taken with Sony NEX-7 -->
      <distortion model="ptlens" focal="16" a="0.01701" b="-0.02563" c="-0.0052"/>
      <tca model="poly3" focal="16" br="-0.0003027" vr="1.0010272" bb="0.0003454" vb="0.9993952"/>
      <vignetting model="pa" focal="16" aperture="2.8" distance="0.25" k1="-1.8891" k2="1.7993" k3="-0.7326"/>
      <vignetting model="pa" focal="16" aperture="2.8" distance="1000" k1="-1.9875" k2="1.9757" k3="-0.8192"/>
      <vignetting model="pa" focal="16" aperture="5.6" distance="1000" k1="-1.4107" k2="0.9175" k3="-0.2726"/>
    </calibration>
  </lens>
  <lens>
    <maker>Sony</maker><model>FE 24-70mm f/2.8 GM</model><mount>Sony E</mount><cropfactor>1</cropfactor>
    <calibration>
      <distortion model="poly3" focal="24" k1="-0.02"/>
      <distortion model="poly3" focal="70" k1="0.01"/>
    </calibration>
  </lens>
  <lens>
    <maker>Sony</maker><model>FE 24-70mm f/4 ZA OSS</model><mount>Sony E</mount><cropfactor>1</cropfactor>
    <calibration><distortion model="poly3" focal="24" k1="-0.03"/></calibration>
  </lens>
  <lens>
    <maker>Sony</maker><model>RX100 &amp; compatibles (Standard)</model><mount>sonyRX100</mount><cropfactor>2.73</cropfactor>
    <aspect-ratio>3:2</aspect-ratio>
    <calibration><distortion model="poly5" focal="10.4" k1="-0.1" k2="0.02"/></calibration>
  </lens>
</lensdatabase>`;

const database = readLensDatabase(XML);

describe('lens database', () => {
  it('reads cameras and lenses with what was measured', () => {
    expect(database.cameras).toHaveLength(4);
    expect(database.lenses).toHaveLength(4);
    const [e16] = database.lenses;
    expect(e16.crop).toBe(1.534);
    expect(e16.aspect).toBe(1.5);
    expect(e16.vignetting).toHaveLength(3);
  });

  it('says names in words that match as cameras write them', () => {
    expect(nameWords('FE 24-70mm F2.8 GM')).toEqual(
      nameWords('FE 24-70mm f/2.8 GM'),
    );
    expect(nameWords('EF24-70mm f/2.8L II USM')).toEqual([
      'ef',
      '24',
      '70',
      '2.8',
      'l',
      'ii',
      'usm',
    ]);
  });

  it('finds the camera, its numbers telling a model from the next', () => {
    expect(findCamera(database, 'SONY ILCE-7M3')?.models[0]).toBe('ILCE-7M3');
    expect(findCamera(database, 'SONY ILCE-7M4')?.models[0]).toBe('ILCE-7M4');
    expect(findCamera(database, 'SONY ILCE-7RM5')).toBeNull();
  });

  it('finds the lens by its name and focal length, or a compact’s own', () => {
    const [found] = findLens(database, {
      camera: 'SONY ILCE-7M3',
      lens: 'FE 24-70mm F2.8 GM',
      focal: 35,
    });
    expect(found.name).toBe('Sony FE 24-70mm f/2.8 GM');
    // f/4 is not f/2.8.
    expect(findLens(database, { lens: 'FE 24-70mm F4 ZA OSS' })[0].name).toBe(
      'Sony FE 24-70mm f/4 ZA OSS',
    );
    // Out of its range: not this lens.
    expect(findLens(database, { lens: 'E 16mm F2.8', focal: 50 })).toEqual([]);
    expect(
      findLens(database, { camera: 'SONY DSC-RX100', focal: 10.4 })[0].name,
    ).toBe('Sony RX100 & compatibles (Standard)');
  });

  it('searches for every lens with all the words typed', () => {
    expect(
      findLens(database, { lens: '24-70', search: true }, 5).map(
        (each) => each.name,
      ),
    ).toEqual(['Sony FE 24-70mm f/2.8 GM', 'Sony FE 24-70mm f/4 ZA OSS']);
    expect(findLens(database, { lens: 'GM', search: true }, 5)).toHaveLength(1);
    expect(findLens(database, { lens: '24-70 G2', search: true })).toEqual([]);
  });

  it('finds as the last word is typed, each name once', () => {
    const names = (lens: string) =>
      findLens(database, { lens, search: true }, 9).map(({ name }) => name);
    expect(names('so')).toHaveLength(4);
    expect(names('sony e 16')).toEqual(['Sony E 16mm f/2.8']);
    expect(names('fe 24-70 z')).toEqual(['Sony FE 24-70mm f/4 ZA OSS']);
    // Only the last may be begun: the others are whole.
    expect(names('so 24-70')).toEqual([]);
    const twice = {
      ...database,
      lenses: [
        ...database.lenses,
        { ...database.lenses[1], mounts: ['Other'] },
      ],
    };
    expect(
      findLens(twice, { lens: 'GM', search: true }, 9).map(({ name }) => name),
    ).toEqual(['Sony FE 24-70mm f/2.8 GM']);
  });

  it('takes a lens by its whole name, whatever the photo was taken at', () => {
    const lens = 'Sony FE 24-70mm f/4 ZA OSS';
    const [found] = findLens(database, {
      camera: 'SONY ILCE-7M3',
      lens,
      focal: 200,
    });
    expect(found.name).toBe(lens);
    expect(
      findLens(database, { lens: 'FE 24-70mm F4 ZA', focal: 200 }),
    ).toEqual([]);
  });

  it('undoes what lensfun’s PTLens model says the lens did, the middle kept', () => {
    const [e16] = database.lenses;
    // On the camera it was measured with: the photo's half diagonal is
    // √(1.5² + 1) of the database's radius.
    const profile = lensProfileFor(e16, { focal: 16, crop: 1.534 });
    expect(profile).not.toBeNull();
    if (!profile) return;
    const [a, b, c] = [0.01701, -0.02563, -0.0052];
    const d = 1 - a - b - c;
    const k = Math.hypot(1.5, 1);
    for (const r of [0.1, 0.5, 1]) {
      // lensfun: an undistorted point ρ (its middle scaled by d) is drawn at
      // ρ·(aρ³ + bρ² + cρ + d); ours puts the middle at d·ρ.
      const rho = (r * k) / d;
      const drawn = rho * (a * rho ** 3 + b * rho ** 2 + c * rho + d);
      expect(r * profileStretch(profile, r)).toBeCloseTo(drawn / k, 9);
    }
    expect(profileStretch(profile, 0)).toBe(1);
    // Half of it: halfway to none.
    expect(profileStretch(profile, 1, 0.5) - 1).toBeCloseTo(
      (profileStretch(profile, 1) - 1) / 2,
      9,
    );
  });

  it('puts the calibration on a camera with another sensor', () => {
    const [e16] = database.lenses;
    const own = lensProfileFor(e16, { focal: 16, crop: 1.534 });
    // On a full frame, the photo's corner is 1.534 times as far out.
    const full = lensProfileFor(e16, { focal: 16, crop: 1 });
    if (!own || !full) throw new Error('No profile.');
    expect(profileStretch(full, 1 / 1.534)).toBeCloseTo(
      profileStretch(own, 1),
      9,
    );
    expect(profileLift(full, 1 / 1.534)).toBeCloseTo(profileLift(own, 1), 9);
  });

  it('lifts the vignetting the lens measured, as far away as it was measured', () => {
    const [e16] = database.lenses;
    const open = lensProfileFor(e16, { focal: 16, aperture: 2.8, crop: 1.534 });
    if (!open) throw new Error('No profile.');
    // The corner is the calibration's half diagonal: 1 / (1 + k1 + k2 + k3),
    // at 1000 m, not 0.25.
    expect(profileLift(open, 1)).toBeCloseTo(
      1 / (1 - 1.9875 + 1.9757 - 0.8192),
      6,
    );
    expect(profileLift(open, 0)).toBe(1);
    // Between apertures: between their vignetting.
    const between = lensProfileFor(e16, {
      focal: 16,
      aperture: 4,
      crop: 1.534,
    });
    const stopped = lensProfileFor(e16, {
      focal: 16,
      aperture: 5.6,
      crop: 1.534,
    });
    if (!between || !stopped) throw new Error('No profile.');
    const lift = profileLift(between, 1);
    expect(lift).toBeLessThan(profileLift(open, 1));
    expect(lift).toBeGreaterThan(profileLift(stopped, 1));
  });

  it('moves red and blue as the lens spread them', () => {
    const [e16] = database.lenses;
    const profile = lensProfileFor(e16, { focal: 16, crop: 1.534 });
    if (!profile) throw new Error('No profile.');
    const k = Math.hypot(1.5, 1);
    const { red, blue } = profileFringes(profile, 1);
    expect(red).toBeCloseTo(1.0010272 - 0.0003027 * k * k, 9);
    expect(blue).toBeCloseTo(0.9993952 + 0.0003454 * k * k, 9);
  });

  it('goes between focal lengths, and keeps to the nearest beyond them', () => {
    const zoom = database.lenses[1];
    const at = (focal: number) => {
      const profile = lensProfileFor(zoom, { focal, crop: 1 });
      if (!profile) throw new Error('No profile.');
      return profileStretch(profile, 1);
    };
    expect(at(24)).toBeLessThan(1);
    expect(at(70)).toBeGreaterThan(1);
    expect(at(47)).toBeGreaterThan(at(24));
    expect(at(47)).toBeLessThan(at(70));
    expect(at(16)).toBe(at(24));
  });

  it('keeps a profile as numbers, or nothing', () => {
    const [e16] = database.lenses;
    const profile = lensProfileFor(e16, { focal: 16, crop: 1.534 });
    expect(normalizeLensProfile(JSON.parse(JSON.stringify(profile)))).toEqual(
      normalizeLensProfile(profile),
    );
    expect(normalizeLensProfile({ name: 'x', distortion: [1] })).toBeNull();
    expect(normalizeLensProfile(null)).toBeNull();
  });
});
