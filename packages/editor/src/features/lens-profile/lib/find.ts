import type { FileMetadata } from '@photo/doc';
import {
  cropOf,
  type FoundLens,
  findCamera,
  findLens,
  joinLensDatabases,
  LENS_FILES,
  type LensDatabase,
  type LensDoing,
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

/**
 * The profile of the photo's lens (`named` in place of what its file says,
 * when given), at its focal length and aperture on its camera. What the
 * camera undid already is left alone in it (`LensProfile.done`), unless it
 * was measured from pictures it had: that is what was left.
 */
export async function findProfile(
  { file, raw, done, turn }: PhotoTaken,
  places: LensPlaces,
  named?: string,
): Promise<FoundProfile | ProfileProblem> {
  const camera = file?.camera ?? '';
  const lens = named?.trim() || file?.lens || '';
  if (!lens && !camera) return 'unknown-lens';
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
        ...(!raw && !isLeft && done?.length ? { done } : {}),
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
    return found ?? (lens ? 'not-found' : 'unknown-lens');
  } catch {
    return (own && (await ofOwn())) || 'offline';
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
