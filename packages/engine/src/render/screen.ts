import type { PixelBox } from '../retouch/pixels';
import { showPart, wantsPart } from './part';
import { previewAt, previewScale } from './previews';
import { type PhotoState, screenOf } from './state';

/*
 * Worker only. The screen's picture drawn again apart from a run: the view
 * moved over the photo at 100 %, or there is more of a long layer than was
 * drawn (tiles of the noise model came). One at a time, the latest at the
 * end, and none once the full-size picture is there.
 */

/** What of the screen is behind, by photo. */
const behind = new WeakMap<PhotoState, { part: boolean; copy: boolean }>();

const isDone = (photo: PhotoState) => {
  const last = photo.jobs.length - 1;
  return (
    last < 0 ||
    photo.steps.get(photo.jobs[last].id)?.chain === photo.chains[last]
  );
};

/**
 * The view moved (or the photo is shown smaller, or in its own pixels, from
 * now on). A small photo is drawn whole, wherever the view is: only a long
 * layer at work has its copy drawn (`cameMore`), a step at a time.
 */
export function seenMoved(photo: PhotoState) {
  if (previewScale(photo) >= 1) return;
  redraw(photo, { part: true, copy: false });
}

/**
 * There is more of a long layer than was drawn: `box`, only in the photo's
 * own pixels there (0 to its full size); else in its smaller copy, `all` of
 * it at last.
 */
export function cameMore(photo: PhotoState, box?: PixelBox, all = false) {
  if (box) {
    redraw(photo, { part: true, copy: false });
    return;
  }
  screenOf(photo).came++;
  // Under the photo's own pixels nobody sees the copy: once it is all there
  // it is drawn for what is read off it (the histogram, a dropper).
  redraw(photo, { part: false, copy: all || wantsPart(photo) === null });
}

function redraw(photo: PhotoState, what: { part: boolean; copy: boolean }) {
  const screen = screenOf(photo);
  const left = behind.get(photo) ?? { part: false, copy: false };
  behind.set(photo, {
    part: left.part || what.part,
    copy: left.copy || what.copy,
  });
  if (screen.drawing) return;
  screen.drawing = true;
  void catchUp(photo);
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
      const shown = next.part && (await showPart(photo, live));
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
