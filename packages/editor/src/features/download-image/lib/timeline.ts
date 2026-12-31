import { timelineOf } from '@photo/doc';
import { frameCount, MAX_CANVAS, renderEngine, type Size } from '@photo/engine';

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
 * each video clip showing its frame of then (decoded in turn by the media
 * worker), laid of the pictures it is played by, or drawn whole by the
 * render worker where it can't be, then seen through the view (panned, zoomed, turned, faded to its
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

/** Moments of a video its GIF takes its colors from. */
const LOOKS = 24;

/** How a file made a frame at a time goes on, and how it is called off. */
export type Making = {
  signal?: AbortSignal;
  onFrame?: (done: number, total: number) => void;
};

/**
 * The photo's video, full size or its timeline's, as `format` (its own
 * setting by default); `smaller` when the device's encoder made it smaller
 * than asked.
 */
export async function timelineFile(
  photoId: string,
  format?: 'mp4' | 'gif',
  making: Making = {},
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
      const pictureAt = async (f: number) => {
        making.signal?.throwIfAborted();
        await painter.paint(f / timeline.fps, context);
        return context.getImageData(0, 0, size.width, size.height).data;
      };
      const looks = Math.min(count, LOOKS);
      const file = renderEngine.makeGif({
        ...size,
        loop: 0,
        dither: true,
        count,
        looks,
      });
      try {
        for (let i = 0; i < looks; i++) {
          await file.look(await pictureAt(Math.floor((i * count) / looks)));
        }
        for (let f = 0; f < count; f++) {
          // GIF counts in hundredths: each frame ends where its time says.
          const delay =
            Math.round((f + 1) * (100 / timeline.fps)) * 10 -
            Math.round(f * (100 / timeline.fps)) * 10;
          await file.add(await pictureAt(f), delay);
          making.onFrame?.(f + 1, count);
        }
        return {
          blob: new Blob([await file.done()], { type: 'image/gif' }),
          name: `${base}.gif`,
        };
      } finally {
        file.close();
      }
    }
    const sound = await timelineSound(photo);
    const audio =
      sound &&
      (await encodeAudio(sound, timeline.duration, making.signal).finally(
        sound.close,
      ));
    const blob = await encodeVideo({
      ...size,
      ...(audio ? { audio } : {}),
      fps: timeline.fps,
      quality: timeline.quality,
      count,
      draw: async (f, context) => {
        making.signal?.throwIfAborted();
        await painter.paint(f / timeline.fps, context);
        making.onFrame?.(f + 1, count);
      },
    });
    return { blob, name: `${base}.mp4`, ...smaller };
  } finally {
    painter.close();
  }
}
