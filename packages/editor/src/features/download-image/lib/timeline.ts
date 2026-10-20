import { momentKey, type Timeline, timelineOf, timelinePlan } from '@photo/doc';
import {
  encodeGif,
  frameCount,
  renderEngine,
  type Size,
  VIEW_TRACK,
  viewAt,
} from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';
import { stripExtension } from '../../../shared/lib/format';
import { encodeVideo } from '../../../shared/lib/video';
import { pixelsOf } from './pixels';

/*
 * A photo's video timeline as a file, as Photoshop's Render Video: each
 * moment the document as its tracks have it then (doc's `timelinePlan`),
 * drawn whole by the render worker (once for a stretch where nothing
 * moves), then seen through the view (panned, zoomed, turned, faded to its
 * color) at the video's size, encoded as an MP4 or an animated GIF.
 */

/** Video encoders take up to 4096 pixels a side. */
const LONGEST = 4096;

/** The video's size: the picture's, or `height` tall in its shape; even, in reach. */
function videoSize(frame: Size, height: number | null): Size {
  let h = height ?? frame.height;
  let w = (frame.width * h) / frame.height;
  const over = Math.max(w, h) / LONGEST;
  if (over > 1) {
    w /= over;
    h /= over;
  }
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return { width: even(w), height: even(h) };
}

/** Draws each moment of `timeline` on a canvas the video's size. */
function momentPainter(
  photoId: string,
  timeline: Timeline,
  frame: Size,
  size: Size,
) {
  const view = timeline.tracks.find((track) => track.id === VIEW_TRACK);
  let drawn: { key: string; picture: ImageBitmap } | null = null;
  const pictureAt = async (t: number) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) throw new Error('This photo is not open.');
    const key = momentKey(photo, t);
    if (drawn?.key === key) return drawn.picture;
    const report = await renderEngine.bake(
      photoId,
      timelinePlan(photo, t, frame),
    );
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
    close: () => drawn?.picture.close(),
  };
}

/** The photo's video, full size or its timeline's, as `format` (its own setting by default). */
export async function timelineFile(
  photoId: string,
  format?: 'mp4' | 'gif',
): Promise<{ blob: Blob; name: string }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const found = timelineOf(photo);
  if (!found) throw new Error('This photo has no video timeline.');
  const { timeline } = found;
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  const frame = layerFrame(photo);
  const size = videoSize(frame, timeline.height);
  const count = frameCount(timeline.duration, timeline.fps);
  const painter = momentPainter(photoId, timeline, frame, size);
  const base = stripExtension(photo.name);
  try {
    if ((format ?? timeline.format) === 'gif') {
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
    const blob = await encodeVideo({
      ...size,
      fps: timeline.fps,
      quality: timeline.quality,
      count,
      draw: (f, context) => painter.paint(f / timeline.fps, context),
    });
    return { blob, name: `${base}.mp4` };
  } finally {
    painter.close();
  }
}

function sameBytes(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
