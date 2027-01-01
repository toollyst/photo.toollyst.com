/*
 * Adobe's lens profiles (.lcp files), read: what Lens Profile Creator
 * measured of one camera and lens, at focal lengths and apertures, as its
 * document "Adobe Camera Model" (version 1.0, 2010) describes. Brought into
 * the units of the lens database (`lens-database.ts`), so a lens is found
 * and put on a photo as lensfun's are. Pure.
 *
 * Adobe counts in the lens's focal length, said as a share of the
 * picture's longer side: k1–k3 bend along the radius, k4 and k5 across it
 * (a lens not quite straight on its camera), and a fisheye's picture is
 * f·(θ + k1·θ³ + k2·θ⁵) from its middle, θ the angle the light came at.
 */

import { parseXml, textOf, type XmlElement } from '../svg/import/xml';
import type {
  LensBend,
  LensCamera,
  LensDatabase,
  LensEntry,
  LensFalloff,
  LensFringes,
} from './lens-database';

/** Half the diagonal of a full frame, mm. */
const HALF_DIAGONAL = 21.633;

const ownName = (name: string) => name.slice(name.indexOf(':') + 1);

/** What an XMP element says: its values, as attributes or elements, and the elements that hold more. */
type Said = {
  text: (name: string) => string;
  number: (name: string) => number | undefined;
  inside: (name: string) => Said | null;
};

function said(element: XmlElement): Said {
  const texts = new Map<string, string>();
  const holders = new Map<string, XmlElement>();
  const take = (from: XmlElement) => {
    for (const [name, value] of Object.entries(from.attrs)) {
      texts.set(ownName(name), value.trim());
    }
    for (const child of from.children) {
      if (typeof child === 'string') continue;
      if (child.name === 'Description') take(child);
      else {
        holders.set(child.name, child);
        texts.set(child.name, textOf(child).trim());
      }
    }
  };
  take(element);
  const text = (name: string) => texts.get(name) ?? '';
  return {
    text,
    number: (name) => {
      const value = Number(text(name) || Number.NaN);
      return Number.isFinite(value) ? value : undefined;
    },
    inside: (name) => {
      const held = holders.get(name);
      return held ? said(held) : null;
    },
  };
}

/** The profiles in a file, wherever they are in it. */
function profilesIn(element: XmlElement): XmlElement[] {
  const inside = element.children.filter(
    (child): child is XmlElement => typeof child !== 'string',
  );
  if (element.name === 'CameraProfiles') {
    return inside.flatMap((list) =>
      list.children.filter(
        (child): child is XmlElement =>
          typeof child !== 'string' && child.name === 'li',
      ),
    );
  }
  return inside.flatMap(profilesIn);
}

/** The picture a profile was measured from. */
type Measured = {
  /** mm. */
  focal: number;
  /** Its longer side over its shorter. */
  aspect: number;
  crop: number;
  /** It lay as its sensor does: where its middle is can be told. */
  lying: boolean;
};

const ofEven = (k: readonly number[], f: number) =>
  // Each of r², r⁴ and r⁶, with the terms between them nothing.
  k.flatMap((value, i) => [0, value / f ** (2 * i + 2)]);

/** A model's focal length in half shorter sides (`toHalf` of the longer), by its own or the photo's. */
function focalOf(model: Said, { focal, aspect, crop }: Measured): number {
  const across =
    model.number('FocalLengthX') ??
    (focal * crop * Math.hypot(aspect, 1)) / (2 * HALF_DIAGONAL * aspect);
  return across * 2 * aspect;
}

/** How far from the picture's middle a model's is, in half shorter sides. */
function middleOf(model: Said, { aspect }: Measured): [number, number] {
  const across = ((model.number('ImageXCenter') ?? 0.5) - 0.5) * 2 * aspect;
  // A share of the height; the document says of the longer side: whichever is nearer the middle.
  const y = model.number('ImageYCenter') ?? 0.5;
  const [own, long] = [(y - 0.5) * 2, y * aspect * 2 - 1];
  return [across, Math.abs(own) <= Math.abs(long) ? own : long];
}

const ks = (model: Said, name: string, count: number) =>
  Array.from({ length: count }, (_, i) => model.number(`${name}${i + 1}`) ?? 0);

function bendOf(
  model: Said,
  isFisheye: boolean,
  at: Measured,
): LensBend | null {
  const f = focalOf(model, at);
  if (!(f > 0)) return null;
  const [k1, k2, k3] = ks(model, 'RadialDistortParam', 3);
  const middle = at.lying ? middleOf(model, at) : ([0, 0] as const);
  const [down, across] = at.lying
    ? ks(model, 'TangentialDistortParam', 2)
    : [0, 0];
  return {
    focal: at.focal,
    terms: isFisheye ? [0, 0, 0, 0] : ofEven([k1, k2, k3], f),
    ...(middle.some((n) => Math.abs(n) > 1e-6)
      ? { middle: [...middle] as [number, number] }
      : {}),
    ...(!isFisheye && (down || across)
      ? { lean: [across / f, down / f] as [number, number] }
      : {}),
    ...(isFisheye ? { fisheye: [f, k1, k2] as [number, number, number] } : {}),
  };
}

function fringesOf(model: Said, at: Measured): LensFringes | null {
  const [red, blue] = ['ChromaticRedGreenModel', 'ChromaticBlueGreenModel'].map(
    (name) => {
      const own = model.inside(name);
      const f = own ? focalOf(own, at) : 0;
      if (!own || !(f > 0)) return null;
      const scale = own.number('ScaleFactor') ?? 1;
      const k = ofEven(ks(own, 'RadialDistortParam', 3), f);
      return [scale, ...k.map((value) => value * scale)];
    },
  );
  return red && blue ? { focal: at.focal, red, blue } : null;
}

function falloffOf(
  model: Said,
  at: Measured,
  aperture: number,
  distance: number,
): LensFalloff | null {
  const own = model.inside('VignetteModel');
  if (!own || !(aperture > 0)) return null;
  // In half diagonals, as the database has it.
  const f = focalOf(own, at) / Math.hypot(at.aspect, 1);
  if (!(f > 0)) return null;
  const [a1, a2, a3] = ks(own, 'VignetteModelParam', 3);
  return {
    focal: at.focal,
    aperture,
    distance,
    terms: [a1 / f ** 2, a2 / f ** 4, a3 / f ** 6],
  };
}

/** Of what was measured at one focal length, what was farthest away and nearest f/8: a photo says neither how far it was, nor does it change much. */
function oneOfEachFocal<T extends { focal: number }>(
  measured: readonly { of: T; distance: number; aperture: number }[],
): T[] {
  const best = new Map<number, (typeof measured)[number]>();
  const far = ({ aperture }: { aperture: number }) =>
    Math.abs(Math.log2((aperture || 8) / 8));
  for (const each of measured) {
    const kept = best.get(each.of.focal);
    if (
      !kept ||
      each.distance > kept.distance ||
      (each.distance === kept.distance && far(each) < far(kept))
    ) {
      best.set(each.of.focal, each);
    }
  }
  return [...best.values()]
    .map(({ of }) => of)
    .sort((a, b) => a.focal - b.focal);
}

const unique = (names: readonly string[]) => [
  ...new Set(names.filter(Boolean)),
];

/** What is measured of a lens on a camera in a file, its profiles together. */
function lensOf(profiles: readonly Said[]): {
  camera: LensCamera | null;
  lens: LensEntry;
} | null {
  const [first] = profiles;
  const crop = first.number('SensorFormatFactor') ?? 0;
  const size = [
    first.number('ImageWidth') ?? 3,
    first.number('ImageLength') ?? 2,
  ];
  const aspect = Math.max(...size) / (Math.min(...size) || 1);
  const bends: { of: LensBend; distance: number; aperture: number }[] = [];
  const fringes: { of: LensFringes; distance: number; aperture: number }[] = [];
  const falloffs: LensFalloff[] = [];
  for (const profile of profiles) {
    const fisheye = profile.inside('FisheyeModel');
    const model = fisheye ?? profile.inside('PerspectiveModel');
    const focal =
      profile.number('FocalLength') ??
      Number(profile.text('Lens').match(/([\d.]+)\s*mm/i)?.[1] ?? 0);
    if (!model || !(focal > 0)) continue;
    const at: Measured = {
      focal,
      aspect,
      crop: crop || 1,
      lying: size[0] >= size[1],
    };
    const apex = profile.number('ApertureValue');
    const aperture = apex === undefined ? 0 : 2 ** (apex / 2);
    const distance = profile.number('FocusDistance') ?? 1000;
    // Some have only their vignetting measured.
    const bend =
      model.number('RadialDistortParam1') === undefined
        ? null
        : bendOf(model, !!fisheye, at);
    if (bend) bends.push({ of: bend, distance, aperture });
    const color = fringesOf(model, at);
    if (color) fringes.push({ of: color, distance, aperture });
    const falloff = falloffOf(model, at, aperture, distance);
    if (falloff) falloffs.push(falloff);
  }
  if (!bends.length && !fringes.length && !falloffs.length) return null;
  const maker = first.text('Make');
  const models = unique([first.text('LensPrettyName'), first.text('Lens')]);
  const cameras = unique([
    first.text('Model'),
    first.text('CameraPrettyName'),
    first.text('UniqueCameraModel'),
  ]);
  // One with no lens named is the camera's own, and is found by the camera.
  const mount = first.text('Lens') ? '' : `own:${maker} ${cameras[0] ?? ''}`;
  return {
    camera:
      (crop > 0 || mount) && cameras.length
        ? { maker, models: cameras, mount, crop: crop || 1 }
        : null,
    lens: {
      maker: models.length ? '' : maker,
      models: models.length ? models : cameras.slice(0, 1),
      mounts: mount ? [mount] : [],
      crop: crop || 1,
      aspect,
      distortion: oneOfEachFocal(bends),
      fringes: oneOfEachFocal(fringes),
      vignetting: falloffs,
      ...(crop > 0 ? {} : { anySensor: true as const }),
      ...(/^true$/i.test(first.text('CameraRawProfile'))
        ? { from: 'raw' as const }
        : { from: 'picture' as const }),
    },
  };
}

/**
 * An .lcp file, read: the camera and the lens it is of (one of each
 * commonly). Throws, in words, when it isn't one.
 */
export function readLcp(text: string): LensDatabase {
  let profiles: Said[];
  try {
    profiles = profilesIn(parseXml(text.replace(/^\uFEFF/, ''))).map(said);
  } catch {
    throw new Error('It isn’t a lens profile.');
  }
  const groups = new Map<string, Said[]>();
  for (const each of profiles) {
    const key = ['Make', 'Model', 'LensPrettyName', 'Lens', 'CameraRawProfile']
      .map((name) => each.text(name))
      .join('\n');
    groups.set(key, [...(groups.get(key) ?? []), each]);
  }
  const found = [...groups.values()].flatMap((group) => lensOf(group) ?? []);
  const lenses = found.flatMap(({ lens }) =>
    lens.models.length ? [lens] : [],
  );
  if (!lenses.length) {
    throw new Error('It has no lens measured in it.');
  }
  return {
    cameras: found.flatMap(({ camera }) => camera ?? []),
    lenses,
  };
}
