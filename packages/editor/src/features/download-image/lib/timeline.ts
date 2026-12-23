import {
  AUDIO_TOOL,
  audioMix,
  momentKey,
  type Timeline,
  timelineOf,
  timelinePlan,
  videoMoments,
} from '@photo/doc';
import {
  encodeGif,
  frameCount,
  MAX_CANVAS,
  renderEngine,
  type Size,
  type StepFailure,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';

import {
  addAsset,
  assetBlob,
  drawBake,
  forgetAssets,
  gatherNotDrawn,
  layerFrame,
  type NotDrawn,
  usePhotoStore,
} from '../../../entities/photo';
import {
  decodeAudio,
  encodeAudio,
  type MixedSound,
  mixAudio,
} from '../../../shared/lib/audio';
import { stripExtension } from '../../../shared/lib/format';
import { type Smaller, videoSmaller } from '../../../shared/lib/smaller';
import { encodeVideo, videoSizeFor } from '../../../shared/lib/video';
import {
  framePng,
  readVideo,
  type VideoReader,
} from '../../../shared/lib/video-frames';
import { pixelsOf } from './pixels';

/*
 * A photo's video timeline as a file, as Photoshop's Render Video: each
 * moment the document as its tracks have it then (doc's `timelinePlan`),
 * each video clip showing its frame of then (read by the window, handed to
 * the worker for that moment only), drawn whole by the render worker (once
 * for a stretch where nothing moves), then seen through the view (panned, zoomed, turned, faded to its
 * color) at the video's size, encoded as an MP4 (with the sound of its
 * audio and video layers, mixed as `audioMix` says) or an animated GIF.
 */

/**
 * The video's size: the picture's, or `height` tall in its shape; even,
 * and within a canvas (MAX_CANVAS a side, what its frames are drawn on).
 * An MP4 is then as large as the device's encoder makes (`videoSizeFor`);
 * a GIF has no limit of its own below that (65,535 a side).
 */
function videoSize(frame: Size, height: number | null): Size {
  let h = height ?? frame.height;
  let w = (frame.width * h) / frame.height;
  const over = Math.max(w, h) / MAX_CANVAS;
  if (over > 1) {
    w /= over;
    h /= over;
  }
  const even = (n: number) =>
    Math.min(MAX_CANVAS, Math.max(2, Math.round(n / 2) * 2));
  return { width: even(w), height: even(h) };
}

/** Draws each moment of `timeline` on a canvas the video's size. */
function momentPainter(
  photoId: string,
  timeline: Timeline,
  frame: Size,
  size: Size,
  onFailed: (failed: StepFailure[]) => void,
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
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) throw new Error('This photo is not open.');
    const key = momentKey(photo, t);
    if (drawn?.key === key) return drawn.picture;
    const stills = await stillsAt(photo, t);
    const report = await drawBake(
      photoId,
      timelinePlan(photo, t, frame, stills),
      onFailed,
    ).finally(() => forgetAssets(stills.values()));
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
      const state = viewAt(view, t, timeline.duration);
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
      context.drawImage(picture, 0, 0);
      context.setTransform(1, 0, 0, 1, 0, 0);
      if (state.cover > 0) {
        context.globalAlpha = Math.min(1, state.cover);
        context.fillStyle = timeline.fadeColor;
        context.fillRect(0, 0, size.width, size.height);
        context.globalAlpha = 1;
      }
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
 * mixed, then encoded; none when nothing sounds. A video file without
 * sound is silent; a sound file that won't decode is an error.
 */
async function soundtrack(
  photo: Parameters<typeof audioMix>[0],
  duration: number,
) {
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
  return encodeAudio(await mixAudio(sounds, duration));
}

/**
 * The photo's video, full size or its timeline's, as `format` (its own
 * setting by default); `smaller` when the device's encoder made it smaller
 * than asked.
 */
export async function timelineFile(
  photoId: string,
  format?: 'mp4' | 'gif',
): Promise<{
  blob: Blob;
  name: string;
  smaller?: Smaller;
  notIn: NotDrawn[];
}> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const found = timelineOf(photo);
  if (!found) throw new Error('This photo has no video timeline.');
  const { timeline } = found;
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  const frame = layerFrame(photo);
  const gif = (format ?? timeline.format) === 'gif';
  const asked = videoSize(frame, timeline.height);
  // An MP4 as large as this device's encoder makes one, said when smaller.
  const size = gif
    ? asked
    : await videoSizeFor(asked, timeline.fps, timeline.quality);
  const smaller =
    size.width < asked.width || size.height < asked.height
      ? { smaller: videoSmaller(asked, size) }
      : {};
  const apart = gatherNotDrawn(photo);
  const count = frameCount(timeline.duration, timeline.fps);
  const painter = momentPainter(photoId, timeline, frame, size, apart.failed);
  const base = stripExtension(photo.name);
  try {
    if (gif) {
      const canvas = new OffscreenCanvas(size.width, size.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('This device can’t draw a canvas.');
      const frames: {
        data: Uint8ClampedArray;
        width: number;
        height: number;
        delay: number;
      }[] = [];
      for (let f = 0; f < count; f++) {
        await painter.paint(f / timeline.fps, context);
        const { data } = context.getImageData(0, 0, size.width, size.height);
        // GIF counts in hundredths: each frame ends where its time says.
        const delay =
          Math.round((f + 1) * (100 / timeline.fps)) * 10 -
          Math.round(f * (100 / timeline.fps)) * 10;
        const last = frames.at(-1);
        if (last && sameBytes(last.data, data)) last.delay += delay;
        else frames.push({ data, ...size, delay });
      }
      const bytes = encodeGif(frames, { loop: 0, dither: true });
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: 'image/gif' }),
        name: `${base}.gif`,
        notIn: apart.layers(),
      };
    }
    const audio = await soundtrack(photo, timeline.duration);
    const blob = await encodeVideo({
      ...size,
      audio,
      fps: timeline.fps,
      quality: timeline.quality,
      count,
      draw: (f, context) => painter.paint(f / timeline.fps, context),
    });
    return { blob, name: `${base}.mp4`, ...smaller, notIn: apart.layers() };
  } finally {
    painter.close();
  }
}

function sameBytes(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
