import type { FileMetadata } from '@photo/doc';
import {
  cropOf,
  type FoundLens,
  findCamera,
  findLens,
  fitLens,
  joinLensDatabases,
  LENS_FILES,
  type LensDatabase,
  type LensDoing,
  type LensMeasured,
  type LensProfile,
  lensFilesFor,
  lensProfileFor,
} from '@photo/engine';

/*
 * A photo's lens by what its file says (camera, lens, focal length,
 * aperture), or by the lens a person names: among the lenses a person
 * added, then in lensfun's database, the files of the camera's and lens's
 * makers first and all of them when those don't have it.
 */

/** A lens found for a photo, its profile at how the photo was taken. */
export type FoundProfile = {
  profile: LensProfile;
  /** The lens and the camera, as the database names them. */
  lens: string;
  camera: string | null;
};

/** Why no profile was found. */
export type ProfileProblem =
  /** The database didn't load. */
  | 'offline'
  /** The file says no lens and no camera with its own lens, and none was named. */
  | 'unknown-lens'
  /** The database has no such lens (at that focal length). */
  | 'not-found';

/** What a photo says to find its lens by. */
export type PhotoTaken = {
  file: FileMetadata | null;
  raw: boolean;
  /** What of its lens the camera undid in it already; null when it can't be told. */
  done: LensDoing[] | null;
  /** What of it the camera undid in a RAW's own numbers already. */
  inRaw?: LensDoing[];
  /** What a RAW's own file tells of its lens, on the photo as it stands; null or none when it tells nothing. */
  told?: Omit<LensMeasured, 'name'> | null;
  turn: 0 | 90 | 180 | 270;
};

/** Where lenses are looked for: those a person added, and the files of lensfun's. */
export type LensPlaces = {
  own: LensDatabase;
  files: (of: readonly string[]) => Promise<LensDatabase>;
};

/** The database files that may have this text's makers, then all of them. */
async function lookIn<T>(
  { files }: LensPlaces,
  text: string,
  find: (database: LensDatabase) => T | null,
): Promise<T | null> {
  const first = lensFilesFor(text);
  // Those files not there (the rest may be): looked for in all.
  const found = await files(first).then(find, () => null);
  if (found) return found;
  const rest = LENS_FILES.filter((file) => !first.includes(file));
  return find(await files([...first, ...rest]));
}

/** As good as the name the file says: no other can be nearer. */
const SURE = 0.999;

/** As far as a profile may be from what the file tells, in half diagonals: a few pixels of the largest photo. */
const NEAR = 0.002;

/**
 * What was found (or why nothing was) with what the photo's own file tells
 * of the lens in its place: the camera's own, at just the focal length and
 * the distance it was taken at. The rest stays the database's.
 */
function withTold(
  found: FoundProfile | ProfileProblem,
  { told, file, inRaw }: PhotoTaken,
): FoundProfile | ProfileProblem {
  const fitted = told && fitLens({ name: '', ...told });
  if (!fitted) return found;
  const { profile, missed } = fitted;
  const isBent = !!(told.bend || told.lean) && missed.bend < NEAR;
  const isFringed = !!(told.red || told.blue) && missed.fringes < NEAR;
  const by: LensDoing[] = [
    ...(isBent ? (['distortion'] as const) : []),
    ...(isFringed ? (['fringes'] as const) : []),
    ...(told.light ? (['vignetting'] as const) : []),
  ];
  if (!by.length) return found;
  const from = typeof found === 'string' ? null : found;
  const other: LensProfile = from?.profile ?? {
    name: '',
    distortion: [0, 0, 0, 0],
    red: [1, 0, 0],
    blue: [1, 0, 0],
    vignetting: [0, 0, 0],
    ...(inRaw?.length ? { done: inRaw } : {}),
  };
  const { lean, fisheye, middle, ...rest } = other;
  const lens = from?.lens ?? file?.lens ?? file?.camera ?? '';
  return {
    lens,
    camera: from?.camera ?? file?.camera ?? null,
    profile: {
      ...rest,
      name: lens,
      ...(isBent
        ? {
            distortion: profile.distortion,
            ...(profile.middle ? { middle: profile.middle } : {}),
            ...(profile.lean ? { lean: profile.lean } : {}),
          }
        : {
            ...(middle ? { middle } : {}),
            ...(lean ? { lean } : {}),
            ...(fisheye ? { fisheye } : {}),
          }),
      ...(isFringed ? { red: profile.red, blue: profile.blue } : {}),
      ...(told.light ? { vignetting: profile.vignetting } : {}),
      told: by,
    },
  };
}

/**
 * The profile of the photo's lens (`named` in place of what its file says,
 * when given), at its focal length and aperture on its camera. What the
 * camera undid already is left alone in it (`LensProfile.done`), unless it
 * was measured from pictures it had: that is what was left. What a RAW
 * tells of its lens itself is before the database's, and is there without
 * it; a lens a person added or named is as they have it.
 */
export async function findProfile(
  taken: PhotoTaken,
  places: LensPlaces,
  named?: string,
): Promise<FoundProfile | ProfileProblem> {
  const { file, raw, turn } = taken;
  const done = raw ? taken.inRaw : taken.done;
  const orTold = (found: FoundProfile | ProfileProblem) =>
    named?.trim() ? found : withTold(found, taken);
  const camera = file?.camera ?? '';
  const lens = named?.trim() || file?.lens || '';
  if (!lens && !camera) return orTold('unknown-lens');
  const text = `${camera} ${lens}`;
  const query = { camera, lens, focal: file?.focalLength, raw };
  const made = (
    best: FoundLens | undefined,
    database: LensDatabase,
  ): FoundProfile | null => {
    if (!best) return null;
    const body = camera ? findCamera(database, camera) : null;
    const profile = lensProfileFor(best.lens, {
      focal: file?.focalLength ?? 0,
      aperture: file?.aperture,
      // A lens named for a photo whose file says nothing: on the sensor it was measured on.
      crop: file
        ? cropOf(body, file.focalLength, file.focal35)
        : best.lens.crop,
      turn,
    });
    if (!profile) return null;
    const isLeft = !raw && best.lens.from === 'picture';
    return {
      profile: {
        ...profile,
        ...(!isLeft && done?.length ? { done } : {}),
      },
      lens: best.name,
      camera: body
        ? body.maker && !body.models[0].startsWith(body.maker)
          ? `${body.maker} ${body.models[0]}`
          : body.models[0]
        : null,
    };
  };
  const [own] = findLens(places.own, query);
  /** With lensfun's cameras, when it is here: a lens may have been measured on another. */
  const ofOwn = async () => {
    const cameras = await places
      .files(lensFilesFor(camera))
      .catch(() => ({ cameras: [], lenses: [] }));
    return made(own, joinLensDatabases([places.own, cameras]));
  };
  if (own && own.score >= SURE) {
    const found = await ofOwn();
    if (found) return found;
  }
  try {
    let score = 0;
    const found = await lookIn(places, text, (database) => {
      const [best] = findLens(database, query);
      score = best?.score ?? 0;
      return made(best, database);
    });
    if (own && (!found || own.score >= score)) {
      const mine = await ofOwn();
      if (mine) return mine;
    }
    return orTold(found ?? (lens ? 'not-found' : 'unknown-lens'));
  } catch {
    return (own && (await ofOwn())) || orTold('offline');
  }
}

/** Lenses whose names are like `words` (or the photo's lens), best first, a person's own before the rest. */
export async function searchLenses(
  { file, raw }: Pick<PhotoTaken, 'file' | 'raw'>,
  places: LensPlaces,
  words: string,
  most: number,
): Promise<string[]> {
  const lens = words.trim() || file?.lens || '';
  if (!lens) return [];
  const query = {
    camera: file?.camera,
    lens,
    focal: words.trim() ? undefined : file?.focalLength,
    search: Boolean(words.trim()),
    raw,
  };
  const names = (database: LensDatabase) =>
    findLens(database, query, most).map((each) => each.name);
  const own = names(places.own);
  const found = await lookIn(
    places,
    `${file?.camera ?? ''} ${lens}`,
    (database) => {
      const lenses = names(database);
      return lenses.length ? lenses : null;
    },
  ).catch((error: unknown) => {
    // With no network, what is here is the list.
    if (own.length) return null;
    throw error;
  });
  return [...new Set([...own, ...(found ?? [])])].slice(0, most);
}
