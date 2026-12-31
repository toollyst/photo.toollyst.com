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
import { pixelsOf } from './drawn-pixels';

/*
 * A moment of a photo's video timeline, drawn whole: the document as its
 * tracks have it then, each video clip showing its frame of then, seen
 * through the view. What a video is saved from, and what is played where a
 * picture for each layer won't do.
 */

type Surface = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

/** Draws a picture of `frame` through the view on a canvas of `size`: panned, zoomed, turned, and covered by the color it fades with. */
export function throughView(
  context: Surface,
  state: ReturnType<typeof viewAt>,
  {
    frame,
    size,
    fadeColor,
    draw,
  }: {
    frame: Size;
    size: Size;
    fadeColor: string;
    /** Draws the picture, in the frame's own pixels. */
    draw: () => void;
  },
) {
  context.fillStyle = '#000000';
  context.fillRect(0, 0, size.width, size.height);
  // The view's middle, moved, seen larger and turned, fills the video.
  const scale = state.scale / 100;
  context.translate(size.width / 2, size.height / 2);
  context.rotate((state.rotation * Math.PI) / 180);
  context.scale(
    (scale * size.width) / frame.width,
    (scale * size.height) / frame.height,
  );
  context.translate(
    -(0.5 + state.x) * frame.width,
    -(0.5 + state.y) * frame.height,
  );
  context.imageSmoothingQuality = 'high';
  draw();
  context.setTransform(1, 0, 0, 1, 0, 0);
  if (state.cover > 0) {
    context.globalAlpha = Math.min(1, state.cover);
    context.fillStyle = fadeColor;
    context.fillRect(0, 0, size.width, size.height);
    context.globalAlpha = 1;
  }
}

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
  const pictureAt = async (t: number) => {
    const photo = trial ?? usePhotoStore.getState().photos[photoId];
    if (!photo) throw new Error('This photo is not open.');
    const key = momentKey(photo, t);
    if (drawn?.key === key) return drawn.picture;
    const stills = await stillsAt(photo, t);
    const report = await renderEngine
      .bake(photoId, timelinePlan(photo, t, frame, stills))
      .finally(() => forgetAssets(stills.values()));
    const pixels = report
      ? await pixelsOf(report.blob, report.frame ?? frame, report)
      : new ImageData(frame.width, frame.height);
    const picture = await createImageBitmap(pixels);
    drawn?.picture.close();
    drawn = { key, picture };
    return picture;
  };
  return {
    async paint(t: number, context: OffscreenCanvasRenderingContext2D) {
      const picture = await pictureAt(t);
      throughView(context, viewAt(view, t, timeline.duration), {
        frame,
        size,
        fadeColor: timeline.fadeColor,
        draw: () => context.drawImage(picture, 0, 0),
      });
    },
    close: () => {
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
