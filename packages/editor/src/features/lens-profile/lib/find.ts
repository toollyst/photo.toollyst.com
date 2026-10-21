import type { FileMetadata } from '@photo/doc';
import {
  cropOf,
  findCamera,
  findLens,
  LENS_FILES,
  type LensDatabase,
  type LensProfile,
  lensFilesFor,
  lensProfileFor,
  loadLensDatabase,
} from '@photo/engine';

/*
 * A photo's lens in lensfun's database: by what its file says (camera,
 * lens, focal length, aperture), or by the lens a person names. The files
 * of the camera's and lens's makers first; all of them when those don't
 * have it.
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

/** The database files that may have this text's makers, then all of them. */
async function lookIn<T>(
  text: string,
  find: (database: LensDatabase) => T | null,
): Promise<T | null> {
  const first = lensFilesFor(text);
  // Those files not there (the rest may be): looked for in all.
  const found = await loadLensDatabase(first).then(find, () => null);
  if (found) return found;
  const rest = LENS_FILES.filter((file) => !first.includes(file));
  return find(await loadLensDatabase([...first, ...rest]));
}

/**
 * The profile of the photo's lens (`named` in place of what its file says,
 * when given), at its focal length and aperture on its camera.
 */
export async function findProfile(
  file: FileMetadata | null,
  named?: string,
): Promise<FoundProfile | ProfileProblem> {
  const camera = file?.camera ?? '';
  const lens = named?.trim() || file?.lens || '';
  if (!lens && !camera) return 'unknown-lens';
  try {
    const found = await lookIn(`${camera} ${lens}`, (database) => {
      const [best] = findLens(database, {
        camera,
        lens,
        focal: file?.focalLength,
      });
      if (!best) return null;
      const body = camera ? findCamera(database, camera) : null;
      const profile = lensProfileFor(best.lens, {
        focal: file?.focalLength ?? 0,
        aperture: file?.aperture,
        // A lens named for a photo whose file says nothing: on the sensor it was measured on.
        crop: file
          ? cropOf(body, file.focalLength, file.focal35)
          : best.lens.crop,
      });
      if (!profile) return null;
      const name = body ? `${body.maker} ${body.models[0]}` : null;
      return { profile, lens: best.name, camera: name };
    });
    return found ?? (lens ? 'not-found' : 'unknown-lens');
  } catch {
    return 'offline';
  }
}

/** Lenses in the database whose names are like `words` (or the photo's lens), best first. */
export async function searchLenses(
  file: FileMetadata | null,
  words: string,
  most: number,
): Promise<string[]> {
  const lens = words.trim() || file?.lens || '';
  if (!lens) return [];
  const found = await lookIn(`${file?.camera ?? ''} ${lens}`, (database) => {
    const lenses = findLens(
      database,
      {
        camera: file?.camera,
        lens,
        focal: words.trim() ? undefined : file?.focalLength,
        search: Boolean(words.trim()),
      },
      most,
    );
    return lenses.length ? lenses.map((each) => each.name) : null;
  });
  return found ?? [];
}
