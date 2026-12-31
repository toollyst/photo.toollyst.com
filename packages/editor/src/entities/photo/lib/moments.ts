import {
  AUDIO_TOOL,
  audioMix,
  momentKey,
  type PhotoDocument,
  type Timeline,
  timelinePlan,
  videoMoments,
} from '@photo/doc';
import {
  type MediaFile,
  type MediaLane,
  type MediaMix,
  renderEngine,
  type Size,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';

import { frameBmp } from '../../../shared/lib/video-frames';
import { addAsset, assetBlob, forgetAssets } from '../model/assets';
import { usePhotoStore } from '../model/store';
import { MediaMissing } from './media-missing';
import { type PieceSet, Pieces } from './pieces';
import { throughView } from './through-view';

/*
 * A moment of a photo's video timeline, drawn whole: the document as its
 * tracks have it then, each video clip showing its frame of then, seen
 * through the view; of the same few pictures it is played by (`Pieces`),
 * where it can be, only finer. What a video is saved from.
 */

/** How many frames of its videos are asked for at once. */
const AHEAD = 6;

/** Draws each moment of `timeline` on a canvas the video's size. */
export function momentPainter(
  photoId: string,
  timeline: Timeline,
  frame: Size,
  size: Size,
  /** The photo as something not done yet would have it; the open one when left out. */
  trial?: PhotoDocument,
) {
  const view = timeline.tracks.find((track) => track.id === VIEW_TRACK);
  let drawn: { key: string; picture: ImageBitmap } | null = null;
  const pieces = new Pieces(undefined, true);
  /** What lays each moment of the same few pictures, where that can be. */
  let laid: Promise<PieceSet | null> | undefined;
  const lanes = new Map<
    string,
    Promise<{ file: MediaFile; lane: MediaLane }>
  >();
  const laneOf = (stepId: string, videoId: string) => {
    let lane = lanes.get(stepId);
    if (!lane) {
      const blob = assetBlob(videoId);
      lane = blob
        ? renderEngine
            .openMedia(blob)
            .then((file) => ({ file, lane: file.lane() }))
        : Promise.reject(new MediaMissing());
      lanes.set(stepId, lane);
    }
    return lane;
  };
  /** The picture each video layer had last, and when in its file it is from. */
  const stills = new Map<string, { at: number; asset: string }>();
  /** Each video layer's frame at `t`, as assets till the next. */
  const stillsAt = async (photo: PhotoDocument, t: number) => {
    const now = new Map<string, string>();
    for (const { stepId, video, seconds } of videoMoments(photo, t)) {
      const { lane } = await laneOf(stepId, video);
      const before = stills.get(stepId);
      const frame = await lane.frame(seconds, before?.at ?? null);
      if (frame?.picture) {
        if (before) forgetAssets([before.asset]);
        const asset = addAsset(frameBmp(frame.picture));
        stills.set(stepId, { at: frame.at, asset });
        frame.picture.close();
      }
      const still = stills.get(stepId);
      if (still) now.set(stepId, still.asset);
    }
    return now;
  };
  const photoNow = () => {
    const photo = trial ?? usePhotoStore.getState().photos[photoId];
    if (!photo) throw new Error('This photo is not open.');
    return photo;
  };
  const pictureAt = async (t: number) => {
    const photo = photoNow();
    const key = momentKey(photo, t);
    if (drawn?.key === key) return drawn.picture;
    const painted = await renderEngine.paint(
      photoId,
      timelinePlan(photo, t, frame, await stillsAt(photo, t)),
    );
    if (!painted) throw new Error('This photo could not be drawn.');
    const { picture } = painted;
    drawn?.picture.close();
    drawn = { key, picture };
    return picture;
  };
  return {
    async paint(t: number, context: OffscreenCanvasRenderingContext2D) {
      laid ??= pieces.video(photoId, photoNow(), timeline, frame, size);
      const set = await laid;
      if (set) {
        // The frames after it are got ready while this one is encoded.
        const { duration, fps } = timeline;
        await set.load(
          Array.from({ length: AHEAD }, (_, i) => t + i / fps)
            .filter((time) => time < duration)
            .map((time) => ({ t: time, lap: 0 })),
        );
        set.paint(context, t);
        return;
      }
      const picture = await pictureAt(t);
      throughView(context, viewAt(view, t, timeline.duration), {
        frame,
        size,
        fadeColor: timeline.fadeColor,
        draw: () => context.drawImage(picture, 0, 0),
      });
    },
    close: () => {
      pieces.close();
      drawn?.picture.close();
      forgetAssets([...stills.values()].map(({ asset }) => asset));
      for (const each of lanes.values()) {
        each
          .then(({ file, lane }) => {
            lane.close();
            file.close();
          })
          .catch(() => {});
      }
    },
  };
}

/** Its sound, read a stretch at a time; close it when done. */
export type TimelineSound = MediaMix;

/**
 * What the timeline sounds like: each audio layer's and video layer's file
 * mixed as `audioMix` says; none when nothing sounds. A video without a
 * sound is silent; a sound that can't be read is an error where it is to
 * be saved (`strict`), and silent where it is only played.
 */
export async function timelineSound(
  photo: PhotoDocument,
  strict = true,
): Promise<TimelineSound | null> {
  const files: MediaFile[] = [];
  const close = () => {
    for (const file of files) file.close();
  };
  try {
    const opened = await Promise.all(
      audioMix(photo).map(async (piece) => {
        const isSound = photo.steps.some(
          (step) => step.id === piece.stepId && step.toolId === AUDIO_TOOL,
        );
        const blob = assetBlob(piece.asset);
        try {
          if (!blob) throw new MediaMissing();
          const file = await renderEngine.openMedia(blob);
          files.push(file);
          return file.info.sound ? [{ file, piece }] : [];
        } catch (error) {
          if (isSound && strict) throw error;
          return [];
        }
      }),
    );
    const tracks = opened.flat();
    if (!tracks.length) {
      close();
      return null;
    }
    const mix = renderEngine.mixMedia(tracks);
    return {
      read: mix.read,
      close: () => {
        mix.close();
        close();
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
