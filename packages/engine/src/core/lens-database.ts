/*
 * lensfun's lens database (data/db/*.xml, CC BY-SA 3.0, by the lensfun
 * project and its contributors), read: cameras with their crop factors, and
 * lenses with what they were measured to do (distortion, lateral color,
 * vignetting) at their focal lengths and apertures. `findCamera` and
 * `findLens` match what a photo's EXIF says; `lensProfileFor` makes the
 * profile (`lens-profile.ts`) for that camera at that focal length and
 * aperture. Pure.
 *
 * lensfun's conventions: distortion and lateral color are measured with
 * radius 1 at half the shorter side of the calibration's sensor (its crop
 * factor and aspect ratio, 3:2 unless said), vignetting with radius 1 at
 * half its diagonal. PTLens and poly3 are written so the middle is scaled
 * by 1 − a − b − c; that is taken out here, so the profile leaves the
 * middle of the picture where it is.
 */

import { parseXml, textOf, type XmlElement } from '../svg/import/xml';
import type { LensProfile } from './lens-profile';

export type LensCamera = {
  maker: string;
  /** Its model, and its names in other languages. */
  models: string[];
  mount: string;
  crop: number;
};

export type LensBend = {
  focal: number;
  /** r·(1 + d1·r + d2·r² + d3·r³ + …), in the calibration's radius. */
  terms: number[];
  /** As a profile has them (`LensProfile`), in the calibration's radius. */
  middle?: [number, number];
  lean?: [number, number];
  fisheye?: [number, number, number];
};

export type LensFringes = {
  focal: number;
  red: number[];
  blue: number[];
};

export type LensFalloff = {
  focal: number;
  aperture: number;
  distance: number;
  terms: [number, number, number];
};

export type LensEntry = {
  maker: string;
  models: string[];
  mounts: string[];
  /** The calibration's crop factor and aspect ratio (above 1). */
  crop: number;
  aspect: number;
  distortion: LensBend[];
  fringes: LensFringes[];
  vignetting: LensFalloff[];
  /** The same on a sensor of any size, as it was measured with none told. */
  anySensor?: true;
  /** What it was measured from: raw files, or the pictures the camera made, straightened already where it does. */
  from?: 'raw' | 'picture';
};

export type LensDatabase = {
  cameras: LensCamera[];
  lenses: LensEntry[];
};

export const NO_LENS_DATABASE: LensDatabase = { cameras: [], lenses: [] };

const elements = (element: XmlElement, name: string) =>
  element.children.filter(
    (child): child is XmlElement =>
      typeof child !== 'string' && child.name === name,
  );

const first = (element: XmlElement, name: string) => elements(element, name)[0];

const textIn = (element: XmlElement, name: string) => {
  const found = first(element, name);
  return found ? textOf(found).trim() : '';
};

const numberOf = (text: string | undefined, fallback: number) => {
  const value = Number(text);
  return text !== undefined && text !== '' && Number.isFinite(value)
    ? value
    : fallback;
};

/** "4:3" or "1.333" as a ratio above 1; 3:2 when unsaid. */
function aspectOf(text: string): number {
  const [a, b] = text.split(':').map(Number);
  const ratio = b ? a / b : a;
  if (!Number.isFinite(ratio) || ratio <= 0) return 1.5;
  return ratio < 1 ? 1 / ratio : ratio;
}

/** A distortion measurement in the general form, or null for one we can't use. */
function distortionOf(attrs: Record<string, string>): LensBend | null {
  const focal = numberOf(attrs.focal, 0);
  if (focal <= 0) return null;
  const n = (key: string) => numberOf(attrs[key], 0);
  switch (attrs.model) {
    case 'ptlens': {
      const [a, b, c] = [n('a'), n('b'), n('c')];
      const d = 1 - a - b - c;
      if (Math.abs(d) < 1e-6) return null;
      return { focal, terms: [c / d ** 2, b / d ** 3, a / d ** 4, 0] };
    }
    case 'poly3': {
      const k1 = n('k1');
      const d = 1 - k1;
      if (Math.abs(d) < 1e-6) return null;
      return { focal, terms: [0, k1 / d ** 3, 0, 0] };
    }
    case 'poly5':
      return { focal, terms: [0, n('k1'), 0, n('k2')] };
    default:
      return null;
  }
}

function fringesOf(attrs: Record<string, string>): LensFringes | null {
  const focal = numberOf(attrs.focal, 0);
  if (focal <= 0) return null;
  const n = (key: string, fallback = 0) => numberOf(attrs[key], fallback);
  switch (attrs.model) {
    case 'linear':
      return { focal, red: [n('kr', 1), 0, 0], blue: [n('kb', 1), 0, 0] };
    case 'poly3':
      return {
        focal,
        red: [n('vr', 1), n('cr'), n('br')],
        blue: [n('vb', 1), n('cb'), n('bb')],
      };
    default:
      return null;
  }
}

function vignettingOf(attrs: Record<string, string>): LensFalloff | null {
  const focal = numberOf(attrs.focal, 0);
  const aperture = numberOf(attrs.aperture, 0);
  if (focal <= 0 || aperture <= 0 || attrs.model !== 'pa') return null;
  const n = (key: string) => numberOf(attrs[key], 0);
  return {
    focal,
    aperture,
    distance: numberOf(attrs.distance, 1000),
    terms: [n('k1'), n('k2'), n('k3')],
  };
}

/** One of lensfun's database files, read. Throws when it isn't XML. */
export function readLensDatabase(xml: string): LensDatabase {
  const top = parseXml(xml);
  const root = top.name === 'lensdatabase' ? top : first(top, 'lensdatabase');
  if (!root) return NO_LENS_DATABASE;
  const names = (element: XmlElement) =>
    elements(element, 'model')
      .map((model) => textOf(model).trim())
      .filter(Boolean);
  const cameras = elements(root, 'camera').flatMap((camera) => {
    const crop = numberOf(textIn(camera, 'cropfactor'), 0);
    const models = names(camera);
    return crop > 0 && models.length
      ? [
          {
            maker: textIn(camera, 'maker'),
            models,
            mount: textIn(camera, 'mount'),
            crop,
          },
        ]
      : [];
  });
  const lenses = elements(root, 'lens').flatMap((lens) => {
    const models = names(lens);
    const crop = numberOf(textIn(lens, 'cropfactor'), 0);
    if (!models.length || crop <= 0) return [];
    const measured = elements(lens, 'calibration').flatMap((calibration) =>
      calibration.children.filter(
        (child): child is XmlElement => typeof child !== 'string',
      ),
    );
    const of = <T>(name: string, read: (a: Record<string, string>) => T) =>
      measured
        .filter((each) => each.name === name)
        .map((each) => read(each.attrs))
        .filter((each): each is NonNullable<T> => !!each);
    const entry: LensEntry = {
      maker: textIn(lens, 'maker'),
      models,
      mounts: elements(lens, 'mount').map((mount) => textOf(mount).trim()),
      crop,
      aspect: aspectOf(textIn(lens, 'aspect-ratio')),
      distortion: of('distortion', distortionOf).sort(
        (a, b) => a.focal - b.focal,
      ),
      fringes: of('tca', fringesOf).sort((a, b) => a.focal - b.focal),
      vignetting: of('vignetting', vignettingOf),
    };
    return entry.distortion.length ||
      entry.fringes.length ||
      entry.vignetting.length
      ? [entry]
      : [];
  });
  return { cameras, lenses };
}

/** Several files' cameras and lenses together. */
export const joinLensDatabases = (
  databases: readonly LensDatabase[],
): LensDatabase => ({
  cameras: databases.flatMap((each) => each.cameras),
  lenses: databases.flatMap((each) => each.lenses),
});

// Matching names as cameras write them to the database's.

/**
 * A name's words for matching: lower case, letters apart from digits, "mm"
 * and the f of an f-number dropped ("FE 24-70mm F2.8 GM" and "FE 24-70mm
 * f/2.8 GM" are the same words).
 */
export function nameWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\d)\s*mm\b/g, '$1')
    .replace(/\bf\s*\/?\s*(?=\d)/g, ' ')
    .replace(/\b1:(?=\d)/g, ' ')
    .replace(/([a-z])(?=\d)/g, '$1 ')
    .replace(/(\d)(?=[a-z])/g, '$1 ')
    .split(/[^a-z0-9.]+/)
    .map((word) => word.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);
}

const isNumber = (word: string) => /^\d/.test(word);

/** How alike two names' words are, 0–1 (Dice), shared words counted once each. */
function likeness(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const left = [...b];
  let shared = 0;
  for (const word of a) {
    const at = left.indexOf(word);
    if (at >= 0) {
      shared++;
      left.splice(at, 1);
    }
  }
  return (2 * shared) / (a.length + b.length);
}

/** Whether each number `some` says is among `all`'s. */
const numbersIn = (some: readonly string[], all: readonly string[]) =>
  some.filter(isNumber).every((word) => all.includes(word));

/**
 * The database's camera for EXIF's make and model (`camera`, as the file's
 * metadata writes it: "SONY ILCE-7M3"); null when none is close.
 */
export function findCamera(
  database: LensDatabase,
  camera: string,
): LensCamera | null {
  const words = nameWords(camera);
  let best: LensCamera | null = null;
  let most = 0.75;
  for (const each of database.cameras) {
    for (const model of each.models) {
      const own = nameWords(`${each.maker} ${model}`);
      // A model's numbers are its name: a 7 III is not a 7 IV.
      if (!numbersIn(own, words) || !numbersIn(words, own)) continue;
      const score = Math.max(
        likeness(words, own),
        likeness(words, nameWords(model)),
      );
      if (score > most) {
        most = score;
        best = each;
      }
    }
  }
  return best;
}

/** The focal lengths a lens covers: from its name, or else what was measured. */
function focalRange(lens: LensEntry): [number, number] | null {
  for (const model of lens.models) {
    const range = model.match(
      /(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*mm/i,
    );
    if (range) {
      const low = Number(range[1]);
      return [low, Number(range[2] ?? low)];
    }
  }
  const focals = [...lens.distortion, ...lens.fringes, ...lens.vignetting].map(
    (each) => each.focal,
  );
  return focals.length ? [Math.min(...focals), Math.max(...focals)] : null;
}

/** What a photo says to find its lens by. */
export type LensQuery = {
  /** Make and model, as the file's metadata writes them. */
  camera?: string;
  /** The lens, as the file names it (or as a person types it). */
  lens?: string;
  /** mm, as taken. */
  focal?: number;
  /**
   * A search: every lens whose name (with its maker) has all of the words
   * typed ("Distagon", "24-70 GM"), the last of them maybe only begun
   * ("sig"), not only one named as a whole.
   */
  search?: boolean;
  /** Whether the photo is a raw file: of two of a lens, what was measured from its like. */
  raw?: boolean;
};

/** A lens found, and how well its name matched: 0–1, 2 when it was named as it is here. */
export type FoundLens = { lens: LensEntry; name: string; score: number };

/** A lens's name as people say it: maker and model. */
export const lensName = (lens: LensEntry) =>
  lens.models[0].toLowerCase().startsWith(lens.maker.toLowerCase())
    ? lens.models[0]
    : `${lens.maker} ${lens.models[0]}`.trim();

/** Whether a name has every word of a search, the last as far as it is typed. */
const hasWords = (words: readonly string[], name: readonly string[]) =>
  words.every((word, i) =>
    i < words.length - 1
      ? name.includes(word)
      : name.some((own) => own.startsWith(word)),
  );

/** The first of each name: a lens is measured for more than one mount or sensor. */
function oneOfEach(found: readonly FoundLens[]): FoundLens[] {
  const names = new Set<string>();
  return found.filter(({ name }) => !names.has(name) && names.add(name));
}

/**
 * The lenses whose name is like the query's, best first, each name once:
 * those covering its focal length, whose numbers (focal lengths, f-number)
 * are all in the name it was given; one named as the database names it is
 * that lens, whatever it was taken at. With no lens named, a fixed lens on
 * the camera (a compact's own, on the camera's mount). `most` at most.
 */
export function findLens(
  database: LensDatabase,
  query: LensQuery,
  most = 1,
): FoundLens[] {
  const camera = query.camera ? findCamera(database, query.camera) : null;
  const inRange = (lens: LensEntry) => {
    if (!query.focal) return true;
    const range = focalRange(lens);
    return (
      !range ||
      (query.focal >= range[0] * 0.98 && query.focal <= range[1] * 1.02)
    );
  };
  if (!query.lens?.trim()) {
    if (!camera) return [];
    return database.lenses
      .filter(
        (lens) =>
          lens.mounts.includes(camera.mount) &&
          camera.mount.toLowerCase() !== 'generic' &&
          inRange(lens),
      )
      .slice(0, most)
      .map((lens) => ({ lens, name: lensName(lens), score: 1 }));
  }
  const whole = query.lens.trim();
  const maker = camera?.maker ?? query.camera?.split(/\s+/)[0] ?? '';
  const words = nameWords(query.lens);
  const found: FoundLens[] = [];
  for (const lens of database.lenses) {
    const name = lensName(lens);
    if (name === whole) {
      found.push({ lens, name, score: 2 });
      continue;
    }
    if (!inRange(lens)) continue;
    let score = 0;
    for (const model of lens.models) {
      const own = nameWords(model);
      // With its maker, as EXIF often leaves it out of the lens's name.
      const withMaker = nameWords(`${lens.maker} ${model}`);
      if (query.search) {
        if (hasWords(words, withMaker)) {
          score = Math.max(score, 0.6, likeness(words, withMaker));
        }
        continue;
      }
      if (!numbersIn(own, words)) continue;
      score = Math.max(
        score,
        likeness(words, own),
        likeness([...nameWords(maker), ...words], withMaker),
      );
    }
    if (score >= 0.6) found.push({ lens, name, score });
  }
  // A lens made for a smaller sensor than the camera's is a poor match.
  const fits = (lens: LensEntry) =>
    (!camera || lens.crop <= camera.crop * 1.05 ? 1 : 0) +
    (query.raw !== undefined && lens.from
      ? (lens.from === 'raw') === query.raw
        ? 2
        : 0
      : 0);
  return oneOfEach(
    found.sort((a, b) => b.score - a.score || fits(b.lens) - fits(a.lens)),
  ).slice(0, most);
}

// Interpolating what was measured, and putting it on the photo.

/** Along focal lengths: between the two either side, or the nearest. */
function alongFocal<T extends { focal: number }>(
  measured: readonly T[],
  focal: number,
  mix: (a: T, b: T, t: number) => T,
): T | null {
  if (!measured.length) return null;
  const after = measured.findIndex((each) => each.focal >= focal);
  if (after < 0) return measured[measured.length - 1];
  if (after === 0) return measured[0];
  const a = measured[after - 1];
  const b = measured[after];
  return mix(a, b, (focal - a.focal) / (b.focal - a.focal || 1));
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Between two lists of numbers, one with fewer having none of the rest. */
const mixed = <N extends number[]>(a: N, b: N, t: number) =>
  Array.from({ length: Math.max(a.length, b.length) }, (_, i) =>
    lerp(a[i] ?? 0, b[i] ?? 0, t),
  ) as N;

/** What only some lenses do, between two focal lengths; undefined where neither does. */
const mixedOwn = <N extends number[]>(a?: N, b?: N, t = 0): N | undefined =>
  a || b
    ? mixed(
        a ?? ((b as N).map(() => 0) as N),
        b ?? ((a as N).map(() => 0) as N),
        t,
      )
    : undefined;

/** One profile bends as a fisheye and the next doesn't: no lens is both. */
const mixedFisheye = (a: LensBend, b: LensBend, t: number) =>
  a.fisheye && b.fisheye
    ? mixed(a.fisheye, b.fisheye, t)
    : (a.fisheye ?? b.fisheye);

/**
 * Vignetting at a focal length and aperture: as far away as was measured
 * (the photo doesn't say how far), weighted by nearness in focal length
 * (as a share) and stops.
 */
function vignettingAt(
  measured: readonly LensFalloff[],
  focal: number,
  aperture: number,
): [number, number, number] | null {
  if (!measured.length) return null;
  const far = new Map<string, LensFalloff>();
  for (const each of measured) {
    const key = `${each.focal}/${each.aperture}`;
    const kept = far.get(key);
    if (!kept || each.distance > kept.distance) far.set(key, each);
  }
  const total = [0, 0, 0];
  let weights = 0;
  for (const each of far.values()) {
    const apart = Math.hypot(
      4 * Math.log(each.focal / focal),
      Math.log2(each.aperture / aperture),
    );
    if (apart < 1e-6) return [...each.terms];
    const weight = 1 / apart ** 4;
    weights += weight;
    for (let i = 0; i < 3; i++) total[i] += weight * each.terms[i];
  }
  return total.map((value) => value / weights) as [number, number, number];
}

/** What a lens did on a camera, at what the photo was taken with. */
export type LensShot = {
  /** mm. */
  focal: number;
  /** The f-number; f/5.6 when the photo doesn't say. */
  aperture?: number;
  /** The camera's crop factor (1 for a full frame). */
  crop: number;
  /** How far the photo is turned from how its sensor lay, degrees clockwise. */
  turn?: 0 | 90 | 180 | 270;
};

/** A place or a way on the sensor, as the photo turned upright has it. */
export const turned = (
  [x, y]: readonly [number, number],
  turn: LensShot['turn'] = 0,
): [number, number] =>
  turn === 90
    ? [-y, x]
    : turn === 180
      ? [-x, -y]
      : turn === 270
        ? [y, -x]
        : [x, y];

/**
 * The profile of `lens` for a photo taken at `shot`, its radii in the
 * photo's half diagonals (the photo is the whole sensor). Null when the
 * lens has nothing measured.
 */
export function lensProfileFor(
  lens: LensEntry,
  shot: LensShot,
): LensProfile | null {
  const focal = shot.focal > 0 ? shot.focal : (focalRange(lens)?.[0] ?? 0);
  const crop = shot.crop > 0 ? shot.crop : 1;
  // The photo's half diagonal in the calibration's units.
  const toDiagonal = lens.anySensor ? 1 : lens.crop / crop;
  const toShortSide = toDiagonal * Math.hypot(lens.aspect, 1);
  const distortion = alongFocal(lens.distortion, focal, (a, b, t) => ({
    focal,
    terms: mixed(a.terms, b.terms, t),
    middle: mixedOwn(a.middle, b.middle, t),
    lean: mixedOwn(a.lean, b.lean, t),
    fisheye: mixedFisheye(a, b, t),
  }));
  const fringes = alongFocal(lens.fringes, focal, (a, b, t) => ({
    focal,
    red: mixed(a.red, b.red, t),
    blue: mixed(a.blue, b.blue, t),
  }));
  const vignetting = vignettingAt(lens.vignetting, focal, shot.aperture ?? 5.6);
  if (!distortion && !fringes && !vignetting) return null;
  const k = toShortSide;
  const { middle, lean, fisheye } = distortion ?? {};
  const color = (terms: readonly number[]) =>
    terms.map((value, i) => value * k ** i);
  const v = vignetting ?? [0, 0, 0];
  const kv = toDiagonal * toDiagonal;
  return {
    name: lensName(lens),
    distortion: (distortion?.terms ?? [0, 0, 0, 0]).map(
      (value, i) => value * k ** (i + 1),
    ),
    red: fringes ? color(fringes.red) : [1, 0, 0],
    blue: fringes ? color(fringes.blue) : [1, 0, 0],
    vignetting: [v[0] * kv, v[1] * kv ** 2, v[2] * kv ** 3],
    ...(middle
      ? { middle: turned([middle[0] / k, middle[1] / k], shot.turn) }
      : {}),
    ...(lean ? { lean: turned([lean[0] * k, lean[1] * k], shot.turn) } : {}),
    ...(fisheye
      ? {
          fisheye: [fisheye[0] / k, fisheye[1], fisheye[2]] as [
            number,
            number,
            number,
          ],
        }
      : {}),
  };
}

/**
 * A camera's crop factor: the database's, or else from the 35 mm focal
 * length its file says; 1 when nothing says.
 */
export function cropOf(
  camera: LensCamera | null,
  focal?: number,
  focal35?: number,
): number {
  if (camera) return camera.crop;
  if (focal && focal35) return focal35 / focal;
  return 1;
}
