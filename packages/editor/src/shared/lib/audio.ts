import {
  type MediaMix,
  MIX_RATE,
  type Mp4Audio,
  type Mp4AudioCodec,
  type Mp4AudioFrame,
} from '@photo/engine';

import { deviceTitle } from '../host';
import { translate } from '../i18n';

/** Why no sound can be made here: the device can't encode one. */
const noSound = () =>
  new Error(
    translate('{device} can’t make the video’s sound.', {
      device: translate(deviceTitle()),
    }),
  );

/*
 * A video's sound, made in the browser: read a little at a time as the
 * engine mixes it, and encoded by WebCodecs (AAC, or Opus where it has no
 * AAC) for the engine's `writeMp4`, so that an hour of it is never held.
 */

/** Whether a file is a sound this opens. */
export const isAudioFile = (file: { name: string; type: string }) =>
  file.type.startsWith('audio/') ||
  (!file.type.startsWith('video/') &&
    /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff|aifc)$/i.test(file.name));

/** Samples a second, of the mix and of the file. */
const RATE = MIX_RATE;
const CHANNELS = 2;

type Picked = { codec: Mp4AudioCodec; config: AudioEncoderConfig };

/** The first codec this browser encodes: AAC, then Opus. */
async function pickCodec(): Promise<Picked> {
  if (typeof AudioEncoder === 'undefined') {
    throw noSound();
  }
  const common = { sampleRate: RATE, numberOfChannels: CHANNELS };
  const tries: Picked[] = [
    {
      codec: 'aac',
      config: { ...common, codec: 'mp4a.40.2', bitrate: 192_000 },
    },
    { codec: 'opus', config: { ...common, codec: 'opus', bitrate: 128_000 } },
  ];
  for (const each of tries) {
    const support = await AudioEncoder.isConfigSupported(each.config).catch(
      () => null,
    );
    if (support?.supported) return each;
  }
  throw noSound();
}

/** How many samples a frame of each codec plays when the encoder doesn't say. */
const FRAME_SAMPLES: Record<Mp4AudioCodec, number> = { aac: 1024, opus: 960 };

/** Samples read and handed to the encoder at a time: half a second. */
const BLOCK = RATE / 2;

/** `seconds` of a mix encoded for an MP4. Throws when the browser can't encode sound. */
export async function encodeAudio(
  mix: Pick<MediaMix, 'read'>,
  seconds: number,
  signal?: AbortSignal,
): Promise<Mp4Audio> {
  const picked = await pickCodec();
  const frames: Mp4AudioFrame[] = [];
  let description: Uint8Array | undefined;
  let failed: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({
        data,
        samples: chunk.duration
          ? Math.round((chunk.duration * RATE) / 1_000_000)
          : FRAME_SAMPLES[picked.codec],
      });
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
  const total = Math.max(1, Math.round(seconds * RATE));
  try {
    for (let at = 0; at < total && !failed; at += BLOCK) {
      signal?.throwIfAborted();
      const count = Math.min(BLOCK, total - at);
      const sound = await mix.read(at, count);
      // Planar: each channel's samples after the one before.
      const planar = new Float32Array(count * CHANNELS);
      sound?.forEach((channel, c) => {
        // Louder than a file can be, it is held there.
        for (let i = 0; i < count; i++) {
          planar[c * count + i] = Math.min(1, Math.max(-1, channel[i]));
        }
      });
      const data = new AudioData({
        format: 'f32-planar',
        sampleRate: RATE,
        numberOfFrames: count,
        numberOfChannels: CHANNELS,
        timestamp: Math.round((at / RATE) * 1_000_000),
        data: planar,
      });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush().catch(() => undefined);
  } finally {
    encoder.close();
  }
  if (failed) throw failed;
  return {
    codec: picked.codec,
    sampleRate: RATE,
    channels: CHANNELS,
    description,
    frames,
  };
}
