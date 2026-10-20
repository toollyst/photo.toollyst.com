/*
 * An MP4 file of one video track at a steady frame rate, from frames a
 * video encoder made (WebCodecs): H.264 (`avc1`, its `avcC` record as the
 * encoder describes it, frames length-prefixed) or VP9 (`vp09`, its
 * `vpcC` written here). The frames go in one `mdat` ahead of the `moov`
 * that says where each is. No dependencies; pure.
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

/** An MP4 file of the frames, played at `fps`. */
export function writeMp4(video: Mp4Video): Uint8Array<ArrayBuffer> {
  const { frames, fps } = video;
  if (!frames.length) throw new Error('A video needs frames.');
  // Each frame a thousand ticks: a whole number at any frame rate.
  const delta = 1000;
  const timescale = Math.round(fps * delta);
  const ticks = frames.length * delta;
  const ms = Math.round((frames.length / fps) * 1000);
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
  const mdatHeader = new Bytes()
    .u32(8 + media.length)
    .push(ascii('mdat'))
    .bytes();
  const firstFrame = ftyp.length + mdatHeader.length;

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
      .u32(2) // next track
      .bytes(),
  );
  const tkhd = fullBox(
    'tkhd',
    0,
    3, // enabled, in the movie
    new Bytes()
      .u32(0)
      .u32(0)
      .u32(1) // track
      .u32(0)
      .u32(ms)
      .zeros(8)
      .u16(0)
      .u16(0)
      .u16(0)
      .u16(0)
      .push(MATRIX)
      .u32(video.width * 0x10000)
      .u32(video.height * 0x10000)
      .bytes(),
  );
  const mdhd = fullBox(
    'mdhd',
    0,
    0,
    new Bytes()
      .u32(0)
      .u32(0)
      .u32(timescale)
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
      .push(ascii('vide'))
      .zeros(12)
      .push(ascii('VideoHandler\0'))
      .bytes(),
  );
  const vmhd = fullBox('vmhd', 0, 1, new Bytes().zeros(8).bytes());
  const dinf = box(
    'dinf',
    fullBox('dref', 0, 0, new Bytes().u32(1).bytes(), fullBox('url ', 0, 1)),
  );
  const stsd = fullBox(
    'stsd',
    0,
    0,
    new Bytes().u32(1).bytes(),
    sampleEntry(video),
  );
  const stts = fullBox(
    'stts',
    0,
    0,
    new Bytes().u32(1).u32(frames.length).u32(delta).bytes(),
  );
  const keys = frames.flatMap((frame, i) => (frame.key ? [i + 1] : []));
  const stss = new Bytes().u32(keys.length);
  for (const key of keys) stss.u32(key);
  const stsc = fullBox(
    'stsc',
    0,
    0,
    new Bytes().u32(1).u32(1).u32(frames.length).u32(1).bytes(),
  );
  const stsz = new Bytes().u32(0).u32(frames.length);
  for (const frame of frames) stsz.u32(frame.data.length);
  const stco = fullBox(
    'stco',
    0,
    0,
    new Bytes().u32(1).u32(firstFrame).bytes(),
  );
  const stbl = box(
    'stbl',
    stsd,
    stts,
    fullBox('stss', 0, 0, stss.bytes()),
    stsc,
    fullBox('stsz', 0, 0, stsz.bytes()),
    stco,
  );
  const moov = box(
    'moov',
    mvhd,
    box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', vmhd, dinf, stbl))),
  );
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
