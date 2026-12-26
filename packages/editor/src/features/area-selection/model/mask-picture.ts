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
} from '@photo/engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import {
  areaBytes,
  layerFrame,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { useTools } from '../../../shared/tools';
import { modelsHere } from './made-of';
import { maskHeld, maskOfLayer, useMaskHold } from './mask-hold';
import { startNow } from './mask-start';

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

/** A mask drawn, and the area it is of. */
type Kept = { area: Area; answer: KeptAnswer };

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

  /** What was drawn for a cutout's start came. */
  look() {
    const photo = usePhotoStore.getState().photos[this.photoId];
    if (this.closed || !photo) return;
    const area = heldArea(photo);
    this.show(photo, area);
    if (!area) return this.letGo();
    if (this.asking || this.failed === area) return;
    if (this.kept && sameData(this.kept.area, area)) return;
    // What looks at the picture waits for it, and for the hand on it.
    if (!isAreaKept(area)) {
      const { computing } = usePhotoStore.getState();
      if (computing[this.photoId] || useTools.getState().following) return;
      if (areaModelItems(area).length && !modelsHere(area)) return;
    }
    void this.ask(photo, area);
  }

  private show(photo: Photo, area: Area | null | undefined) {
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
      return;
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
      return;
    }
    // Changed otherwise: as it was until it is drawn.
    const { now } = useMaskPicture.getState();
    useMaskPicture.setState({
      now: now
        ? { ...now, ...base, current: false }
        : { ...base, answer: plain.all, strokes: [], current: false },
    });
  }

  private async ask(photo: Photo, area: Area) {
    const hold = maskHeld(this.photoId);
    const mask = hold && maskOfLayer(photo, hold.id);
    if (!mask) return;
    this.asking = true;
    try {
      const bytes = await areaBytes(
        this.photoId,
        { ...underMask(photo, mask.stepId), area },
        { of: 'mask' },
      );
      if (this.closed) return;
      const answer = renderEngine.selections.keepAnswer({
        kind: 'mask',
        ...bytes,
      });
      const before = this.kept;
      this.kept = { area, answer };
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
