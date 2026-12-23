import {
  alignerOnFiles,
  keyGray,
  knownGrayKey,
  warpFound,
} from '../../render/files';
import type { Picture } from '../../render/gpu/picture';
import type { Warp } from '../../stack/align';

/*
 * Worker only. A merge's shots lined up with the photo under it, by their
 * gray copies (`width` × `height`): the copies read off the GPU, hashed
 * and lined up on the file workers. Shots lined up before (a preview
 * again, an edit above or beside them) are known by their pictures: their
 * copies are not even read.
 */

/** `grayAt`, for a picture's gray copy at the size lined up at. */
type GrayOf = (picture: Picture) => Promise<Float32Array>;

/**
 * Lines shots up with `reference`. Given a shot's picture, resolves once
 * the picture is done with (its copy read), to what waits for its warp:
 * null where nothing moved.
 */
export function shotsLinedUp(
  reference: Picture,
  width: number,
  height: number,
  grayOf: GrayOf,
): (shot: Picture) => Promise<() => Promise<Warp | null>> {
  const referenceKey = knownGrayKey(reference, width, height);
  let aligner: Promise<ReturnType<typeof alignerOnFiles>> | null = null;
  const lineUp = () => {
    aligner ??= grayOf(reference).then((gray) =>
      alignerOnFiles(
        gray,
        width,
        height,
        referenceKey ?? keyGray(reference, gray, width, height),
      ),
    );
    return aligner;
  };
  // The first time, the workers work it out while the shots are read.
  if (!referenceKey) lineUp().catch(() => {});
  return async (shot) => {
    const known = knownGrayKey(shot, width, height);
    const found = referenceKey && known && warpFound(referenceKey, known);
    if (found) return () => found;
    const gray = await grayOf(shot);
    const key = known ?? keyGray(shot, gray, width, height);
    return async () => (await lineUp())(gray, key);
  };
}
