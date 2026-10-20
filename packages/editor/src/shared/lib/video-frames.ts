/*
 * A video file's frames, read by the browser's own <video> (the window's
 * decoders, H.264 where it has them, VP8, VP9, AV1): its size and length,
 * and the frame at a moment as pixels. One seek at a time.
 */

/** Whether a file is a video this reads. */
export const isVideoFile = (file: { name: string; type: string }) =>
  file.type.startsWith('video/') || /\.(mp4|m4v|mov|webm)$/i.test(file.name);

export type VideoReader = {
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  /** The frame showing at `seconds` (held at the last past the end). */
  frameAt: (seconds: number) => Promise<ImageBitmap>;
  close: () => void;
};

/** Waits for `event` on the video, or fails when it can't be read. */
const once = (video: HTMLVideoElement, event: 'loadeddata' | 'seeked') =>
  new Promise<void>((resolve, reject) => {
    const done = () => {
      video.removeEventListener(event, done);
      video.removeEventListener('error', failed);
      resolve();
    };
    const failed = () => {
      video.removeEventListener(event, done);
      video.removeEventListener('error', failed);
      reject(new Error('This video can’t be read here.'));
    };
    video.addEventListener(event, done);
    video.addEventListener('error', failed);
  });

/**
 * The frame at the video's time, once it has its pixels: a seek may land
 * before them (Chromium says it has the data a moment before its frame is
 * there to read).
 */
async function frameOf(video: HTMLVideoElement): Promise<ImageBitmap> {
  const waitUntil = performance.now() + 5000;
  for (;;) {
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      try {
        return await createImageBitmap(video);
      } catch (error) {
        if (performance.now() > waitUntil) throw error;
      }
    } else if (performance.now() > waitUntil) {
      throw new Error('This video’s frame didn’t come.');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Opens a video file to read its frames. Throws when the browser can't play it. */
export async function readVideo(blob: Blob): Promise<VideoReader> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const url = URL.createObjectURL(blob);
  const close = () => {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  };
  try {
    const loaded = once(video, 'loadeddata');
    video.src = url;
    await loaded;
    // A recorded WebM knows its length only once read to the end.
    if (!Number.isFinite(video.duration)) {
      const end = once(video, 'seeked');
      video.currentTime = Number.MAX_SAFE_INTEGER;
      await end;
      const back = once(video, 'seeked');
      video.currentTime = 0;
      await back;
    }
  } catch (error) {
    close();
    throw error;
  }
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  let turn: Promise<unknown> = Promise.resolve();
  const frameAt = (seconds: number) => {
    const next = turn.then(async () => {
      const at = Math.min(Math.max(0, seconds), Math.max(0, duration - 0.001));
      if (Math.abs(video.currentTime - at) > 0.0005) {
        const seeked = once(video, 'seeked');
        video.currentTime = at;
        await seeked;
      }
      return frameOf(video);
    });
    turn = next.catch(() => undefined);
    return next;
  };
  return {
    width: video.videoWidth,
    height: video.videoHeight,
    duration,
    frameAt,
    close,
  };
}

/** A frame as a PNG file, for an asset. */
export async function framePng(frame: ImageBitmap): Promise<Blob> {
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.drawImage(frame, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}
