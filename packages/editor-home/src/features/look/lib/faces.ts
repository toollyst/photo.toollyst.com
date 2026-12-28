import type { Look } from '@photo/editor';
import type { FaceReading } from '@photo/engine';

/** The faces of a photo, the largest first: who it is of. */
export const facesOf = ({ reading }: Look): FaceReading[] =>
  (reading?.faces ?? []).toSorted(
    (a, b) => b.box.width * b.box.height - a.box.width * a.box.height,
  );

/** The middle of a face, in shares of its photo. */
export const middleOf = ({ box }: FaceReading) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});
