import type { PixelBox } from '../../retouch/pixels';
import type { SeenPart } from '../protocol';
import { type PhotoState, screenOf } from '../state';
import { showPart, showRest, wantsPart } from './part';
import { sameView } from './part-pieces';
import { previewAt, previewScale } from './previews';

/*
 * Worker only. The screen's picture drawn again apart from a run: the view
 * moved over the photo at 100 %, or there is more of a long layer than was
 * drawn (tiles of the noise model came). One at a time, the latest at the
 * end, and none once the full-size picture is there.
 */

type Behind = {
  part: boolean;
  copy: boolean;
  /** The view moved: what is drawn of where it was is of no more use. */
  moved: boolean;
};

/** What of the screen is behind, by photo. */
const behind = new WeakMap<PhotoState, Behind>();

const isDone = (photo: PhotoState) => {
  const last = photo.jobs.length - 1;
  return (
    last < 0 ||
    photo.steps.get(photo.jobs[last].id)?.chain === photo.chains[last]
  );
};

/**
 * What the screen shows of the photo. When the view moved (or the photo is
 * shown smaller, or in its own pixels, from now on), that is drawn. A small
 * photo is drawn whole, wherever the view is: only a long layer at work has
 * its copy drawn (`cameMore`), a step at a time.
 */
export function noteSeen(photo: PhotoState, seen: SeenPart | null) {
  const screen = screenOf(photo);
  const before = screen.seen;
  screen.seen = seen;
  // Another picture shows, of the same.
  if (before && seen && sameView(before, seen)) return;
  screen.left = null;
  if (previewScale(photo) >= 1) return;
  redraw(photo, { part: true, copy: false, moved: true });
}

/**
 * There is more of a long layer than was drawn: `box`, only in the photo's
 * own pixels there (0 to its full size); else in its smaller copy, `all` of
 * it at last.
 */
export function cameMore(photo: PhotoState, box?: PixelBox, all = false) {
  if (box) {
    redraw(photo, { part: true, copy: false, moved: false });
    return;
  }
  screenOf(photo).came++;
  // Under the photo's own pixels nobody sees the copy: once it is all there
  // it is drawn for what is read off it (the histogram, a dropper).
  redraw(photo, {
    part: false,
    copy: all || wantsPart(photo) === null,
    moved: false,
  });
}

function redraw(photo: PhotoState, what: Behind) {
  const screen = screenOf(photo);
  const left = behind.get(photo);
  behind.set(photo, {
    part: !!left?.part || what.part,
    copy: !!left?.copy || what.copy,
    moved: !!left?.moved || what.moved,
  });
  if (screen.drawing) return;
  screen.drawing = true;
  void catchUp(photo);
}

/** What the screen shows in the photo's own pixels, drawn again: whether it was. */
async function partAgain(
  photo: PhotoState,
  live: () => boolean,
): Promise<boolean> {
  const screen = screenOf(photo);
  const drawn = (async () => {
    if (!(await showPart(photo, live))) return false;
    // Not waited with, as after a drag: no hand is at a value.
    await showRest(photo, () => live() && !behind.get(photo)?.moved);
    return true;
  })();
  const over = drawn.then(
    () => {},
    () => {},
  );
  screen.again = over;
  try {
    return await drawn;
  } finally {
    if (screen.again === over) screen.again = null;
  }
}

async function catchUp(photo: PhotoState) {
  for (;;) {
    const next = behind.get(photo);
    behind.delete(photo);
    if (!next || photo.dropped || isDone(photo)) {
      screenOf(photo).drawing = false;
      return;
    }
    const { revision } = photo;
    const live = () => photo.revision === revision && !photo.dropped;
    try {
      const shown = next.part && (await partAgain(photo, live));
      // Shown smaller now, or something can't be drawn on a part.
      if (next.copy || (next.part && !shown)) {
        const { previewing } = screenOf(photo);
        const last = photo.jobs.length - 1;
        if (previewing) await previewAt(photo, last, { live, ...previewing });
      }
    } catch {
      // Replaced by a newer run, which draws it itself; or a layer that
      // can't be drawn, which the full-size run says.
    }
  }
}
