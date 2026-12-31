import { timelineOf } from '@photo/doc';
import {
  encodeGif,
  frameCount,
  MAX_CANVAS,
  renderEngine,
  type Size,
} from '@photo/engine';

import {
  layerFrame,
  momentPainter,
  timelineSound,
  usePhotoStore,
} from '../../../entities/photo';
import { encodeAudio } from '../../../shared/lib/audio';
import { stripExtension } from '../../../shared/lib/format';
import { type Smaller, videoSmaller } from '../../../shared/lib/smaller';
import { encodeVideo, videoSizeFor } from '../../../shared/lib/video';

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

/**
 * The photo's video, full size or its timeline's, as `format` (its own
 * setting by default); `smaller` when the device's encoder made it smaller
 * than asked.
 */
export async function timelineFile(
  photoId: string,
  format?: 'mp4' | 'gif',
): Promise<{ blob: Blob; name: string; smaller?: Smaller }> {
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
  const count = frameCount(timeline.duration, timeline.fps);
  const painter = momentPainter(photoId, timeline, frame, size);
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
      };
    }
    const sound = await timelineSound(photo, timeline.duration);
    const audio = sound && (await encodeAudio(sound));
    const blob = await encodeVideo({
      ...size,
      audio,
      fps: timeline.fps,
      quality: timeline.quality,
      count,
      draw: (f, context) => painter.paint(f / timeline.fps, context),
    });
    return { blob, name: `${base}.mp4`, ...smaller };
  } finally {
    painter.close();
  }
}

function sameBytes(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
