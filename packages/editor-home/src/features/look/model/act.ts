import { stepped } from '../../../shared/lib/look-set';
import {
  changeLook,
  endLook,
  likeLook,
  useLook,
  useLookLikes,
} from '../../../shared/model/look';
import { markPhotos, type PhotoMark } from '../../../shared/model/marks';
import { facesOf, middleOf } from '../lib/faces';
import { forgetScreen, lookAtShare, placedNow, screen } from './screen';

/** Marks the photo marks are for, and goes on when that is how the person likes it. */
export function markLooked(mark: PhotoMark) {
  const { set } = useLook.getState();
  if (!set) return;
  void markPhotos([set.at], mark);
  // A label is one of several said of a photo: it stays to be looked at.
  if (useLookLikes.getState().goOn && !('label' in mark)) {
    if (set.shown.length === 1) changeLook((now) => stepped(now, 1));
  }
}

/** Back to all the photos, on the one looked at last. */
export function leaveLook() {
  endLook();
  forgetScreen();
}

/** Lets the pictures go before the engine opens one of the photos itself. */
export async function openLooked(
  open: (ids: readonly string[]) => Promise<void>,
) {
  const { set } = useLook.getState();
  const looks = screen.now?.looks;
  if (!set) return;
  const { shown } = set;
  leaveLook();
  await looks?.close();
  await open(shown);
}

/** The next face of the photo marks are for in the middle, the largest first. */
export function nextFace() {
  const { set, zoom, off } = useLook.getState();
  if (!set || !screen.now) return;
  const look = screen.now.looks.get(set.at);
  if (look.reading === undefined) {
    // Not looked for yet: they show beside it as they are found.
    likeLook({ faces: true, info: false });
    return;
  }
  const faces = facesOf(look).map(middleOf);
  const now = placedNow(set.at);
  if (!faces.length || !now) return;
  const own = off[set.at] ?? { x: 0, y: 0 };
  const at = zoom
    ? faces.findIndex(
        (face) =>
          Math.abs(face.x - zoom.x - own.x) * now.width < 2 &&
          Math.abs(face.y - zoom.y - own.y) * now.height < 2,
      )
    : -1;
  lookAtShare(faces[(at + 1) % faces.length], own);
}
