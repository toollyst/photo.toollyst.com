import type { Mp4Audio, Mp4AudioCodec, Mp4AudioFrame } from '@photo/engine';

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
 * A video's sound, made in the browser: each sound decoded by Web Audio,
 * mixed where and as loud as the timeline says (an offline audio graph:
 * each a source from its in point, through a gain that fades it), then
 * encoded by WebCodecs (AAC, or Opus where it has no AAC) for the engine's
 * `writeMp4`.
 */

/** Whether a file is a sound this opens. */
export const isAudioFile = (file: { name: string; type: string }) =>
  file.type.startsWith('audio/') ||
  (!file.type.startsWith('video/') &&
    /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff)$/i.test(file.name));

/** Samples a second, of the mix and of the file. */
const RATE = 48_000;
const CHANNELS = 2;

/** A file's sound, at the mix's rate. Throws when it has none this browser reads. */
export async function decodeAudio(blob: Blob): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(CHANNELS, 1, RATE);
  return context.decodeAudioData(await blob.arrayBuffer());
}

/** A sound in the mix: its decoded sound and where and how it plays (seconds). */
export type MixedSound = {
  sound: AudioBuffer;
  at: number;
  from: number;
  /** Seconds on the timeline. */
  length: number;
  /** How fast it plays: 1 as recorded. */
  rate: number;
  /** 1 is as recorded. */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  /** Where its clip ends, which it fades out to. */
  end: number;
};

/** The sounds mixed into `duration` seconds of stereo. */
export async function mixAudio(
  sounds: readonly MixedSound[],
  duration: number,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(
    CHANNELS,
    Math.max(1, Math.ceil(duration * RATE)),
    RATE,
  );
  for (const each of sounds) {
    const source = context.createBufferSource();
    source.buffer = each.sound;
    source.playbackRate.value = each.rate;
    const gain = context.createGain();
    const { at, end, volume } = each;
    // In over its fade in, out over its fade out, as loud as it is between.
    const fadeIn = Math.min(each.fadeIn, end - at);
    const fadeOut = Math.min(each.fadeOut, end - at);
    gain.gain.setValueAtTime(fadeIn > 0 ? 0 : volume, at);
    if (fadeIn > 0) gain.gain.linearRampToValueAtTime(volume, at + fadeIn);
    if (fadeOut > 0) {
      gain.gain.setValueAtTime(volume, Math.max(at + fadeIn, end - fadeOut));
      gain.gain.linearRampToValueAtTime(0, end);
    }
    source.connect(gain).connect(context.destination);
    // The part of the sound it plays, counted in the sound's own seconds.
    source.start(at, each.from, each.length * each.rate);
  }
  return context.startRendering();
}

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

/** Samples handed to the encoder at a time: a tenth of a second. */
const BLOCK = RATE / 10;

/** The mix encoded for an MP4. Throws when the browser can't encode sound. */
export async function encodeAudio(mix: AudioBuffer): Promise<Mp4Audio> {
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
  const channels = Array.from({ length: CHANNELS }, (_, c) =>
    mix.getChannelData(Math.min(c, mix.numberOfChannels - 1)),
  );
  for (let at = 0; at < mix.length && !failed; at += BLOCK) {
    const count = Math.min(BLOCK, mix.length - at);
    // Planar: each channel's samples after the one before.
    const planar = new Float32Array(count * CHANNELS);
    channels.forEach((channel, c) => {
      planar.set(channel.subarray(at, at + count), c * count);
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
  encoder.close();
  if (failed) throw failed;
  return {
    codec: picked.codec,
    sampleRate: RATE,
    channels: CHANNELS,
    description,
    frames,
  };
}
