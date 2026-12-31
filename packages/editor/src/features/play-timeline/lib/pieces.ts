import {
  type BakePlan,
  type PhotoDocument,
  pieceAt,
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

export type PieceSet = {
  size: Size;
  /** Lays the moment `t` on a canvas of `size`. */
  paint: (
    context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    t: number,
  ) => void;
};

export class Pieces {
  /** Pictures drawn, by what they are drawn by and how large. */
  #drawn = new Map<string, Promise<ImageBitmap | null>>();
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

  /** What plays a document as it is now; null where it can't be played by pieces. */
  async ready(
    photoId: string,
    photo: PhotoDocument,
    timeline: Timeline,
    frame: Size,
    size: Size,
  ): Promise<PieceSet | null> {
    const pieces = playPieces(photo, frame);
    if (!pieces) return null;
    const drawn = await Promise.all(
      this.draw(
        photoId,
        pieces.map(({ plan }) => plan),
        frame,
        size,
      ),
    );
    const view = timeline.tracks.find(({ id }) => id === VIEW_TRACK);
    return {
      size,
      paint: (context, t) =>
        throughView(context, viewAt(view, t, timeline.duration), {
          frame: size,
          size,
          fadeColor: timeline.fadeColor,
          draw: () => {
            pieces.forEach(({ moves }, i) => {
              const picture = drawn[i];
              if (!picture) return;
              if (!moves) {
                context.drawImage(picture, 0, 0);
                return;
              }
              const state = pieceAt(moves, t, timeline.duration, size);
              if (!state?.alpha) return;
              context.save();
              if (state.affine) context.transform(...state.affine);
              context.globalAlpha = Math.min(1, state.alpha);
              context.drawImage(
                state.cover?.amount
                  ? this.#tinted(picture, state.cover)
                  : picture,
                0,
                0,
              );
              context.restore();
            });
          },
        }),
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
