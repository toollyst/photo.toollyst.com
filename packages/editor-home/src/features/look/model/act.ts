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
import type { Point } from '../lib/view';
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
  const { set } = useLook.getState();
  if (!set || !screen.now) return;
  const look = screen.now.looks.get(set.at);
  if (look.reading === undefined) {
    // Not looked for yet: they show beside it as they are found.
    likeLook({ faces: true, info: false });
    return;
  }
  goAlong(facesOf(look).map(middleOf));
}

/** Puts the next of a photo's places in the middle: the first, or the one after that in the middle now. */
function goAlong(places: readonly Point[]) {
  const { set, zoom, off } = useLook.getState();
  const now = set && placedNow(set.at);
  if (!places.length || !now) return;
  const own = off[set.at] ?? { x: 0, y: 0 };
  const at = zoom
    ? places.findIndex(
        (place) =>
          Math.abs(place.x - zoom.x - own.x) * now.width < 2 &&
          Math.abs(place.y - zoom.y - own.y) * now.height < 2,
      )
    : -1;
  lookAtShare(places[(at + 1) % places.length], own);
}

/** What the camera focused on in the middle, at 100 %: the next place of several. Says so when the photo's file doesn't tell. */
export async function nextFocus() {
  const id = useLook.getState().set?.at;
  if (!id || !screen.now) return;
  const focus = await screen.now.looks.focusOf(id);
  // Gone on to another meanwhile.
  if (useLook.getState().set?.at !== id) return;
  if (focus) goAlong(focus.places);
  else sayNone(id);
}

/** Marks where photos were focused, or no more. */
export function toggleFocus() {
  const { focus } = useLookLikes.getState();
  likeLook({ focus: !focus });
  const id = useLook.getState().set?.at;
  if (focus || !id) return;
  void screen.now?.looks.focusOf(id).then((found) => {
    if (!found && useLook.getState().set?.at === id) sayNone(id);
  });
}

/** How long it is said that a file doesn't tell. */
const SAID = 3000;
let saying: ReturnType<typeof setTimeout> | undefined;

/** On the photo itself: what is said beside it would cover its marks. */
function sayNone(id: string) {
  clearTimeout(saying);
  useLook.setState({ unsaid: id });
  saying = setTimeout(() => useLook.setState({ unsaid: null }), SAID);
}
