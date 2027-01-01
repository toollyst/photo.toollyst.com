import {
  documentBetween,
  followedView,
  NotKept,
  type PhotoDocument,
  type ReplayMoment,
  type ReplayView,
  replayFrames,
  replayMoments,
} from '@photo/doc';
import { PREVIEW_SIDE, type Size } from '@photo/engine';

import {
  historyOf,
  layerFrame,
  pictureWith,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { stripExtension } from '../../../shared/lib/format';
import { type Smaller, videoSmaller } from '../../../shared/lib/smaller';
import { encodeVideo, videoSizeFor } from '../../../shared/lib/video';
import { changedPart, type SmallPicture, smallOf } from './changed-part';

/*
 * How a photo was made, as a video of a length: the photo after each edit
 * its history has, a stroke as it was drawn and a move as it went, each
 * drawn from the history's own documents (doc's `work-video`), so nothing
 * had to be recorded. The photo isn't touched, and no model is asked: a
 * moment only a model could draw shows as the one before it.
 */

export type WorkVideoSettings = {
  /** How long it is. */
  seconds: number;
  /** Its shorter side in pixels; null: as large as the photo. */
  short: number | null;
  /** Comes closer to where each edit changed something. */
  follow: boolean;
  /** 0–100. */
  quality: number;
};

export const DEFAULT_WORK_VIDEO: WorkVideoSettings = {
  seconds: 30,
  short: 1080,
  follow: false,
  quality: 70,
};

const FPS = 30;
/** What is round a picture of another shape than the video's. */
const ROUND = '#1b1b1b';
/** Pictures of a change drawn on its way, at most: enough to go smoothly. */
const STEPS = 12;
/** Followed, a picture is drawn this much larger than the whole of it takes. */
const CLOSER = 1.5;
/** How often a picture is asked for again while the photo is calculated in between. */
const TRIES = 40;
const AGAIN_MS = 100;

export type MadeWorkVideo = {
  blob: Blob;
  name: string;
  seconds: number;
  /** Edits it shows, and those that could not be drawn. */
  edits: number;
  skipped: number;
  smaller?: Smaller;
};

export type WorkVideoHow = {
  signal?: AbortSignal;
  /** `done` of `total` frames are made. */
  onDone?: (done: number, total: number) => void;
};

/** The moments of a photo's history that a video of it shows. */
export const workMoments = (photoId: string): ReplayMoment[] => {
  const state = usePhotoStore.getState();
  const photo = state.photos[photoId];
  return photo ? replayMoments(historyOf(state, photoId), photo) : [];
};

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** The size asked for: the photo's shape, its shorter side so long and no longer than the photo's. */
function askedSize(frame: Size, short: number | null): Size {
  const shorter = Math.min(frame.width, frame.height);
  const by = short === null ? 1 : Math.min(1, short / shorter);
  return { width: even(frame.width * by), height: even(frame.height * by) };
}

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Draws the moments, keeping the few last asked for. */
class Moments {
  private readonly kept = new Map<string, Promise<ImageBitmap | null>>();
  /** Moments that couldn't be drawn. */
  readonly skipped = new Set<number>();

  constructor(
    private readonly photoId: string,
    private readonly moments: readonly ReplayMoment[],
    private readonly signal?: AbortSignal,
  ) {}

  private async draw(
    document: Steps,
    side: number,
  ): Promise<ImageBitmap | null> {
    for (let tries = 0; ; tries++) {
      this.signal?.throwIfAborted();
      try {
        return await pictureWith(this.photoId, document, {
          keptOnly: true,
          // No larger than the preview of a large photo is, that is enough.
          full: side > PREVIEW_SIDE,
          side,
          signal: this.signal,
        });
      } catch (error) {
        this.signal?.throwIfAborted();
        if (error instanceof NotKept) return null;
        // The photo was calculated meanwhile; or it can't be drawn at all.
        if (tries >= TRIES) return null;
        await new Promise((next) => setTimeout(next, AGAIN_MS));
      }
    }
  }

  private keep(key: string, make: () => Promise<ImageBitmap | null>) {
    const known = this.kept.get(key);
    if (known) {
      // Used last: it goes last.
      this.kept.delete(key);
      this.kept.set(key, known);
      return known;
    }
    const made = make();
    made.catch(() => {});
    this.kept.set(key, made);
    for (const [old, picture] of this.kept) {
      if (this.kept.size <= 4) break;
      this.kept.delete(old);
      picture.then((bitmap) => bitmap?.close()).catch(() => {});
    }
    return made;
  }

  /** Moment `index`, or the last before it that can be drawn. */
  async at(index: number, side: number): Promise<ImageBitmap | null> {
    for (let i = index; i >= 0; i--) {
      if (this.skipped.has(i)) continue;
      const picture = await this.keep(`${i} ${side}`, () =>
        this.draw(this.moments[i].document, side),
      );
      if (picture) return picture;
      this.skipped.add(i);
    }
    return null;
  }

  /** On the way from a moment to the next; null when the one only fades into the other. */
  async between(
    from: number,
    to: number,
    way: number,
    side: number,
  ): Promise<ImageBitmap | null> {
    if (this.skipped.has(from) || this.skipped.has(to)) return null;
    const document = documentBetween(
      this.moments[from].document,
      this.moments[to].document,
      way,
    );
    return (
      document &&
      this.keep(`${from} ${way} ${side}`, () => this.draw(document, side))
    );
  }

  close() {
    for (const picture of this.kept.values()) {
      picture.then((bitmap) => bitmap?.close()).catch(() => {});
    }
    this.kept.clear();
  }
}

/** The longer side of the pictures changes are found in. */
const SMALL = 192;

/** Where each moment asked for, one after another, is another than the one asked for before it. */
function changesIn(moments: Moments, side: number) {
  let at = -1;
  let last: SmallPicture | null = null;
  let changed: ReplayView | null = null;
  return async (index: number): Promise<ReplayView | null> => {
    // Asked for at every frame, it stays among those kept.
    const picture = await moments.at(index, side);
    if (index === at) return changed;
    at = index;
    const small = picture && smallOf(picture, SMALL);
    changed = last && small && changedPart(last, small);
    last = small;
    return changed;
  };
}

/** How a photo was made, as an MP4 of the length asked for. Throws, saying why, when there is nothing to show or the device makes no video. */
export async function workVideo(
  photoId: string,
  settings: WorkVideoSettings,
  { signal, onDone }: WorkVideoHow = {},
): Promise<MadeWorkVideo> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const list = workMoments(photoId);
  if (list.length < 2) {
    throw new Error(translate('Nothing was done to this photo yet.'));
  }
  const asked = askedSize(layerFrame(photo), settings.short);
  const size = await videoSizeFor(asked, FPS, settings.quality);
  const frames = replayFrames(list.length, {
    seconds: settings.seconds,
    fps: FPS,
  });
  const moments = new Moments(photoId, list, signal);
  const long = Math.max(size.width, size.height);
  const side = Math.ceil(settings.follow ? long * CLOSER : long);
  let drawn = '';
  try {
    const changeOf = changesIn(moments, side);
    const viewAt = settings.follow ? followedView(frames) : null;
    const blob = await encodeVideo({
      ...size,
      fps: FPS,
      quality: settings.quality,
      count: frames.length,
      draw: async (f, context) => {
        signal?.throwIfAborted();
        onDone?.(f + 1, frames.length);
        const { from, to, way } = frames[f];
        const view = viewAt?.(f, await changeOf(to)) ?? null;
        const step = Math.round(way * STEPS) / STEPS;
        const key = `${from} ${to} ${way} ${view ? Object.values(view) : ''}`;
        // What stays is on the canvas still.
        if (key === drawn) return;
        drawn = key;
        const on =
          way > 0 && step > 0 && step < 1
            ? await moments.between(from, to, step, side)
            : null;
        const pictures: [ImageBitmap | null, number][] = on
          ? [[on, 1]]
          : way > 0
            ? [
                [await moments.at(from, side), 1],
                [await moments.at(to, side), way],
              ]
            : [[await moments.at(from, side), 1]];
        paint(context, size, view, pictures);
      },
    });
    const isSmaller = size.width < asked.width || size.height < asked.height;
    return {
      blob,
      name: `${stripExtension(photo.name)} making.mp4`,
      seconds: frames.length / FPS,
      edits: list.length - 1,
      skipped: moments.skipped.size,
      ...(isSmaller ? { smaller: videoSmaller(asked, size) } : {}),
    };
  } finally {
    moments.close();
  }
}

/** Lays pictures one over another as the view has them, each in its own shape in the middle. */
function paint(
  context: OffscreenCanvasRenderingContext2D,
  { width, height }: Size,
  view: ReplayView | null,
  pictures: readonly [picture: ImageBitmap | null, shows: number][],
) {
  context.fillStyle = ROUND;
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = 'high';
  if (view) {
    context.scale(1 / view.width, 1 / view.height);
    context.translate(-view.x * width, -view.y * height);
  }
  for (const [picture, shows] of pictures) {
    if (!picture) continue;
    const by = Math.min(width / picture.width, height / picture.height);
    const [w, h] = [picture.width * by, picture.height * by];
    const [x, y] = [(width - w) / 2, (height - h) / 2];
    context.globalAlpha = shows;
    // Where it is clear, white, as in a JPEG.
    context.fillStyle = '#ffffff';
    context.fillRect(x, y, w, h);
    context.drawImage(picture, x, y, w, h);
  }
}
