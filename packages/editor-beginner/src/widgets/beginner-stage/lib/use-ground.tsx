'use client';

import type { WholeUnder } from '@photo/doc';
import { type Photo, type StageGround, wholePhoto } from '@photo/editor';
import { useEffect, useMemo } from 'react';

import { drawWhole, forgetWhole, useWholes } from '../../../shared/model/whole';
import { FramedPicture, WholePicture } from '../ui/ground';

type Ground = { ground: StageGround | null; coming: boolean };

const AS_IS: Ground = { ground: null, coming: false };

/**
 * What the stage shows the photo on: the whole of it while a tool frames it
 * (`frames`, the layer it does it with), and what was framed until the
 * photo is drawn so. Null: the photo as it is, all there is of it.
 * `coming`: the whole isn't there yet, and where the photo is on it can't
 * be told, so the photo as it is stays till then, with no frame on it.
 */
export function useGround(photo: Photo, frames: string | undefined): Ground {
  const { id: photoId, steps, groups, source } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is selected of the photo changes nothing of it
  const whole = useMemo(
    () => (frames ? wholePhoto(photo, frames as WholeUnder) : null),
    [frames, photoId, steps, groups, source],
  );
  const shown = useWholes((s) => s.whole);
  const left = useWholes((s) => s.left);
  const picture = shown?.photoId === photoId ? shown.picture : null;

  const document = whole?.photo;
  useEffect(
    () => (document ? drawWhole(photoId, document) : undefined),
    [photoId, document],
  );
  const framing = !!whole;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another photo's whole is forgotten too
  useEffect(() => (framing ? forgetWhole : undefined), [framing, photoId]);

  if (left?.photoId === photoId) {
    return {
      ground: {
        size: left.size,
        picture: <FramedPicture picture={left.picture} quad={left.quad} />,
        at: null,
      },
      coming: false,
    };
  }
  if (!whole) return AS_IS;
  const { size, now } = whole;
  if (!size || (!now && !picture)) return { ground: null, coming: true };
  return {
    ground: { size, picture: <WholePicture picture={picture} />, at: now },
    coming: false,
  };
}
