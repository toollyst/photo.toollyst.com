import {
  animationOf,
  type BakePlan,
  type FinePiece,
  finePieces,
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
  type Painted,
  renderEngine,
  type Size,
  stableStringify,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';

import { throughView } from './through-view';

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
  #drawn = new Map<string, Promise<Painted | null>>();
  /** Pictures no longer drawn by, but maybe still shown: let go by `sweep`. */
  #gone: Promise<Painted | null>[] = [];
  /** The pictures the frames were last made of, and how many times those were others. */
  #laid: readonly (Painted | null)[] = [];
  #times = 0;
  /** What a layer is tinted on. */
  #tint: OffscreenCanvas | null = null;

  /** The pictures of these plans at `size`, those that are the same as before as they were. */
  draw(
    photoId: string,
    plans: readonly BakePlan[],
    size: Size,
  ): Promise<Painted | null>[] {
    const before = this.#drawn;
    const now = new Map<string, Promise<Painted | null>>();
    this.#drawn = now;
    const made = plans.map((plan) => {
      const key = stableStringify([photoId, size, plan]);
      const picture =
        now.get(key) ??
        before.get(key) ??
        renderEngine.paint(photoId, plan, size);
      // One that failed is drawn again the next time.
      picture.catch(() => now.delete(key));
      now.set(key, picture);
      return picture;
    });
    for (const [key, gone] of before) if (!now.has(key)) this.#gone.push(gone);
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
    const lay = this.#layer(made, await this.#all(photoId, made, size));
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

  /** What a timeline is saved by, on a video of `video` pixels: each piece as sharp as it is ever seen there; null where it can't be. */
  async video(
    photoId: string,
    photo: PhotoDocument,
    timeline: Timeline,
    frame: Size,
    video: Size,
  ): Promise<PieceSet | null> {
    const made = finePieces(photo, frame, video);
    if (!made) return null;
    const pictures = await Promise.all(
      made.map(({ plan }) => renderEngine.paint(photoId, plan)),
    );
    pictures.forEach((picture, i) => {
      this.#drawn.set(`video ${i}`, Promise.resolve(picture));
    });
    const lay = this.#layer(made, pictures);
    const view = timeline.tracks.find(({ id }) => id === VIEW_TRACK);
    return {
      size: video,
      paint: (context, t) =>
        throughView(context, viewAt(view, t, timeline.duration), {
          frame,
          size: video,
          fadeColor: timeline.fadeColor,
          draw: () =>
            lay(context, (moves) =>
              pieceAt(moves, t, timeline.duration, frame),
            ),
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
    const pictures = await this.#all(photoId, made, size);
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

  #all(photoId: string, made: readonly PlayPiece[], size: Size) {
    const plans = made.map(({ plan }) => plan);
    return Promise.all(this.draw(photoId, plans, size));
  }

  /** Lays pieces over each other, each as it is then; null: not there. */
  #layer(
    made: readonly (PlayPiece & Partial<FinePiece>)[],
    pictures: readonly (Painted | null)[],
  ) {
    return (
      context: Surface,
      stateOf: (moves: NonNullable<PlayPiece['moves']>) => PieceState | null,
    ) => {
      made.forEach(({ moves, times }, i) => {
        const picture = pictures[i];
        if (!picture) return;
        const state = moves && stateOf(moves);
        if (moves && !state?.alpha) return;
        context.save();
        if (state?.affine) context.transform(...state.affine);
        context.globalAlpha = Math.min(1, state?.alpha ?? 1);
        if (times) {
          context.scale(1 / times, 1 / times);
          context.imageSmoothingQuality = 'high';
        } else {
          // Half as large and less, more of its pixels count.
          const { a, b } = context.getTransform();
          context.imageSmoothingQuality =
            Math.hypot(a, b) < 0.5 ? 'medium' : 'low';
        }
        context.drawImage(
          state?.cover?.amount
            ? this.#tinted(picture.picture, state.cover)
            : picture.picture,
          picture.x,
          picture.y,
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

  /** What is shown is made of the last pictures asked for: those before them go. */
  sweep() {
    for (const gone of this.#gone.splice(0)) {
      gone.then((drawn) => drawn?.picture.close()).catch(() => {});
    }
  }

  close() {
    this.sweep();
    for (const each of this.#drawn.values()) {
      each.then((drawn) => drawn?.picture.close()).catch(() => {});
    }
    this.#drawn.clear();
  }
}
