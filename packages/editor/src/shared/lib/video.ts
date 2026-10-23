import {
  type Mp4Audio,
  type Mp4Codec,
  type Mp4Frame,
  writeMp4,
} from '@photo/engine';

import { deviceTitle } from '../host';
import { translate } from '../i18n';

/*
 * A video made in the browser: each frame drawn on a canvas by the caller,
 * encoded by WebCodecs (H.264, or VP9 where it has no H.264) and written
 * in an MP4 by the engine's `writeMp4`, with its sound if it has one.
 * Lightroom's slideshow and the video timeline both make theirs here.
 */

type Codec = { codec: Mp4Codec; config: VideoEncoderConfig };

/** The first codec this browser encodes at the size: H.264, then VP9. */
async function pickCodec(
  width: number,
  height: number,
  fps: number,
  quality: number,
): Promise<Codec> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error(
      translate('{device} can’t make videos.', {
        device: translate(deviceTitle()),
      }),
    );
  }
  // Bits a pixel a frame, from 0.02 to 0.3.
  const bitrate = Math.round(
    width * height * fps * (0.02 + (0.28 * quality) / 100),
  );
  const common = { width, height, framerate: fps, bitrate };
  const tries: Codec[] = [
    {
      codec: 'avc',
      config: { ...common, codec: 'avc1.640033', avc: { format: 'avc' } },
    },
    { codec: 'vp9', config: { ...common, codec: 'vp09.00.50.08' } },
  ];
  for (const each of tries) {
    const support = await VideoEncoder.isConfigSupported(each.config).catch(
      () => null,
    );
    if (support?.supported) return each;
  }
  throw new Error(
    translate('{device} can’t make videos of this size.', {
      device: translate(deviceTitle()),
    }),
  );
}

export type VideoPlan = {
  /** Even numbers of pixels. */
  width: number;
  height: number;
  fps: number;
  /** 0–100. */
  quality: number;
  /** How many frames. */
  count: number;
  /** Draws frame `index` on the video's canvas. */
  draw: (
    index: number,
    context: OffscreenCanvasRenderingContext2D,
  ) => void | Promise<void>;
  /** Its sound, encoded (`encodeAudio`). */
  audio?: Mp4Audio;
};

/** The frames `plan` draws, as an MP4. Throws when the browser can't make it. */
export async function encodeVideo(plan: VideoPlan): Promise<Blob> {
  const { width, height, fps } = plan;
  const picked = await pickCodec(width, height, fps, plan.quality);
  const frames: Mp4Frame[] = [];
  let description: Uint8Array | undefined;
  let failed: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, key: chunk.type === 'key' });
      const given = meta?.decoderConfig?.description;
      if (given && !description) {
        description = (
          ArrayBuffer.isView(given)
            ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength)
            : new Uint8Array(given)
        ).slice();
      }
    },
    error: (error) => {
      failed = error instanceof Error ? error : new Error(String(error));
    },
  });
  encoder.configure(picked.config);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas to make a video on.');
  const tick = 1_000_000 / fps;
  for (let f = 0; f < plan.count; f++) {
    if (failed) break;
    context.save();
    await plan.draw(f, context);
    context.restore();
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round(f * tick),
      duration: Math.round(tick),
    });
    // A key frame every two seconds, for seeking.
    encoder.encode(frame, { keyFrame: f % Math.round(fps * 2) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 4) {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
  }
  await encoder.flush().catch(() => undefined);
  encoder.close();
  if (failed) throw failed;
  const file = writeMp4(
    {
      codec: picked.codec,
      width,
      height,
      fps,
      description,
      vp9: { profile: 0, level: 50 },
      frames,
    },
    plan.audio,
  );
  return new Blob([file], { type: 'video/mp4' });
}
