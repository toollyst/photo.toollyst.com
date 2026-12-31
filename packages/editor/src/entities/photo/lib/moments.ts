import {
  AUDIO_TOOL,
  audioMix,
  momentKey,
  type PhotoDocument,
  type Timeline,
  timelinePlan,
  videoMoments,
} from '@photo/doc';
import { renderEngine, type Size, VIEW_TRACK, viewAt } from '@photo/engine';

import {
  decodeAudio,
  type MixedSound,
  mixAudio,
} from '../../../shared/lib/audio';
import {
  framePng,
  readVideo,
  type VideoReader,
} from '../../../shared/lib/video-frames';
import { addAsset, assetBlob, forgetAssets } from '../model/assets';
import { usePhotoStore } from '../model/store';
import { type PieceSet, Pieces } from './pieces';
import { throughView } from './through-view';

/*
 * A moment of a photo's video timeline, drawn whole: the document as its
 * tracks have it then, each video clip showing its frame of then, seen
 * through the view; of the same few pictures it is played by (`Pieces`),
 * where it can be, only finer. What a video is saved from.
 */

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
  const pieces = new Pieces();
  /** What lays each moment of the same few pictures, where that can be. */
  let laid: Promise<PieceSet | null> | undefined;
  const readers = new Map<string, Promise<VideoReader>>();
  const readerOf = (videoId: string) => {
    let reader = readers.get(videoId);
    if (!reader) {
      const blob = assetBlob(videoId);
      reader = blob
        ? readVideo(blob)
        : Promise.reject(new Error('A video of this photo is missing.'));
      readers.set(videoId, reader);
    }
    return reader;
  };
  /** Each video layer's frame at `t`, as assets for this moment. */
  const stillsAt = async (
    photo: Parameters<typeof videoMoments>[0],
    t: number,
  ) => {
    const stills = new Map<string, string>();
    for (const moment of videoMoments(photo, t)) {
      const reader = await readerOf(moment.video);
      const still = await reader.frameAt(moment.seconds);
      stills.set(moment.stepId, addAsset(await framePng(still)));
      still.close();
    }
    return stills;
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
    const stills = await stillsAt(photo, t);
    const painted = await renderEngine
      .paint(photoId, timelinePlan(photo, t, frame, stills))
      .finally(() => forgetAssets(stills.values()));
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
      for (const reader of readers.values()) {
        reader.then((open) => open.close()).catch(() => undefined);
      }
    },
  };
}

/**
 * The video's sound: each audio layer's and video layer's, decoded and
 * mixed; none when nothing sounds. A video file without
 * sound is silent; a sound file that won't decode is an error.
 */
export async function timelineSound(
  photo: Parameters<typeof audioMix>[0],
  duration: number,
): Promise<AudioBuffer | undefined> {
  const pieces = audioMix(photo);
  if (!pieces.length) return undefined;
  const decoded = new Map<string, Promise<AudioBuffer | null>>();
  const sounds: MixedSound[] = [];
  for (const piece of pieces) {
    const isAudio =
      photo.steps.find((step) => step.id === piece.stepId)?.toolId ===
      AUDIO_TOOL;
    let sound = decoded.get(piece.asset);
    if (!sound) {
      const blob = assetBlob(piece.asset);
      sound = blob
        ? decodeAudio(blob).catch((error) => {
            if (isAudio) throw error;
            return null;
          })
        : isAudio
          ? Promise.reject(new Error('A sound of this photo is missing.'))
          : Promise.resolve(null);
      decoded.set(piece.asset, sound);
    }
    const buffer = await sound;
    if (buffer) sounds.push({ ...piece, sound: buffer });
  }
  if (!sounds.length) return undefined;
  return mixAudio(sounds, duration);
}
