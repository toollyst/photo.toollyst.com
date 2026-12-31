import { type FoundFace, openedEyesStep } from '@photo/doc';
import {
  type EyesFound,
  findOpenEyes,
  findSeen,
  layerFrame,
  msg,
  openEyesFrom,
  type Photo,
  stopFinding,
  toldChanged,
  useFinding,
  usePhotoStore,
} from '@photo/editor';
import { eyesShut } from '@photo/engine';
import { create } from 'zustand';

import { say } from '../../../shared/lib/say';
import { undoAll } from './liquify';
import type { Side } from './people-parts';

/*
 * The open eyes of a face that blinked, from the person's other photos:
 * those found, whichever goes on best first, and the one picked put on the
 * face. For as long as the face is looked at.
 */

type Looked = {
  photoId: string;
  /** The face they are for, by where it is. */
  face: string;
  found: readonly EyesFound[];
  /** Photos of the library whose faces aren't known yet: looked through when asked. */
  left: number;
  /** All that was asked for is looked at. */
  done: boolean;
  /** How far a look through all of them is. */
  at: { done: number; total: number } | null;
  /** The face is too small to tell whose it is. */
  unknown: boolean;
};

/** Eyes put on a face: from which photo, and which of the two. */
type Put = { photo: string; side: Side };

type Eyes = {
  of: Looked | null;
  /** Whose eyes each layer has now and which of them, as far as they were picked here; and the photo they are being taken from. */
  now: Readonly<Record<string, Put | undefined>>;
  busy: string | null;
};

const useEyes = create<Eyes>(() => ({ of: null, now: {}, busy: null }));

type Face = Pick<FoundFace, 'points' | 'box'>;

/** A face by where it is on the photo's canvas. */
const faceKey = (photo: Photo, { box }: Face) =>
  `${photo.id} ${box.x} ${box.y} ${box.width}`;

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const letGoOf = (found: readonly EyesFound[]) => {
  for (const { look } of found) look.close();
};

/** What was found for a face, and what of it is there. */
export function useOpenEyes(photo: Photo, face: Face, side: Side) {
  const key = faceKey(photo, face);
  const { of, now, busy } = useEyes();
  const mine = of?.face === key ? of : null;
  const frame = layerFrame(photo);
  const step = openedEyesStep(photo, face, frame);
  const put = step && now[step.id];
  return {
    shut: eyesShut(face.points, frame),
    found: mine?.found ?? [],
    looked: !!mine?.done,
    looking: !!mine && !mine.done,
    left: mine?.left ?? 0,
    at: mine?.at ?? null,
    unknown: !!mine?.unknown,
    step,
    from: put?.side === side ? put.photo : null,
    busy,
  };
}

/** Looks for photos of who a face is with their eyes open: those known, or `all` of the library. */
export function lookForEyes(photo: Photo, face: Face, all = false) {
  const { id: photoId } = photo;
  const key = faceKey(photo, face);
  const change = (how: (of: Looked) => Partial<Looked>) =>
    useEyes.setState(({ of }) =>
      of?.face === key ? { of: { ...of, ...how(of) } } : {},
    );
  void findSeen(
    photoId,
    'open-eyes',
    async () => {
      letGoOf(useEyes.getState().of?.found ?? []);
      useEyes.setState({
        of: {
          photoId,
          face: key,
          found: [],
          left: 0,
          done: false,
          at: null,
          unknown: false,
        },
      });
      const stop = new AbortController();
      const end = useFinding.subscribe(({ now }) => {
        if (now?.thing !== 'open-eyes') stop.abort();
      });
      try {
        return await findOpenEyes(photoId, face, {
          all,
          signal: stop.signal,
          onFound: (one) => {
            if (useEyes.getState().of?.face !== key) return one.look.close();
            change(({ found }) => ({
              found: [...found, one].sort((a, b) => a.off - b.off),
            }));
          },
          onLooked: (done, total) => change(() => ({ at: { done, total } })),
        });
      } finally {
        end();
        change(() => ({ done: true }));
      }
    },
    (seen) => {
      change(() =>
        'unknown' in seen ? { unknown: true } : { left: seen.left },
      );
    },
  );
}

/** Puts the eyes of one found on the face, in place of those before: those that are shut, or one of the two. */
export async function putEyes(
  photo: Photo,
  face: Face,
  from: EyesFound,
  side: Side,
) {
  if (useEyes.getState().busy) return;
  useEyes.setState({ busy: from.photo });
  try {
    const outcome = await openEyesFrom(photo.id, face, from, {
      sides: side === 'both' ? undefined : [side],
    });
    if (outcome.done) {
      const { stepId, edge } = outcome.result;
      useEyes.setState(({ now }) => ({
        now: { ...now, [stepId]: { photo: from.photo, side } },
      }));
      if (edge > UNEVEN) {
        say(
          msg('The edge may show'),
          msg(
            'Hair or glasses cross it in one of the photos. Another photo may do better.',
          ),
        );
      }
      return;
    }
    if (outcome.problem.problem === 'lost') {
      say(msg('That photo can’t be read now'));
    } else if (!toldChanged(outcome as Parameters<typeof toldChanged>[0])) {
      say(msg('The eyes couldn’t be put there'));
    }
  } catch (error) {
    console.warn(error);
    say(msg('The eyes couldn’t be put there'));
  } finally {
    useEyes.setState({ busy: null });
  }
}

/** Levels the two photos are apart along the edge, more than which shows. */
const UNEVEN = 30;

/** The face's own eyes again. */
export function ownEyes(photoId: string, face: Face) {
  const photo = photoOf(photoId);
  const step = photo && openedEyesStep(photo, face, layerFrame(photo));
  if (step) undoAll(photoId, step.id, 'Own eyes again');
}

/** The face isn't looked at any more: what was found is let go of. */
export function leaveEyes(photoId: string) {
  const { of } = useEyes.getState();
  if (of?.photoId !== photoId) return;
  if (useFinding.getState().now?.thing === 'open-eyes') stopFinding();
  letGoOf(of.found);
  useEyes.setState({ of: null });
}
