/*
 * An MP4 file of one video track at a steady frame rate, from frames a
 * video encoder made (WebCodecs): H.264 (`avc1`, its `avcC` record as the
 * encoder describes it, frames length-prefixed) or VP9 (`vp09`, its
 * `vpcC` written here); and, if it has sound, one audio track of what an
 * audio encoder made: AAC (`mp4a` and its `esds`) or Opus (`Opus` and its
 * `dOps`). The frames go in one `mdat` (the picture's, then the sound's)
 * ahead of the `moov` that says where each is. No dependencies; pure.
 */

export type Mp4Codec = 'avc' | 'vp9';

export type Mp4Frame = { data: Uint8Array; key: boolean };

export type Mp4Video = {
  codec: Mp4Codec;
  width: number;
  height: number;
  /** Frames a second. */
  fps: number;
  /** H.264: the encoder's decoder description (an `avcC` record). VP9: none needed. */
  description?: Uint8Array;
  /** VP9: its profile and level (as in the codec string `vp09.PP.LL.08`). */
  vp9?: { profile: number; level: number };
  frames: readonly Mp4Frame[];
};

export type Mp4AudioCodec = 'aac' | 'opus';

/** An encoded piece of sound and how many samples it plays. */
export type Mp4AudioFrame = { data: Uint8Array; samples: number };

export type Mp4Audio = {
  codec: Mp4AudioCodec;
  /** Samples a second (Opus is always counted at 48 000). */
  sampleRate: number;
  channels: number;
  /**
   * AAC: its AudioSpecificConfig. Opus: its identification header
   * (`OpusHead`), as the encoder describes it; without it, the usual one.
   */
  description?: Uint8Array;
  frames: readonly Mp4AudioFrame[];
};

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

class Bytes {
  private parts: Uint8Array[] = [];
  length = 0;

  push(part: Uint8Array) {
    this.parts.push(part);
    this.length += part.length;
    return this;
  }

  u8(n: number) {
    return this.push(Uint8Array.of(n & 0xff));
  }

  u16(n: number) {
    return this.push(Uint8Array.of((n >>> 8) & 0xff, n & 0xff));
  }

  u32(n: number) {
    return this.push(
      Uint8Array.of(
        (n >>> 24) & 0xff,
        (n >>> 16) & 0xff,
        (n >>> 8) & 0xff,
        n & 0xff,
      ),
    );
  }

  zeros(count: number) {
    return this.push(new Uint8Array(count));
  }

  bytes(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(this.length);
    let at = 0;
    for (const part of this.parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}

/** A box: its size, its four letters, what is in it. */
function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const body = new Bytes();
  for (const part of content) body.push(part);
  return new Bytes()
    .u32(8 + body.length)
    .push(ascii(type))
    .push(body.bytes())
    .bytes();
}

/** A full box: a box with a version and flags first. */
const fullBox = (
  type: string,
  version: number,
  flags: number,
  ...content: Uint8Array[]
) =>
  box(
    type,
    new Bytes()
      .u8(version)
      .u8(flags >>> 16)
      .u16(flags & 0xffff)
      .bytes(),
    ...content,
  );

/** The unit matrix, as 16.16 and 2.30 fixed point. */
const MATRIX = new Bytes()
  .u32(0x00010000)
  .u32(0)
  .u32(0)
  .u32(0)
  .u32(0x00010000)
  .u32(0)
  .u32(0)
  .u32(0)
  .u32(0x40000000)
  .bytes();

function sampleEntry(video: Mp4Video): Uint8Array {
  const head = new Bytes()
    .zeros(6)
    .u16(1) // data reference index
    .zeros(16)
    .u16(video.width)
    .u16(video.height)
    .u32(0x00480000) // 72 dpi
    .u32(0x00480000)
    .u32(0)
    .u16(1) // one frame a sample
    .zeros(32) // compressor name
    .u16(0x0018)
    .u16(0xffff)
    .bytes();
  if (video.codec === 'avc') {
    if (!video.description) throw new Error('H.264 needs its avcC record.');
    return box('avc1', head, box('avcC', video.description));
  }
  const { profile, level } = video.vp9 ?? { profile: 0, level: 40 };
  const config = new Bytes()
    .u8(profile)
    .u8(level)
    // 8 bits, 4:2:0 at the luma's place, limited range.
    .u8((8 << 4) | (1 << 1) | 0)
    .u8(1) // BT.709 primaries
    .u8(1) // and transfer
    .u8(1) // and matrix
    .u16(0)
    .bytes();
  return box('vp09', head, fullBox('vpcC', 1, 0, config));
}

/** An MPEG-4 descriptor: its tag, its length in four bytes, what is in it. */
function descriptor(tag: number, ...content: Uint8Array[]): Uint8Array {
  const body = new Bytes();
  for (const part of content) body.push(part);
  const n = body.length;
  return new Bytes()
    .u8(tag)
    .u8(0x80 | ((n >>> 21) & 0x7f))
    .u8(0x80 | ((n >>> 14) & 0x7f))
    .u8(0x80 | ((n >>> 7) & 0x7f))
    .u8(n & 0x7f)
    .push(body.bytes())
    .bytes();
}

/** Opus's identification header, read: how many samples it skips first and the rest. */
function opusHead(description: Uint8Array | undefined, channels: number) {
  const view =
    description &&
    description.length >= 19 &&
    String.fromCharCode(...description.subarray(0, 8)) === 'OpusHead'
      ? new DataView(
          description.buffer,
          description.byteOffset,
          description.byteLength,
        )
      : null;
  return view
    ? {
        channels: view.getUint8(9),
        preSkip: view.getUint16(10, true),
        inputRate: view.getUint32(12, true),
        gain: view.getInt16(16, true),
      }
    : // libopus's look-ahead at 48 kHz.
      { channels, preSkip: 312, inputRate: 48_000, gain: 0 };
}

function audioEntry(audio: Mp4Audio, rate: number): Uint8Array {
  const head = (channels: number) =>
    new Bytes()
      .zeros(6)
      .u16(1) // data reference index
      .zeros(8)
      .u16(channels)
      .u16(16) // bits a sample
      .u32(0)
      .u32(Math.min(rate, 0xffff) * 0x10000)
      .bytes();
  if (audio.codec === 'aac') {
    if (!audio.description) throw new Error('AAC needs its decoder config.');
    const bitrate = audioBitrate(audio, rate);
    const config = descriptor(
      0x04,
      new Bytes()
        .u8(0x40) // MPEG-4 audio
        .u8((0x05 << 2) | 1) // an audio stream
        .u8(0)
        .u16(0) // buffer size
        .u32(bitrate)
        .u32(bitrate)
        .bytes(),
      descriptor(0x05, audio.description),
    );
    const es = descriptor(
      0x03,
      new Bytes().u16(0).u8(0).bytes(),
      config,
      descriptor(0x06, Uint8Array.of(0x02)),
    );
    return box('mp4a', head(audio.channels), fullBox('esds', 0, 0, es));
  }
  const opus = opusHead(audio.description, audio.channels);
  const dOps = new Bytes()
    .u8(0) // version
    .u8(opus.channels)
    .u16(opus.preSkip)
    .u32(opus.inputRate)
    .u16(opus.gain & 0xffff)
    .u8(0) // mono or stereo
    .bytes();
  return box('Opus', head(opus.channels), box('dOps', dOps));
}

/** The sound's bits a second, on average. */
function audioBitrate(audio: Mp4Audio, rate: number): number {
  const samples = audio.frames.reduce((sum, frame) => sum + frame.samples, 0);
  const bytes = audio.frames.reduce((sum, frame) => sum + frame.data.length, 0);
  return samples ? Math.round((bytes * 8 * rate) / samples) : 0;
}

/** Samples' durations, run-length coded: each run's count and duration. */
function durationRuns(durations: readonly number[]): Uint8Array {
  const runs: [number, number][] = [];
  for (const each of durations) {
    const last = runs.at(-1);
    if (last && last[1] === each) last[0]++;
    else runs.push([1, each]);
  }
  const out = new Bytes().u32(runs.length);
  for (const [count, each] of runs) out.u32(count).u32(each);
  return out.bytes();
}

type TrackPlan = {
  id: number;
  kind: 'vide' | 'soun';
  timescale: number;
  /** Each sample's duration, in its timescale's ticks. */
  durations: readonly number[];
  sizes: readonly number[];
  /** Where its one chunk starts in the file. */
  offset: number;
  entry: Uint8Array;
  /** Video only: its key frames (1-based) and size. */
  keys?: readonly number[];
  size?: { width: number; height: number };
};

function trak(plan: TrackPlan): Uint8Array {
  const ticks = plan.durations.reduce((sum, each) => sum + each, 0);
  const ms = Math.round((ticks / plan.timescale) * 1000);
  const video = plan.kind === 'vide';
  const tkhd = fullBox(
    'tkhd',
    0,
    3, // enabled, in the movie
    new Bytes()
      .u32(0)
      .u32(0)
      .u32(plan.id)
      .u32(0)
      .u32(ms)
      .zeros(8)
      .u16(0)
      .u16(video ? 0 : 1) // the sound in its own group
      .u16(video ? 0 : 0x0100) // volume 1
      .u16(0)
      .push(MATRIX)
      .u32((plan.size?.width ?? 0) * 0x10000)
      .u32((plan.size?.height ?? 0) * 0x10000)
      .bytes(),
  );
  const mdhd = fullBox(
    'mdhd',
    0,
    0,
    new Bytes()
      .u32(0)
      .u32(0)
      .u32(plan.timescale)
      .u32(ticks)
      .u16(0x55c4) // "und"
      .u16(0)
      .bytes(),
  );
  const hdlr = fullBox(
    'hdlr',
    0,
    0,
    new Bytes()
      .u32(0)
      .push(ascii(plan.kind))
      .zeros(12)
      .push(ascii(video ? 'VideoHandler\0' : 'SoundHandler\0'))
      .bytes(),
  );
  const header = video
    ? fullBox('vmhd', 0, 1, new Bytes().zeros(8).bytes())
    : fullBox('smhd', 0, 0, new Bytes().zeros(4).bytes());
  const dinf = box(
    'dinf',
    fullBox('dref', 0, 0, new Bytes().u32(1).bytes(), fullBox('url ', 0, 1)),
  );
  const count = plan.sizes.length;
  const stsz = new Bytes().u32(0).u32(count);
  for (const size of plan.sizes) stsz.u32(size);
  const tables = [
    fullBox('stsd', 0, 0, new Bytes().u32(1).bytes(), plan.entry),
    fullBox('stts', 0, 0, durationRuns(plan.durations)),
  ];
  if (plan.keys) {
    const stss = new Bytes().u32(plan.keys.length);
    for (const key of plan.keys) stss.u32(key);
    tables.push(fullBox('stss', 0, 0, stss.bytes()));
  }
  tables.push(
    fullBox('stsc', 0, 0, new Bytes().u32(1).u32(1).u32(count).u32(1).bytes()),
    fullBox('stsz', 0, 0, stsz.bytes()),
    fullBox('stco', 0, 0, new Bytes().u32(1).u32(plan.offset).bytes()),
  );
  return box(
    'trak',
    tkhd,
    box('mdia', mdhd, hdlr, box('minf', header, dinf, box('stbl', ...tables))),
  );
}

/** An MP4 file of the frames, played at `fps`, with `audio`'s sound if given. */
export function writeMp4(
  video: Mp4Video,
  audio?: Mp4Audio,
): Uint8Array<ArrayBuffer> {
  const { frames, fps } = video;
  if (!frames.length) throw new Error('A video needs frames.');
  const sound = audio?.frames.length ? audio : undefined;
  // Each frame a thousand ticks: a whole number at any frame rate.
  const delta = 1000;
  const ftyp = box(
    'ftyp',
    ascii('isom'),
    new Bytes().u32(512).bytes(),
    ascii('isom'),
    ascii('iso2'),
    ascii(video.codec === 'avc' ? 'avc1' : 'vp09'),
    ascii('mp41'),
  );
  const media = new Bytes();
  for (const frame of frames) media.push(frame.data);
  const pictureBytes = media.length;
  for (const frame of sound?.frames ?? []) media.push(frame.data);
  const mdatHeader = new Bytes()
    .u32(8 + media.length)
    .push(ascii('mdat'))
    .bytes();
  const firstFrame = ftyp.length + mdatHeader.length;
  const traks = [
    trak({
      id: 1,
      kind: 'vide',
      timescale: Math.round(fps * delta),
      durations: frames.map(() => delta),
      sizes: frames.map((frame) => frame.data.length),
      offset: firstFrame,
      entry: sampleEntry(video),
      keys: frames.flatMap((frame, i) => (frame.key ? [i + 1] : [])),
      size: { width: video.width, height: video.height },
    }),
  ];
  let ms = Math.round((frames.length / fps) * 1000);
  if (sound) {
    const rate = sound.codec === 'opus' ? 48_000 : sound.sampleRate;
    traks.push(
      trak({
        id: 2,
        kind: 'soun',
        timescale: rate,
        durations: sound.frames.map((frame) => frame.samples),
        sizes: sound.frames.map((frame) => frame.data.length),
        offset: firstFrame + pictureBytes,
        entry: audioEntry(sound, rate),
      }),
    );
    const samples = sound.frames.reduce((sum, frame) => sum + frame.samples, 0);
    ms = Math.max(ms, Math.round((samples / rate) * 1000));
  }
  const mvhd = fullBox(
    'mvhd',
    0,
    0,
    new Bytes()
      .u32(0)
      .u32(0)
      .u32(1000)
      .u32(ms)
      .u32(0x00010000) // rate 1
      .u16(0x0100) // volume 1
      .zeros(10)
      .push(MATRIX)
      .zeros(24)
      .u32(traks.length + 1) // next track
      .bytes(),
  );
  const moov = box('moov', mvhd, ...traks);
  return new Bytes()
    .push(ftyp)
    .push(mdatHeader)
    .push(media.bytes())
    .push(moov)
    .bytes();
}

/** The boxes of an MP4 (or of a box's content), by type and where each one's content is: for reading one back. */
export function mp4Boxes(
  bytes: Uint8Array,
  from = 0,
  to = bytes.length,
): { type: string; start: number; end: number }[] {
  const out: { type: string; start: number; end: number }[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = from;
  while (at + 8 <= to) {
    const size = view.getUint32(at);
    if (size < 8 || at + size > to) break;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    out.push({ type, start: at + 8, end: at + size });
    at += size;
  }
  return out;
}
