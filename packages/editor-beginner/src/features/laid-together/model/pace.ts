import {
  changeLiveBlend,
  EVEN,
  type LiveBlend,
  liveBlendOf,
  PACED,
  type Pace,
  type Paced,
  selectedThing,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import { create } from 'zustand';

/*
 * How the steps of a blend gather at either end, in hand: all that is
 * paced as one, or where they are, their shape or their colors alone.
 */

export type PaceOf = 'all' | Paced;
/** Which is in hand; null: all while they go alike, where they are once they don't. */
const useInHand = create<{ of: PaceOf | null }>(() => ({ of: null }));
export const takePace = (of: PaceOf) => useInHand.setState({ of });

const paceOfPart = ({ pace }: LiveBlend, part: Paced): Pace =>
  pace?.[part] ?? EVEN;

function goAlike(blend: LiveBlend) {
  const [first, ...rest] = PACED.map((part) => paceOfPart(blend, part));
  return rest.every(
    ({ start, end }) => start === first.start && end === first.end,
  );
}

/** What of the blend is in hand, and how that goes. */
export function usePace(blend: LiveBlend): { of: PaceOf; pace: Pace } {
  const of =
    useInHand((s) => s.of) ?? (goAlike(blend) ? 'all' : ('place' as const));
  return { of, pace: paceOfPart(blend, of === 'all' ? 'place' : of) };
}

export const changeBlend = (
  photoId: string,
  id: string,
  to: Parameters<typeof changeLiveBlend>[2],
  live = false,
) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const made = changeLiveBlend(now, id, to, layerFrame(now as Photo));
    return made && (live ? { ...made, live, key: `blend:${id}` } : made);
  });

export const putPace = (
  photoId: string,
  id: string,
  of: PaceOf,
  pace: Pace,
  live = false,
) =>
  changeBlend(
    photoId,
    id,
    {
      pace:
        of === 'all'
          ? Object.fromEntries(PACED.map((part) => [part, pace]))
          : { [of]: pace },
    },
    live,
  );

/** The blend all that is picked, or the layer selected, is part of. */
export function useBlendShown(photo: Photo): LiveBlend | null {
  const picked = usePicked();
  const ids =
    picked.photoId === photo.id && picked.ids.length > 1
      ? picked.ids
      : [selectedThing(photo)?.id ?? ''];
  const blend = liveBlendOf(photo, ids[0]);
  return blend && ids.every((id) => liveBlendOf(photo, id) === blend)
    ? blend
    : null;
}
