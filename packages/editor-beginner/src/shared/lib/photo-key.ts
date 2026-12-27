import { jobsOf } from '@photo/doc';
import type { Photo } from '@photo/editor';
import { hashString, stableStringify } from '@photo/engine';

/** What a picture of the photo as `doc` has it is told by: the same steps make the same one. */
export const photoKey = (
  photo: Photo,
  doc: Pick<Photo, 'steps' | 'groups'>,
): string =>
  `${photo.id} ${hashString(stableStringify(jobsOf({ ...photo, ...doc })))}`;
