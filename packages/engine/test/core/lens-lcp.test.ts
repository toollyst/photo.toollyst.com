import { describe, expect, it } from 'vitest';

import {
  findLens,
  lensProfileFor,
  readLensDatabase,
} from '../../src/core/lens-database';
import { readLcp } from '../../src/core/lens-lcp';
import {
  type LensProfile,
  normalizeLensProfile,
  profileFringes,
  profileLift,
  profilePlace,
} from '../../src/core/lens-profile';
import { NO_LENS } from '../../src/filters/lens';
import { lensPlaces } from '../../src/filters/lens-lines';
import {
  LCP_50,
  LCP_FISHEYE,
  type LcpProfile,
  lcpFile,
} from '../../testing/lcp';

const SIZE = { width: 5616, height: 3744 };
const HALF = Math.hypot(SIZE.width, SIZE.height) / 2;

/** The profile a file's lens has for a photo as it was measured. */
function profileOf(
  profile: LcpProfile,
  shot: Partial<Parameters<typeof lensProfileFor>[1]> = {},
  style?: 'elements' | 'attributes',
): LensProfile {
  const { lenses } = readLcp(lcpFile([profile], style));
  const made = lensProfileFor(lenses[0], {
    focal: profile.focal,
    aperture: profile.aperture,
    crop: profile.crop ?? 1,
    ...shot,
  });
  if (!made) throw new Error('no profile');
  // As it is kept with a photo.
  return normalizeLensProfile(JSON.parse(JSON.stringify(made))) as LensProfile;
}

const PLACES = [
  [2808, 1872],
  [0, 0],
  [5615, 3743],
  [5615, 0],
  [1000, 3000],
  [4200, 400],
];

/** Where Adobe's document says a corrected pixel is read from. */
function byAdobe({ fisheye, model }: LcpProfile, [u, v]: number[]) {
  const f = model.f * SIZE.width;
  const [u0, v0] = [
    (model.middle?.[0] ?? 0.5) * SIZE.width,
    (model.middle?.[1] ?? 0.5) * SIZE.height,
  ];
  const [x, y] = [(u - u0) / f, (v - v0) / f];
  const r = Math.hypot(x, y);
  const [k1 = 0, k2 = 0, k3 = 0] = model.k;
  if (fisheye) {
    const t = Math.atan(r);
    const read = (t + k1 * t ** 3 + k2 * t ** 5) / r;
    return { at: [u0 + x * read * f, v0 + y * read * f], f, u0, v0 };
  }
  const [k4 = 0, k5 = 0] = model.lean ?? [];
  const radial = 1 + k1 * r ** 2 + k2 * r ** 4 + k3 * r ** 6;
  const lean = 2 * (k4 * y + k5 * x);
  return {
    at: [
      u0 + f * (radial * x + lean * x + k5 * r * r),
      v0 + f * (radial * y + lean * y + k4 * r * r),
    ],
    f,
    u0,
    v0,
  };
}

const ours = (profile: LensProfile, [u, v]: number[]) => {
  const [x, y] = profilePlace(
    profile,
    (u - SIZE.width / 2) / HALF,
    (v - SIZE.height / 2) / HALF,
  );
  return [x * HALF + SIZE.width / 2, y * HALF + SIZE.height / 2];
};

const LEANING: LcpProfile = {
  ...LCP_50,
  lens: 'TS-E24mm f/3.5L',
  focal: 24,
  model: {
    ...LCP_50.model,
    f: 0.67,
    middle: [0.51, 0.48],
    k: [-0.04, 0.02, -0.003],
    lean: [0.0021, -0.0014],
  },
};

describe('an .lcp file', () => {
  it.each([
    ['a 50 mm', LCP_50],
    ['a fisheye', LCP_FISHEYE],
    ['a lens that leans', LEANING],
  ])(
    'reads %s where Adobe’s document says, to a hundredth of a pixel',
    (_, profile) => {
      for (const style of ['elements', 'attributes'] as const) {
        const made = profileOf(profile, {}, style);
        for (const place of PLACES) {
          const { at } = byAdobe(profile, place);
          const [x, y] = ours(made, place);
          expect(Math.hypot(x - at[0], y - at[1])).toBeLessThan(0.01);
        }
      }
    },
  );

  it('has its colors and its dark corners as the document says', () => {
    for (const profile of [LCP_50, LCP_FISHEYE]) {
      const made = profileOf(profile);
      const { model } = profile;
      for (const place of PLACES.slice(1)) {
        const { at, u0, v0, f } = byAdobe(profile, place);
        const far = Math.hypot(at[0] - u0, at[1] - v0);
        const color = far / ((model.colorF ?? 0) * SIZE.width);
        const of = ([a0, a1, a2, a3]: number[]) =>
          a0 * (1 + a1 * color ** 2 + a2 * color ** 4 + a3 * color ** 6);
        const { red, blue } = profileFringes(made, far / HALF);
        // In pixels.
        expect(Math.abs(red - of(model.red ?? [])) * far).toBeLessThan(0.01);
        expect(Math.abs(blue - of(model.blue ?? [])) * far).toBeLessThan(0.01);
        const [v1, v2, v3] = model.vignetting ?? [];
        const r = far / f;
        const light = 1 + v1 * r ** 2 + v2 * r ** 4 + v3 * r ** 6;
        expect(profileLift(made, far / HALF) * light).toBeCloseTo(1, 4);
      }
    }
  });

  it('is near what lensfun measured of the same lens', () => {
    // lensfun's own numbers for the Canon EF 50mm f/1.4 USM.
    const database = readLensDatabase(
      `<lensdatabase><lens><maker>Canon</maker><model>Canon EF 50mm f/1.4 USM</model><mount>Canon EF</mount><cropfactor>1</cropfactor><calibration><distortion model="ptlens" focal="50" a="0.00225" b="-0.01104" c="0.00161"/></calibration></lens></lensdatabase>`,
    );
    const theirs = lensProfileFor(database.lenses[0], {
      focal: 50,
      aperture: 11,
      crop: 1,
    }) as LensProfile;
    // Counted from each one's own middle: the sample's is off the picture's.
    const { middle, ...own } = profileOf(LCP_50);
    expect(middle).toBeDefined();
    for (const r of [0.3, 0.6, 0.8]) {
      const [a] = profilePlace(own, r, 0);
      const [b] = profilePlace(theirs, r, 0);
      expect(Math.abs(a - b)).toBeLessThan(0.003);
    }
  });

  it('goes back from where a lens put a place', () => {
    for (const profile of [LCP_50, LCP_FISHEYE, LEANING]) {
      const { from, to } = lensPlaces(SIZE, {
        ...NO_LENS,
        profile: profileOf(profile),
      });
      for (const at of [
        { x: 0.2, y: 0.3 },
        { x: 0.85, y: 0.7 },
        { x: 0.5, y: 0.5 },
      ]) {
        const back = to(from(at));
        expect(Math.hypot(back.x - at.x, back.y - at.y)).toBeLessThan(1e-4);
      }
    }
  });

  it('turns with the camera', () => {
    const lying = profileOf(LEANING);
    const upright = profileOf(LEANING, { turn: 90 });
    // A camera on its side, its picture turned clockwise: what was right is below.
    const [x, y] = profilePlace(lying, 0.5, -0.2);
    const [tx, ty] = profilePlace(upright, 0.2, 0.5);
    expect(tx).toBeCloseTo(-y, 6);
    expect(ty).toBeCloseTo(x, 6);
  });

  it('goes between focal lengths, and its lens does less on a smaller sensor', () => {
    const near: LcpProfile = {
      lens: 'Zoom 20-40mm',
      focal: 20,
      aperture: 4,
      crop: 1,
      model: { f: 0.55, k: [-0.1, 0, 0] },
    };
    const far = { ...near, focal: 40, model: { f: 1.1, k: [0.1, 0, 0] } };
    const { lenses } = readLcp(lcpFile([far, near]));
    expect(lenses).toHaveLength(1);
    const at = (focal: number, crop = 1) =>
      profilePlace(
        lensProfileFor(lenses[0], { focal, crop }) as LensProfile,
        1,
        0,
      )[0];
    expect(at(20)).toBeLessThan(1);
    expect(at(40)).toBeGreaterThan(1);
    expect(at(30)).toBeCloseTo((at(20) + at(40)) / 2, 6);
    expect(1 - at(20, 1.5)).toBeCloseTo((1 - at(20)) / 1.5 ** 2, 4);
  });

  it('is found by its name, what was measured from the like of the photo first', () => {
    const database = readLcp(
      lcpFile([
        { ...LCP_50, raw: true, model: { f: 1.38, k: [-0.2] } },
        LCP_50,
        { ...LCP_50, aperture: 2, raw: true, model: { f: 1.38, k: [-0.2] } },
      ]),
    );
    expect(database.lenses.map(({ from }) => from)).toEqual(['raw', 'picture']);
    const of = (raw: boolean) =>
      findLens(database, { lens: 'EF50mm f/1.4 USM', focal: 50, raw })[0];
    expect(of(true).lens.from).toBe('raw');
    expect(of(false).lens.from).toBe('picture');
    expect(of(true).name).toBe('Canon EF50mm f/1.4 USM');
  });

  it('with no lens named is the camera’s own', () => {
    const database = readLcp(
      lcpFile([
        {
          make: 'GoPro',
          camera: 'HERO12 Black',
          focal: 2.7,
          aperture: 2.5,
          fisheye: true,
          model: { f: 0.45, k: [0.01, 0] },
        },
      ]),
    );
    const [found] = findLens(database, {
      camera: 'GoPro HERO12 Black',
      focal: 2.7,
    });
    expect(found.name).toBe('GoPro HERO12 Black');
  });

  it('says so when it isn’t one, or has nothing in it', () => {
    expect(() => readLcp('not a file')).toThrow('It isn’t a lens profile.');
    expect(() => readLcp('<svg></svg>')).toThrow(
      'It has no lens measured in it.',
    );
    expect(() => readLcp(lcpFile([]))).toThrow(
      'It has no lens measured in it.',
    );
  });

  it('reads two hundred profiles in a moment', () => {
    const text = lcpFile(
      Array.from({ length: 200 }, (_, i) => ({
        ...LCP_50,
        focal: 20 + (i % 20),
        aperture: 1.4 * 1.2 ** Math.floor(i / 20),
      })),
    );
    const start = performance.now();
    expect(readLcp(text).lenses[0].distortion).toHaveLength(20);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
