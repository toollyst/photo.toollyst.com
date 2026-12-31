/*
 * Media worker only: takes video and sound files apart and gives their
 * pictures and their sound (`protocol.ts`).
 */

import type { Input, InputAudioTrack, InputVideoTrack } from 'mediabunny';

import { type AiffSound, openAiff } from '../media/aiff';
import { Mix } from '../media/mix';
import type { SoundSource } from '../media/pcm';
import { PeakMeter } from '../media/peaks';
import { FileSound } from './file-sound';
import { Lane } from './film';
import { addDecoder, mediaLibrary } from './library';
import type { MediaInfo, MediaReply, MediaRequest } from './protocol';

/** What a file is kept open as. */
type Opened = {
  info: MediaInfo;
  /** A lane along its pictures; null: it has none. */
  lane: () => Lane | null;
  /** Its sound, to be read by one that goes along it; null: it has none. */
  sound: () => SoundSource | null;
  close: () => void;
};

const files = new Map<number, Promise<Opened>>();
const lanes = new Map<number, Lane>();
const mixes = new Map<number, Promise<Mix>>();
/** Peaks not wanted any more. */
const ended = new Set<number>();

/** A file whose codec this device has no decoder for. */
class CodecError extends Error {
  constructor(readonly codec: string) {
    super(`No decoder for ${codec}.`);
  }
}

/** What a track is kept in, by the name files give it when the library knows none. */
async function codecOf(track: InputVideoTrack | InputAudioTrack) {
  const codec = await track.getCodec();
  if (codec) return codec;
  const own = await track.getInternalCodecId();
  return typeof own === 'string' && own ? own : 'unknown';
}

/** Whether a track can be played here, getting the decoder it needs if there is one. */
async function isPlayed(
  track: InputVideoTrack | InputAudioTrack,
  codec: string,
) {
  if (await track.canDecode()) return true;
  return (await addDecoder(codec)) && track.canDecode();
}

const ofAiff = (sound: AiffSound): Opened => ({
  info: {
    duration: sound.duration,
    video: null,
    sound: { channels: sound.channels, rate: sound.rate, codec: 'pcm' },
  },
  lane: () => null,
  sound: () => sound,
  close: () => {},
});

async function open(blob: Blob): Promise<Opened> {
  const aiff = await openAiff(blob);
  if (aiff) return ofAiff(aiff);
  const library = await mediaLibrary();
  const input = new library.Input({
    formats: library.ALL_FORMATS,
    source: new library.BlobSource(blob),
  });
  try {
    return await ofInput(library, input);
  } catch (error) {
    input.dispose();
    throw error;
  }
}

async function ofInput(
  library: Awaited<ReturnType<typeof mediaLibrary>>,
  input: Input,
): Promise<Opened> {
  const film = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  if (!film && !audio) throw new Error('There is no picture or sound in it.');
  // A broadcast's clock starts anywhere; a codec's first samples are before 0.
  const origin = Math.max(0, await input.getFirstTimestamp());
  // A video is as long as its pictures: its sound often goes on for a moment.
  const last = await (film ?? input).computeDuration();
  const duration = Math.max(0, last - origin);

  let video: MediaInfo['video'] = null;
  if (film) {
    const codec = await codecOf(film);
    if (!(await isPlayed(film, codec))) throw new CodecError(codec);
    const { averagePacketRate } = await film.computePacketStats(100);
    video = {
      codec,
      width: film.displayWidth,
      height: film.displayHeight,
      fps: averagePacketRate,
    };
  }

  let sound: MediaInfo['sound'] = null;
  let mute: string | undefined;
  if (audio) {
    const codec = await codecOf(audio);
    if (await isPlayed(audio, codec)) {
      // Decoded it may have another rate than the file says.
      const sink = new library.AudioSampleSink(audio);
      const [first] = await take(sink.samples(origin), 1);
      sound = {
        codec,
        channels: first?.numberOfChannels ?? audio.numberOfChannels,
        rate: first?.sampleRate ?? audio.sampleRate,
      };
      first?.close();
    } else if (film) mute = codec;
    else throw new CodecError(codec);
  }

  return {
    info: { duration, video, sound, ...(mute ? { mute } : {}) },
    lane: () => (film ? new Lane(library, film, origin) : null),
    sound: () =>
      audio && sound
        ? new FileSound(new library.AudioSampleSink(audio), sound.rate, origin)
        : null,
    close: () => input.dispose(),
  };
}

async function take<T>(from: AsyncGenerator<T, void, unknown>, count: number) {
  const taken: T[] = [];
  while (taken.length < count) {
    const next = await from.next();
    if (next.done) break;
    taken.push(next.value);
  }
  await from.return();
  return taken;
}

const post = (reply: MediaReply, transfer: Transferable[] = []) =>
  self.postMessage(reply, { transfer });

const openedOf = async (file: number): Promise<Opened> => {
  const opened = files.get(file);
  if (!opened) throw new Error('This file is closed.');
  return opened;
};

async function laneOf(lane: number, file: number) {
  const before = lanes.get(lane);
  if (before) return before;
  const opened = await openedOf(file);
  const made = lanes.get(lane) ?? opened.lane();
  if (!made) throw new Error('This file has no picture.');
  lanes.set(lane, made);
  return made;
}

/** Peaks go out about as often as they are seen to grow. */
const STRETCH = 5;

async function peaks(id: number, file: number) {
  const { info, sound } = await openedOf(file);
  const source = sound();
  if (!source) return;
  const meter = new PeakMeter(source.rate, info.duration);
  const count = source.rate;
  const total = Math.ceil(info.duration * source.rate);
  let sent = 0;
  try {
    for (let at = 0; at < total && !ended.has(id); at += count) {
      meter.add(await source.read(at, Math.min(count, total - at)));
      if ((at / count) % STRETCH === STRETCH - 1) {
        const part = meter.peaks.slice(sent, meter.done);
        post({ id, from: sent, peaks: part }, [part.buffer]);
        sent = meter.done;
      }
    }
    const rest = meter.peaks.slice(sent);
    post({ id, from: sent, peaks: rest }, [rest.buffer]);
  } finally {
    source.rest?.();
    ended.delete(id);
  }
}

async function mixOf(request: Extract<MediaRequest, { type: 'mix' }>) {
  const tracks = [];
  for (const { file, piece } of request.tracks) {
    const source = (await openedOf(file)).sound();
    if (source) tracks.push({ piece, source, file });
  }
  return new Mix(tracks);
}

async function answer(request: MediaRequest): Promise<void> {
  switch (request.type) {
    case 'open': {
      const opening = open(request.blob);
      files.set(request.file, opening);
      opening.catch(() => files.delete(request.file));
      post({ id: request.id, value: (await opening).info });
      return;
    }
    case 'close': {
      const opened = files.get(request.file);
      files.delete(request.file);
      (await opened)?.close();
      return;
    }
    case 'frame': {
      const lane = await laneOf(request.lane, request.file);
      const frame = await lane.frame(
        request.at,
        request.have,
        request.size,
        request.near,
      );
      post(
        { id: request.id, value: frame },
        frame?.picture ? [frame.picture] : [],
      );
      return;
    }
    case 'end-lane': {
      lanes.get(request.lane)?.end();
      lanes.delete(request.lane);
      return;
    }
    case 'mix': {
      const making = mixOf(request);
      making.catch(() => {});
      mixes.set(request.mix, making);
      return;
    }
    case 'sound': {
      const mix = await mixes.get(request.mix);
      const sound = (await mix?.read(request.from, request.count)) ?? null;
      post(
        { id: request.id, value: sound },
        sound ? sound.map(({ buffer }) => buffer) : [],
      );
      return;
    }
    case 'end-mix': {
      const mix = mixes.get(request.mix);
      mixes.delete(request.mix);
      (await mix)?.close();
      return;
    }
    case 'peaks':
      await peaks(request.id, request.file);
      post({ id: request.id, value: null });
      return;
    case 'end-peaks':
      ended.add(request.id);
      return;
  }
}

self.onmessage = ({ data }: MessageEvent<MediaRequest>) => {
  answer(data).catch((error) => {
    if (!('id' in data)) return;
    post({
      id: data.id,
      error: error instanceof Error ? error.message : String(error),
      ...(error instanceof CodecError ? { codec: error.codec } : {}),
    });
  });
};
