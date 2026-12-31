import {
  animationOf,
  type BakePlan,
  type FinePiece,
  finePieces,
  framePieces,
  type PhotoDocument,
  type PieceState,
  type PlayFilm,
  type PlayPiece,
  pieceAt,
  pieceInFrame,
  playPieces,
  type Timeline,
} from '@photo/doc';
import {
  type Painted,
  placementAffine,
  renderEngine,
  type Size,
  stableStringify,
  type TimelineTrack,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';

import { filmLook, LookLayer, lookKey } from './film-look';
import { Films, type FilmTime } from './films';
import { throughView } from './through-view';

/*
 * The pictures a timeline is played by (doc's `playPieces`), drawn by the
 * worker once each and kept while they are the same, then laid over each
 * other a moment at a time.
 */

/** The largest a track ever makes what is on it, 1 as it is. */
const largestBy = (track: TimelineTrack | undefined) =>
  Math.max(1, ...(track?.keys?.scale ?? []).map(({ value }) => value / 100));

type Surface = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type PieceSet = {
  size: Size;
  /** Lays the moment `t` on a canvas of `size`; `lap`: the time round it is played in. */
  paint: (context: Surface, t: number, lap?: number) => void;
  /** Gets what these moments are laid of that isn't here yet, a video's pictures: done with the first moment's. */
  load: (times: readonly FilmTime[]) => Promise<void>;
  /** Whether all of a moment is here. */
  has: (time: FilmTime) => boolean;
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
  /** The looks of videos, by what they are drawn by, and those no longer used, as the pictures'. */
  #looks = new Map<string, Promise<LookLayer | null>>();
  #goneLooks: Promise<LookLayer | null>[] = [];
  /** The pictures the frames were last made of, and how many times those were others. */
  #laid: readonly (Painted | null)[] = [];
  #times = 0;
  /** What a layer is tinted on. */
  #tint: OffscreenCanvas | null = null;
  readonly #films: Films;

  /** `see`: called as a video's picture comes; `strict`: one that can't be read is an error. */
  constructor(see?: () => void, strict = false) {
    this.#films = new Films(see, strict);
  }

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
    const [pictures, looks] = await Promise.all([
      this.#all(photoId, made, size),
      this.#looksOf(photoId, made, frame, size),
    ]);
    return (
      looks && this.#moments(photo, timeline, made, pictures, looks, size, size)
    );
  }

  /** What lays each moment of a timeline, of pictures drawn at `frame` on a canvas of `size`. */
  #moments(
    photo: PhotoDocument,
    timeline: Timeline,
    made: readonly (PlayPiece & Partial<FinePiece>)[],
    pictures: readonly (Painted | null)[],
    looks: readonly (LookLayer | null)[],
    frame: Size,
    size: Size,
  ): PieceSet {
    const { duration, fadeColor } = timeline;
    const view = timeline.tracks.find(({ id }) => id === VIEW_TRACK);
    const films = this.#films;
    films.set(
      photo,
      made.flatMap(({ film, moves }) => {
        if (!film) return [];
        // As many pixels as it ever covers.
        const times = largestBy(moves?.track) * largestBy(view);
        const { width, height } = film.placement;
        return [
          {
            ...film,
            size: {
              width: Math.ceil(Math.abs(width) * size.width * times),
              height: Math.ceil(Math.abs(height) * size.height * times),
            },
          },
        ];
      }),
    );
    const lay = this.#layer(made, pictures, frame, looks);
    return {
      size,
      load: (times) => films.load(times),
      has: (time) => films.has(time),
      paint: (context, t, lap = 0) =>
        throughView(context, viewAt(view, t, duration), {
          frame,
          size,
          fadeColor,
          draw: () =>
            lay(
              context,
              (moves) => pieceAt(moves, t, duration, frame),
              (film) => films.picture(film.stepId, { t, lap }),
            ),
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
    const looks = await this.#looksOf(photoId, made, frame);
    if (!looks) return null;
    const pictures = await Promise.all(
      made.map(({ plan, film }) =>
        film ? null : renderEngine.paint(photoId, plan),
      ),
    );
    pictures.forEach((picture, i) => {
      this.#drawn.set(`video ${i}`, Promise.resolve(picture));
    });
    return this.#moments(photo, timeline, made, pictures, looks, frame, video);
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
    const lay = this.#layer(made, pictures, size);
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

  /** The pictures of these, none for a video: its own come as it plays. */
  async #all(photoId: string, made: readonly PlayPiece[], size: Size) {
    const drawn = made.filter(({ film }) => !film);
    const plans = drawn.map(({ plan }) => plan);
    const pictures = await Promise.all(this.draw(photoId, plans, size));
    return made.map((piece) =>
      piece.film ? null : pictures[drawn.indexOf(piece)],
    );
  }

  /** The looks of the videos that have one, those that are the same as before as they were; null where one can't be laid so. */
  async #looksOf(
    photoId: string,
    made: readonly PlayPiece[],
    frame: Size,
    to?: Size,
  ): Promise<(LookLayer | null)[] | null> {
    const before = this.#looks;
    const now = new Map<string, Promise<LookLayer | null>>();
    this.#looks = now;
    const making = made.map(({ plan, film }) => {
      if (!film || film.isPlain) return null;
      // The video's own moment is no part of its look.
      const key = stableStringify([photoId, to, lookKey(plan, film)]);
      const look =
        now.get(key) ??
        before.get(key) ??
        filmLook(photoId, plan, film, frame, to).then(
          (found) => found && new LookLayer(found),
        );
      look.catch(() => now.delete(key));
      now.set(key, look);
      return look;
    });
    for (const [key, gone] of before) {
      if (!now.has(key)) this.#goneLooks.push(gone);
    }
    const looks = await Promise.all(making);
    return making.some((look, i) => look && !looks[i]) ? null : looks;
  }

  /** Lays pieces over each other, each as it is then; null: not there. */
  #layer(
    made: readonly (PlayPiece & Partial<FinePiece>)[],
    pictures: readonly (Painted | null)[],
    frame: Size,
    looks: readonly (LookLayer | null)[] = [],
  ) {
    return (
      context: Surface,
      stateOf: (moves: NonNullable<PlayPiece['moves']>) => PieceState | null,
      pictureOf: (film: PlayFilm) => ImageBitmap | null = () => null,
    ) => {
      made.forEach(({ moves, times, film }, i) => {
        const picture = pictures[i];
        if (!picture && !film) return;
        const state = moves && stateOf(moves);
        if (moves && !state?.alpha) return;
        const shown = film && pictureOf(film);
        if (film && !shown) return;
        context.save();
        if (state?.affine) context.transform(...state.affine);
        context.globalAlpha = Math.min(1, state?.alpha ?? 1);
        const look = looks[i];
        if (film && shown && look) {
          const laid = look.with(shown, film, frame);
          if (laid) {
            context.drawImage(
              state?.cover?.amount
                ? this.#tinted(laid.picture, state.cover)
                : laid.picture,
              laid.x,
              laid.y,
            );
          }
          context.restore();
          return;
        }
        if (film && shown) {
          context.globalAlpha *= film.alpha;
          context.transform(...placementAffine(film.placement, frame));
          context.imageSmoothingQuality = 'medium';
          context.drawImage(
            state?.cover?.amount ? this.#tinted(shown, state.cover) : shown,
            0,
            0,
            1,
            1,
          );
          context.restore();
          return;
        }
        if (!picture) return;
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
    picture: ImageBitmap | OffscreenCanvas,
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
    for (const gone of this.#goneLooks.splice(0)) {
      gone.then((look) => look?.close()).catch(() => {});
    }
  }

  close() {
    this.#films.close();
    this.sweep();
    for (const each of this.#drawn.values()) {
      each.then((drawn) => drawn?.picture.close()).catch(() => {});
    }
    this.#drawn.clear();
    for (const each of this.#looks.values()) {
      each.then((look) => look?.close()).catch(() => {});
    }
    this.#looks.clear();
  }
}
