'use client';

import { CROP_TOOL, type WholeUnder } from '@photo/doc';
import {
  cropGroundOf,
  layerFrame,
  type Photo,
  type StageGround,
  useStageView,
  wholePhoto,
} from '@photo/editor';
import { useEffect, useLayoutEffect, useMemo } from 'react';

import {
  showsItself,
  startFraming,
  useFraming,
} from '../../../shared/model/framing';
import {
  drawWhole,
  forgetWhole,
  useWholes,
} from '../../../shared/model/stage/whole';
import { FramedPicture, KeptPictures, WholePicture } from '../ui/ground';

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
  const crop = useCropGround(photo, frames === CROP_TOOL);
  const other = useWholeGround(
    photo,
    frames === CROP_TOOL ? undefined : frames,
  );
  return crop ?? other;
}

/**
 * The ground of a crop: the photo itself until something is cut off or
 * leans, then the pictures there are of it where they lie, and of one put
 * down until the photo is drawn. Null: there is no crop in hand.
 */
function useCropGround(photo: Photo, on: boolean): Ground | null {
  const { id: photoId } = photo;
  // Before it is painted: what was in the frame is never gone for a moment.
  useLayoutEffect(
    () => (on ? startFraming(photoId) : undefined),
    [on, photoId],
  );
  const { whole, own, angle, left, photoId: held } = useFraming();
  if (left?.photoId === photoId && left.of.steps === photo.steps) {
    return {
      ground: {
        size: layerFrame(photo),
        picture: (
          <KeptPictures photo={photo} on={left.of} kept={left.pictures} />
        ),
        at: null,
      },
      coming: false,
    };
  }
  if (!on) return null;
  if (held !== photoId || showsItself(photo)) return AS_IS;
  const { on: ground, size } = cropGroundOf(photo, angle);
  const kept = [whole, own].flatMap((each) => each ?? []);
  if (!size || !kept.length) return { ground: null, coming: true };
  return {
    ground: {
      size,
      picture: <KeptPictures photo={photo} on={ground} kept={kept} />,
      at: null,
    },
    coming: false,
  };
}

function useWholeGround(photo: Photo, frames: string | undefined): Ground {
  const { id: photoId, steps, groups, source } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is selected of the photo changes nothing of it
  const whole = useMemo(
    () => (frames ? wholePhoto(photo, frames as WholeUnder) : null),
    [frames, photoId, steps, groups, source],
  );
  const shown = useWholes((s) => s.whole);
  const left = useWholes((s) => s.left);
  /** The screen's pixels per one of the photo's, as the stage is laid out. */
  const zoom = useStageView((s) => s.zooms[photoId] ?? 0);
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
  // The photo as it is, on it, is made small another way: what is fine in it
  // (a blind, brick) would end at its edge. It is there until the whole is
  // drawn, and where it is looked at closer than the whole was.
  const enough = !!picture && zoom * size.width <= picture.width;
  return {
    ground: {
      size,
      picture: <WholePicture picture={picture} />,
      at: enough ? null : now,
    },
    coming: false,
  };
}
