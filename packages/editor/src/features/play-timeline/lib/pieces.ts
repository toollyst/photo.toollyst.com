import {
  type PhotoDocument,
  type PlayPiece,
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

type Drawn = { key: string; picture: ImageBitmap | null };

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
  #drawn = new Map<string, Promise<Drawn>>();
  /** What a layer is tinted on. */
  #tint: OffscreenCanvas | null = null;

  async #draw(
    photoId: string,
    key: string,
    { plan }: PlayPiece,
    frame: Size,
    size: Size,
  ): Promise<Drawn> {
    const report = await renderEngine.bake(photoId, plan);
    if (!report) return { key, picture: null };
    const pixels = await pixelsOf(report.blob, report.frame ?? frame, report);
    const picture = await createImageBitmap(pixels, {
      resizeWidth: size.width,
      resizeHeight: size.height,
      resizeQuality: 'high',
    });
    return { key, picture };
  }

  /**
   * The pictures of a document as it is now, those that are the same as
   * before as they were; null where it can't be played by them.
   */
  async ready(
    photoId: string,
    photo: PhotoDocument,
    timeline: Timeline,
    frame: Size,
    size: Size,
  ): Promise<PieceSet | null> {
    const pieces = playPieces(photo, frame);
    if (!pieces) return null;
    const keys = pieces.map(({ plan }) =>
      stableStringify([photoId, size, plan]),
    );
    const before = this.#drawn;
    this.#drawn = new Map();
    pieces.forEach((piece, i) => {
      const key = keys[i];
      const made =
        before.get(key) ?? this.#draw(photoId, key, piece, frame, size);
      // One that failed is drawn again the next time.
      made.catch(() => this.#drawn.delete(key));
      this.#drawn.set(key, made);
    });
    for (const [key, gone] of before) {
      if (this.#drawn.has(key)) continue;
      gone.then(({ picture }) => picture?.close()).catch(() => {});
    }
    const drawn = await Promise.all(
      keys.map((key) => this.#drawn.get(key) as Promise<Drawn>),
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
              const { picture } = drawn[i];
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
      each.then(({ picture }) => picture?.close()).catch(() => {});
    }
    this.#drawn.clear();
  }
}
