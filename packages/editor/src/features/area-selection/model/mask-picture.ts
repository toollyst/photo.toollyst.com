import { maskArea, strokesSince, underMask } from '@photo/doc';
import {
  type Area,
  areaModelItems,
  isAreaKept,
  type KeptAnswer,
  renderEngine,
  type Size,
  type Stroke,
  sameData,
  strokesLook,
} from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import {
  areaBytes,
  layerFrame,
  onStepsMade,
  type Photo,
  stepIsOf,
  usePhotoStore,
} from '../../../entities/photo';
import { useTools } from '../../../shared/tools';
import { modelsHere } from './made-of';
import { maskHeld, maskOfLayer, useMaskHold } from './mask-hold';
import { startNow } from './mask-start';
import { askedName } from './picture-says';

/*
 * The mask being changed as a picture of its own, for the stage to show
 * over the photo: drawn by the render worker, kept by a selection worker,
 * which paints it for what the stage shows. What was painted on it since it
 * was drawn is painted there on top, so the hand waits for nothing; it is
 * drawn anew one at a time, as it is by then.
 */

/** What of the mask there is to paint. */
export type MaskPicture = {
  photoId: string;
  /** The mask as it was drawn last, or, of what was only painted, all of the layer or none of it. */
  answer: KeptAnswer;
  /** All of a layer, and none of it: what a first stroke is painted on. */
  plain: { all: KeptAnswer; nothing: KeptAnswer };
  /** Painted on it since. */
  strokes: readonly Stroke[];
  size: Size;
  /** Whether it is the mask as it is now, not one before it. */
  current: boolean;
  /** Whether the layer has a mask. */
  some: boolean;
};

export const useMaskPicture = create<{ now: MaskPicture | null }>(() => ({
  now: null,
}));

/** Whether the photo as it is now was drawn to its last step, a preview or not. */
const isShown = (photo: Photo): boolean => {
  const last = photo.steps.at(-1);
  return !last || stepIsOf(photo.id, photo, last.id);
};

/** Painted on the one drawn before, this many strokes wait for the photo to be calculated: it is drawn with them then. */
const MOST_PAINTED = 24;

/** How long a mask's longer side is drawn while a hand drags it, in pixels: as large as the photo it sees then. */
const DRAGGED_SIDE = 2048;

/** A mask drawn, the area it is of and the picture that looks at; `small`: while it was dragged, not every pixel of it. */
type Kept = { area: Area; on: string; answer: KeptAnswer; small: boolean };

/** The area of the mask held, on a model's cutout what its mask is to start from once that is there; null: none, undefined: not there yet. */
function heldArea(photo: Photo): Area | null | undefined {
  const hold = maskHeld(photo.id);
  const mask = hold && maskOfLayer(photo, hold.id);
  if (!hold || !mask) return null;
  if (mask.is !== 'model') return maskArea(mask);
  const start = startNow(photo.id, hold.id);
  return start
    ? {
        parts: [{ op: 'add', shape: start.shape }],
        feather: 0,
        invert: false,
      }
    : undefined;
}

class MaskWatch {
  private kept: Kept | null = null;
  /** All of a layer, and none of it: a pixel each. */
  private readonly plain: { all: KeptAnswer; nothing: KeptAnswer };
  private asking = false;
  private failed: Area | null = null;
  private looking = false;
  /** Whether a few strokes on what was drawn are all there is to it. */
  private painted = false;
  private closed = false;
  private readonly stops: (() => void)[];

  constructor(private readonly photoId: string) {
    const { selections } = renderEngine;
    const pixel = (value: number) =>
      selections.keepAnswer({
        kind: 'mask',
        width: 1,
        height: 1,
        data: new Uint8Array([value]),
      });
    this.plain = { all: pixel(255), nothing: pixel(0) };
    this.stops = [
      usePhotoStore.subscribe((state, before) => {
        if (
          state.photos[photoId] !== before.photos[photoId] ||
          state.computing[photoId] !== before.computing[photoId]
        ) {
          this.look();
        }
      }),
      useTools.subscribe((state, before) => {
        if (state.following !== before.following) this.look();
      }),
      useMaskHold.subscribe(() => this.look()),
      onStepsMade(() => this.look()),
    ];
    this.look();
  }

  close() {
    this.closed = true;
    for (const stop of this.stops) stop();
    this.letGo();
    renderEngine.selections.letAnswerGo(this.plain.all);
    renderEngine.selections.letAnswerGo(this.plain.nothing);
    useMaskPicture.setState({ now: null });
  }

  private letGo() {
    if (this.kept) renderEngine.selections.letAnswerGo(this.kept.answer);
    this.kept = null;
  }

  /** Shows the mask as it is now, painted on the one drawn before; it is drawn anew in its turn. */
  look() {
    const photo = usePhotoStore.getState().photos[this.photoId];
    if (this.closed || !photo) return;
    const area = heldArea(photo);
    this.painted = this.show(photo, area);
    if (!area) return this.letGo();
    if (this.looking) return;
    this.looking = true;
    // Once what changed it is over: the photo is being calculated by then.
    queueMicrotask(() => {
      this.looking = false;
      this.next();
    });
  }

  /** Asks for the mask as it is now, unless it is there, on its way or has to wait: the photo's own picture comes first. */
  private next() {
    const { photos, computing } = usePhotoStore.getState();
    const photo = photos[this.photoId];
    const area = photo && !this.closed && heldArea(photo);
    if (!area || this.asking || this.failed === area) return;
    const { following } = useTools.getState();
    const { kept } = this;
    const looks = !isAreaKept(area) || strokesLook(area);
    const on = looks ? askedName(this.photoId) : '';
    const same = !!kept && kept.on === on && sameData(kept.area, area);
    if (same && (!kept.small || following)) return;
    const busy = !!computing[this.photoId];
    // What looks at the picture waits for it, and for the hand on it.
    if (looks) {
      if (busy || following) return;
      if (areaModelItems(area).length && !modelsHere(area)) return;
    } else if (busy && (this.painted || !isShown(photo))) return;
    void this.ask(photo, area, on, following && !looks);
  }

  /** Says what there is to paint now; whether it is all there by a few strokes on what was drawn. */
  private show(photo: Photo, area: Area | null | undefined): boolean {
    const { photoId, kept, plain } = this;
    const size = layerFrame(photo);
    const base = { photoId, size, plain, some: !!area };
    if (!area) {
      useMaskPicture.setState({
        now: {
          ...base,
          answer: plain.all,
          strokes: [],
          current: area === null,
        },
      });
      return false;
    }
    const same = !!kept && sameData(kept.area, area);
    const since = same
      ? { from: 'before' as const, strokes: [] }
      : ((kept && strokesSince(kept.area, area)) ?? strokesSince(null, area));
    const answer =
      since?.from === 'before'
        ? kept?.answer
        : since
          ? plain[since.from]
          : undefined;
    if (since && answer) {
      const { strokes } = since;
      useMaskPicture.setState({
        now: { ...base, answer, strokes, current: true },
      });
      return strokes.length < MOST_PAINTED;
    }
    // Changed otherwise: as it was until it is drawn.
    const { now } = useMaskPicture.getState();
    useMaskPicture.setState({
      now: now
        ? { ...now, ...base, current: false }
        : { ...base, answer: plain.all, strokes: [], current: false },
    });
    return false;
  }

  private async ask(photo: Photo, area: Area, on: string, small: boolean) {
    const hold = maskHeld(this.photoId);
    const mask = hold && maskOfLayer(photo, hold.id);
    if (!mask) return;
    this.asking = true;
    try {
      const document = { ...underMask(photo, mask.stepId), area };
      const { width, height } = layerFrame(photo);
      const by = small ? DRAGGED_SIDE / Math.max(width, height) : 1;
      const seen = {
        width: Math.round(width * by),
        height: Math.round(height * by),
        step: mask.stepId,
      };
      const bytes = await areaBytes(this.photoId, document, {
        of: 'mask',
        ...(by < 1 ? { small: seen } : {}),
      });
      if (this.closed) return;
      const answer = renderEngine.selections.keepAnswer({
        kind: 'mask',
        ...bytes,
      });
      const before = this.kept;
      this.kept = { area, on, answer, small: by < 1 };
      this.look();
      if (before) renderEngine.selections.letAnswerGo(before.answer);
    } catch (error) {
      // The photo changed meanwhile, or it can't be drawn: as it was.
      if (!this.closed) console.warn(error);
      this.failed = area;
    } finally {
      this.asking = false;
      this.look();
    }
  }
}

let watch: MaskWatch | null = null;

/** Something the mask held shows by came from elsewhere (a cutout's start): it is looked at again. */
export const maskCame = () => watch?.look();

/** Keeps a picture of the mask held on a photo while `on` (`useMaskPicture`). */
export function useKeepMaskPicture(photoId: string, on: boolean) {
  useEffect(() => {
    if (!on) return;
    let own: MaskWatch;
    const start = () => {
      own = new MaskWatch(photoId);
      watch = own;
    };
    start();
    const stop = renderEngine.selections.whenPaintLost(() => {
      own.close();
      start();
    });
    return () => {
      stop();
      own.close();
      if (watch === own) watch = null;
    };
  }, [photoId, on]);
}
