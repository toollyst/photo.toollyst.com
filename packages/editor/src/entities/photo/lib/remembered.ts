import type { PhotoRef, PhotoStamp } from '@photo/platform';

import { photoSources } from '../../../shared/platform';

/** Where one of the person's files came from: a photo's or an asset's. */
type Origin = { file: File; ref?: PhotoRef | null; now?: PhotoStamp };

/** The device's reference to each of the person's files, asked once per file. */
const refs = new WeakMap<File, Promise<PhotoRef | null>>();

/** The device's reference to a file, noted on what came from it; null when it can't find it again. */
export async function refOf(origin: Origin): Promise<PhotoRef | null> {
  if (origin.ref !== undefined) return origin.ref;
  const { file } = origin;
  let asked = refs.get(file);
  if (!asked) {
    asked = photoSources()
      .remember(file)
      .catch(() => null);
    refs.set(file, asked);
  }
  origin.ref = await asked;
  return origin.ref;
}

/** Which file it is, as a work keeps it to tell another from it. */
export const stampOf = ({
  file,
  now,
}: Pick<Origin, 'file' | 'now'>): { size: number; modified: number | null } =>
  now ?? { size: file.size, modified: file.lastModified || null };
