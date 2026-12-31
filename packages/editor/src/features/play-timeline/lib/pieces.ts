import {
  animationOf,
  type BakePlan,
  framePieces,
  type PhotoDocument,
  type PieceState,
  type PlayPiece,
  pieceAt,
  pieceInFrame,
  playPieces,
  type Timeline,
} from '@photo/doc';
import {
  renderEngine,
  type Size,
  stableStringify,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';

import { pixelsOf, throughView } from '../../../entities/photo';

/*
 * The pictures a timeline is played by (doc's `playPieces`), drawn by the
 * worker once each and kept while they are the same, then laid over each
 * other a moment at a time.
 */

type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type PieceSet = {
  size: Size;
  /** Lays the moment `t` on a canvas of `size`. */
  paint: (context: Surface, t: number) => void;
};

export type FrameSet = {
  size: Size;
  /** Lays frame `index` on a canvas of `size`. */
  paint: (context: Surface, index: number) => void;
  /** Another once the frame looks otherwise. */
  keyOf: (index: number) => string;
};

export class Pieces {
  /** Pictures drawn, by what they are drawn by and how large. */
  #drawn = new Map<string, Promise<ImageBitmap | null>>();
  /** The pictures the frames were last made of, and how many times those were others. */
  #laid: readonly (ImageBitmap | null)[] = [];
  #times = 0;
  /** What a layer is tinted on. */
  #tint: OffscreenCanvas | null = null;

  async #draw(
    photoId: string,
    plan: BakePlan,
    frame: Size,
    size: Size,
  ): Promise<ImageBitmap | null> {
    const report = await renderEngine.bake(photoId, plan);
    if (!report) return null;
    const pixels = await pixelsOf(report.blob, report.frame ?? frame, report);
    return createImageBitmap(pixels, {
      resizeWidth: size.width,
      resizeHeight: size.height,
      resizeQuality: 'high',
    });
  }

  /** The pictures of these plans at `size`, those that are the same as before as they were; the rest are let go. */
  draw(
    photoId: string,
    plans: readonly BakePlan[],
    frame: Size,
    size: Size,
  ): Promise<ImageBitmap | null>[] {
    const before = this.#drawn;
    const now = new Map<string, Promise<ImageBitmap | null>>();
    this.#drawn = now;
    const made = plans.map((plan) => {
      const key = stableStringify([photoId, size, plan]);
      const picture =
        now.get(key) ??
        before.get(key) ??
        this.#draw(photoId, plan, frame, size);
      // One that failed is drawn again the next time.
      picture.catch(() => now.delete(key));
      now.set(key, picture);
      return picture;
    });
    for (const [key, gone] of before) {
      if (now.has(key)) continue;
      gone.then((picture) => picture?.close()).catch(() => {});
    }
    return made;
  }

  /** What plays a timeline as it is now; null where it can't be played by pieces. `apart`: layers about to be moved. */
  async timeline(
    photoId: string,
    photo: PhotoDocument,
    timeline: Timeline,
    frame: Size,
    size: Size,
    apart: readonly string[],
  ): Promise<PieceSet | null> {
    const made = playPieces(photo, frame, apart) ?? playPieces(photo, frame);
    if (!made) return null;
    const lay = this.#layer(made, await this.#all(photoId, made, frame, size));
    const view = timeline.tracks.find(({ id }) => id === VIEW_TRACK);
    return {
      size,
      paint: (context, t) =>
        throughView(context, viewAt(view, t, timeline.duration), {
          frame: size,
          size,
          fadeColor: timeline.fadeColor,
          draw: () =>
            lay(context, (moves) => pieceAt(moves, t, timeline.duration, size)),
        }),
    };
  }

  /** What shows an animation's frames as they are now, each made of the same pictures; null where they can't be. */
  async frames(
    photoId: string,
    photo: PhotoDocument,
    frame: Size,
    size: Size,
    apart: readonly string[],
  ): Promise<FrameSet | null> {
    const made = framePieces(photo, frame, apart) ?? framePieces(photo, frame);
    if (!made) return null;
    const pictures = await this.#all(photoId, made, frame, size);
    const lay = this.#layer(made, pictures);
    const frames = animationOf(photo)?.animation.frames ?? [];
    // Another number once anything is drawn otherwise.
    if (
      pictures.length !== this.#laid.length ||
      pictures.some((picture, i) => picture !== this.#laid[i])
    ) {
      this.#laid = pictures;
      this.#times += 1;
    }
    const times = this.#times;
    return {
      size,
      keyOf: (index) => `${times} ${JSON.stringify(frames[index]?.changes)}`,
      paint: (context, index) =>
        lay(context, (moves) => pieceInFrame(photo, moves, index, size)),
    };
  }

  #all(photoId: string, made: readonly PlayPiece[], frame: Size, size: Size) {
    const plans = made.map(({ plan }) => plan);
    return Promise.all(this.draw(photoId, plans, frame, size));
  }

  /** Lays pieces over each other, each as it is then; null: not there. */
  #layer(
    made: readonly PlayPiece[],
    pictures: readonly (ImageBitmap | null)[],
  ) {
    return (
      context: Surface,
      stateOf: (moves: NonNullable<PlayPiece['moves']>) => PieceState | null,
    ) => {
      made.forEach(({ moves }, i) => {
        const picture = pictures[i];
        if (!picture) return;
        if (!moves) {
          context.drawImage(picture, 0, 0);
          return;
        }
        const state = stateOf(moves);
        if (!state?.alpha) return;
        context.save();
        if (state.affine) context.transform(...state.affine);
        context.globalAlpha = Math.min(1, state.alpha);
        context.drawImage(
          state.cover?.amount ? this.#tinted(picture, state.cover) : picture,
          0,
          0,
        );
        context.restore();
      });
    };
  }

  /** A layer covered by a color, in its own shape. */
  #tinted(
    picture: ImageBitmap,
    { color, amount }: { color: string; amount: number },
  ) {
    const { width, height } = picture;
    if (this.#tint?.width !== width || this.#tint.height !== height) {
      this.#tint = new OffscreenCanvas(width, height);
    }
    const context = this.#tint.getContext('2d');
    if (!context) return picture;
    context.globalCompositeOperation = 'copy';
    context.drawImage(picture, 0, 0);
    context.globalCompositeOperation = 'source-atop';
    context.globalAlpha = Math.min(1, amount);
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
    context.globalAlpha = 1;
    return this.#tint;
  }

  close() {
    for (const each of this.#drawn.values()) {
      each.then((picture) => picture?.close()).catch(() => {});
    }
    this.#drawn.clear();
  }
}
