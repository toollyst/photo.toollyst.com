import type { Page } from '@playwright/test';

import { toneWav } from '../engine/agent';
import { panel } from './motion';

/*
 * Videos and sounds made in the page, for the tests of clips
 * (docs/build/items/N-12.md): each picture says which it is, in blocks of
 * black and white, and a tone sounds the first tenth of every second.
 */

export const MEDIABUNNY =
  'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';

export type FilmKind = 'mp4' | 'mov' | 'mkv' | 'webm' | 'ts';

const TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  ts: 'video/mp2t',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  aiff: 'audio/aiff',
};

export const file = (name: string, base64: string) => ({
  name,
  mimeType: TYPES[name.split('.').at(-1) ?? ''] ?? '',
  buffer: Buffer.from(base64, 'base64'),
});

/** Puts files on the timeline by its button. */
export async function put(page: Page, ...files: ReturnType<typeof file>[]) {
  const chooser = page.waitForEvent('filechooser');
  await panel(page).getByRole('button', { name: 'Video or sound' }).click();
  await (await chooser).setFiles(files);
}

/** How many blocks a picture's number is written in, and where they are on it, 0–1. */
const BITS = 10;
export const BLOCKS = Array.from(
  { length: BITS },
  (_, i) => [(i + 0.5) / BITS, 0.5] as const,
);

/** Which picture of a film these colors at `BLOCKS` are; −1 when they are none of it. */
export function numberOf(colors: readonly number[][] | null | undefined) {
  if (!colors) return -1;
  let number = 0;
  for (const [i, [r = 0, g = 0, b = 0]] of colors.entries()) {
    const light = (r + g + b) / 3;
    // Halfway between, it is two of them mixed.
    if (light > 90 && light < 165) return -1;
    if (light >= 165) number |= 1 << i;
  }
  return number;
}

/** A film of `seconds`, its pictures numbered from `first`; base64. */
export function film(
  page: Page,
  {
    kind = 'mp4',
    seconds = 2,
    fps = 30,
    first = 0,
    width = 320,
    height = 180,
    sounds = true,
  }: {
    kind?: FilmKind;
    seconds?: number;
    fps?: number;
    first?: number;
    width?: number;
    height?: number;
    sounds?: boolean;
  } = {},
): Promise<string> {
  return page.evaluate(
    async ({ url, bits, kind, seconds, fps, first, width, height, sounds }) => {
      const media = await import(url);
      const formats = {
        mp4: media.Mp4OutputFormat,
        mov: media.MovOutputFormat,
        mkv: media.MkvOutputFormat,
        webm: media.WebMOutputFormat,
        ts: media.MpegTsOutputFormat,
      };
      const output = new media.Output({
        format: new formats[kind](),
        target: new media.BufferTarget(),
      });
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const hasH264 = await media.canEncodeVideo('avc', { width, height });
      const codec = kind === 'webm' || !hasH264 ? 'vp9' : 'avc';
      const pictures = new media.CanvasSource(canvas, {
        codec,
        bitrate: 2_000_000,
        keyFrameInterval: 1,
      });
      output.addVideoTrack(pictures, { frameRate: fps });
      const rate = 48_000;
      // MPEG-TS takes AAC, which this browser may not make.
      const hasSound = sounds && kind !== 'ts';
      const tone = new media.AudioBufferSource(
        kind === 'mov'
          ? { codec: 'pcm-s16' }
          : { codec: 'opus', bitrate: 128_000 },
      );
      if (hasSound) output.addAudioTrack(tone);
      await output.start();
      const count = Math.round(seconds * fps);
      if (hasSound) {
        const buffer = new AudioBuffer({
          length: Math.round(seconds * rate),
          numberOfChannels: 2,
          sampleRate: rate,
        });
        for (const side of [0, 1]) {
          const samples = buffer.getChannelData(side);
          for (let i = 0; i < samples.length; i++) {
            const t = (i + (first / fps) * rate) / rate;
            samples[i] =
              t % 1 < 0.1 ? 0.6 * Math.sin(2 * Math.PI * 440 * t) : 0;
          }
        }
        await tone.add(buffer);
      }
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < bits; k++) {
          context.fillStyle = (first + i) & (1 << k) ? '#ffffff' : '#000000';
          context.fillRect((k * width) / bits, 0, width / bits + 1, height);
        }
        await pictures.add(i / fps, 1 / fps);
      }
      await output.finalize();
      const bytes = new Uint8Array(output.target.buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 32_768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
      }
      return btoa(text);
    },
    {
      url: MEDIABUNNY,
      bits: BITS,
      kind,
      seconds,
      fps,
      first,
      width,
      height,
      sounds,
    },
  );
}

/** A sound that is on from `from` to `to` seconds of `seconds`, in a kind of file the page can make; base64. */
export async function sound(
  page: Page,
  kind: 'wav' | 'ogg' | 'aiff',
  [seconds, from, to]: readonly [number, number, number],
): Promise<string> {
  const wav = toneWav(seconds, from, to);
  if (kind === 'wav') return wav;
  if (kind === 'aiff') return aiffOf(Buffer.from(wav, 'base64'));
  return page.evaluate(
    async ({ url, wav }) => {
      const media = await import(url);
      const input = new media.Input({
        formats: media.ALL_FORMATS,
        source: new media.BlobSource(
          await (await fetch(`data:audio/wav;base64,${wav}`)).blob(),
        ),
      });
      const output = new media.Output({
        format: new media.OggOutputFormat(),
        target: new media.BufferTarget(),
      });
      const source = new media.AudioSampleSource({
        codec: 'opus',
        bitrate: 128_000,
      });
      output.addAudioTrack(source);
      await output.start();
      const track = await input.getPrimaryAudioTrack();
      const sink = new media.AudioSampleSink(track);
      for await (const sample of sink.samples()) {
        await source.add(sample);
        sample.close();
      }
      await output.finalize();
      const bytes = new Uint8Array(output.target.buffer);
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    },
    { url: MEDIABUNNY, wav },
  );
}

/** A 16-bit WAV's sound as an AIFF. */
function aiffOf(wav: Buffer): string {
  const channels = wav.readUInt16LE(22);
  const rate = wav.readUInt32LE(24);
  const data = wav.subarray(44);
  const head = Buffer.alloc(54);
  head.write('FORM', 0);
  head.writeUInt32BE(46 + data.length, 4);
  head.write('AIFFCOMM', 8);
  head.writeUInt32BE(18, 16);
  head.writeUInt16BE(channels, 20);
  head.writeUInt32BE(data.length / channels / 2, 22);
  head.writeUInt16BE(16, 26);
  // The rate as an 80-bit number.
  const power = Math.floor(Math.log2(rate));
  head.writeUInt16BE(16383 + power, 28);
  head.writeUInt32BE(rate * 2 ** (31 - power), 30);
  head.write('SSND', 38);
  head.writeUInt32BE(8 + data.length, 42);
  return Buffer.concat([head, Buffer.from(data).swap16()]).toString('base64');
}

/** What a video file has: the number of every picture in turn, and when each tone starts and how high it is. */
export function factsOf(page: Page, base64: string) {
  return page
    .evaluate(
      async ({ url, base64, blocks }) => {
        const media = await import(url);
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const input = new media.Input({
          formats: media.ALL_FORMATS,
          source: new media.BlobSource(new Blob([bytes])),
        });
        const film = await input.getPrimaryVideoTrack();
        const pictures: { at: number; colors: number[][] }[] = [];
        const sink = new media.CanvasSink(film);
        for await (const { canvas, timestamp } of sink.canvases()) {
          const context = canvas.getContext('2d');
          const { width, height } = canvas;
          const { data } = context.getImageData(0, 0, width, height);
          pictures.push({
            at: timestamp,
            colors: blocks.map(([x, y]) => {
              const at =
                (Math.floor(y * height) * width + Math.floor(x * width)) * 4;
              return [...data.slice(at, at + 3)];
            }),
          });
        }
        const heard = await input.getPrimaryAudioTrack();
        const tones: { at: number; hz: number }[] = [];
        if (heard) {
          let was = 0;
          const all: number[] = [];
          let rate = 48_000;
          for await (const { buffer } of new media.AudioBufferSink(
            heard,
          ).buffers()) {
            rate = buffer.sampleRate;
            all.push(...buffer.getChannelData(0));
          }
          const step = Math.round(rate / 200);
          for (let i = 0; i + step < all.length; i += step) {
            let loud = 0;
            for (let k = i; k < i + step; k++) {
              loud = Math.max(loud, Math.abs(all[k]));
            }
            if (loud > 0.2 && was <= 0.2) {
              // How long its waves take, each from where it goes up through nothing.
              const ups: number[] = [];
              const from = i + Math.round(rate * 0.01);
              for (let k = from; k < from + rate * 0.03; k++) {
                if (all[k] < 0 && all[k + 1] >= 0) {
                  ups.push(k + all[k] / (all[k] - all[k + 1]));
                }
              }
              const waves = ups.length - 1;
              const long = (ups.at(-1) ?? 0) - ups[0];
              tones.push({ at: i / rate, hz: (waves * rate) / long });
            }
            was = loud;
          }
        }
        return { pictures, tones };
      },
      { url: MEDIABUNNY, base64, blocks: BLOCKS },
    )
    .then(({ pictures, tones }) => ({
      numbers: pictures.map(({ colors }) => numberOf(colors)),
      times: pictures.map(({ at }) => at),
      tones,
    }));
}
