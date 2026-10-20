import { describe, expect, it } from 'vitest';

import { mp4Boxes, writeMp4 } from '../../src/codecs/mp4';

const frames = [
  { data: Uint8Array.of(1, 2, 3), key: true },
  { data: Uint8Array.of(4, 5), key: false },
  { data: Uint8Array.of(6, 7, 8, 9), key: false },
  { data: Uint8Array.of(10), key: true },
];

/** The box at a path of types, e.g. moov/trak/mdia. */
function find(bytes: Uint8Array, path: string[]) {
  let from = 0;
  let to = bytes.length;
  let found: { type: string; start: number; end: number } | undefined;
  for (const type of path) {
    found = mp4Boxes(bytes, from, to).find((each) => each.type === type);
    if (!found) return undefined;
    from = found.start;
    to = found.end;
  }
  return found;
}

const u32 = (bytes: Uint8Array, at: number) =>
  new DataView(bytes.buffer, bytes.byteOffset).getUint32(at);

describe('writeMp4', () => {
  const file = writeMp4({
    codec: 'vp9',
    width: 320,
    height: 180,
    fps: 10,
    frames,
  });

  it('puts the frames in one mdat ahead of the moov', () => {
    expect(mp4Boxes(file).map((each) => each.type)).toEqual([
      'ftyp',
      'mdat',
      'moov',
    ]);
    const mdat = find(file, ['mdat']);
    expect([...file.subarray(mdat?.start, mdat?.end)]).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    // The chunk's offset is where the first frame is.
    const stco = find(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stco']);
    if (!stco) throw new Error('no stco');
    expect(u32(file, stco.start + 8)).toBe(mdat?.start);
  });

  it('says each frame’s size, which are keys, and how long it plays', () => {
    const stbl = ['moov', 'trak', 'mdia', 'minf', 'stbl'];
    const stsz = find(file, [...stbl, 'stsz']);
    if (!stsz) throw new Error('no stsz');
    expect(u32(file, stsz.start + 8)).toBe(4);
    expect([0, 1, 2, 3].map((i) => u32(file, stsz.start + 12 + i * 4))).toEqual(
      [3, 2, 4, 1],
    );
    const stss = find(file, [...stbl, 'stss']);
    if (!stss) throw new Error('no stss');
    expect(u32(file, stss.start + 4)).toBe(2);
    expect([u32(file, stss.start + 8), u32(file, stss.start + 12)]).toEqual([
      1, 4,
    ]);
    // Four frames at ten a second: 400 ms.
    const mvhd = find(file, ['moov', 'mvhd']);
    if (!mvhd) throw new Error('no mvhd');
    expect(u32(file, mvhd.start + 12)).toBe(1000);
    expect(u32(file, mvhd.start + 16)).toBe(400);
  });

  it('describes VP9 with a vpcC, and H.264 with the encoder’s avcC', () => {
    const stsd = find(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd']);
    if (!stsd) throw new Error('no stsd');
    const [entry] = mp4Boxes(file, stsd.start + 8, stsd.end);
    expect(entry.type).toBe('vp09');
    // The entry's 78 bytes of picture description, then its config.
    const [config] = mp4Boxes(file, entry.start + 78, entry.end);
    expect(config.type).toBe('vpcC');
    const avc = writeMp4({
      codec: 'avc',
      width: 320,
      height: 180,
      fps: 30,
      description: Uint8Array.of(1, 0x64, 0, 0x28),
      frames,
    });
    const avcStsd = find(avc, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd']);
    if (!avcStsd) throw new Error('no stsd');
    const [avc1] = mp4Boxes(avc, avcStsd.start + 8, avcStsd.end);
    expect(avc1.type).toBe('avc1');
    const [avcC] = mp4Boxes(avc, avc1.start + 78, avc1.end);
    expect(avcC.type).toBe('avcC');
    expect([...avc.subarray(avcC.start, avcC.end)]).toEqual([1, 0x64, 0, 0x28]);
    expect(() =>
      writeMp4({ codec: 'avc', width: 2, height: 2, fps: 1, frames }),
    ).toThrow();
  });
});

describe('writeMp4 with sound', () => {
  const video = {
    codec: 'vp9' as const,
    width: 64,
    height: 36,
    fps: 10,
    frames,
  };
  const sound = [
    { data: Uint8Array.of(21, 22), samples: 960 },
    { data: Uint8Array.of(23), samples: 960 },
    { data: Uint8Array.of(24, 25, 26), samples: 480 },
  ];
  /** The tracks of a file, each its handler and boxes. */
  const tracks = (file: Uint8Array) => {
    const moov = find(file, ['moov']);
    if (!moov) throw new Error('no moov');
    return mp4Boxes(file, moov.start, moov.end).filter(
      (each) => each.type === 'trak',
    );
  };
  const inTrack = (
    file: Uint8Array,
    track: { start: number; end: number },
    path: string[],
  ) => {
    let from = track.start;
    let to = track.end;
    let found: { type: string; start: number; end: number } | undefined;
    for (const type of path) {
      found = mp4Boxes(file, from, to).find((each) => each.type === type);
      if (!found) return undefined;
      from = found.start;
      to = found.end;
    }
    return found;
  };

  it('adds an Opus track after the picture, its frames after the picture’s', () => {
    const file = writeMp4(video, {
      codec: 'opus',
      sampleRate: 48_000,
      channels: 2,
      frames: sound,
    });
    const [picture, audio] = tracks(file);
    expect(audio).toBeDefined();
    const hdlr = inTrack(file, audio, ['mdia', 'hdlr']);
    if (!hdlr) throw new Error('no hdlr');
    expect(
      String.fromCharCode(...file.subarray(hdlr.start + 8, hdlr.start + 12)),
    ).toBe('soun');
    const mdat = find(file, ['mdat']);
    expect([...file.subarray(mdat?.start, mdat?.end)]).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 21, 22, 23, 24, 25, 26,
    ]);
    const stbl = ['mdia', 'minf', 'stbl'];
    const stco = inTrack(file, audio, [...stbl, 'stco']);
    if (!stco) throw new Error('no stco');
    expect(u32(file, stco.start + 8)).toBe((mdat?.start ?? 0) + 10);
    // Opus counts at 48 kHz; runs of durations: two of 960, one of 480.
    const mdhd = inTrack(file, audio, ['mdia', 'mdhd']);
    if (!mdhd) throw new Error('no mdhd');
    expect(u32(file, mdhd.start + 12)).toBe(48_000);
    expect(u32(file, mdhd.start + 16)).toBe(2400);
    const stts = inTrack(file, audio, [...stbl, 'stts']);
    if (!stts) throw new Error('no stts');
    expect([1, 2, 3, 4, 5].map((i) => u32(file, stts.start + i * 4))).toEqual([
      2, 2, 960, 1, 480,
    ]);
    const stsd = inTrack(file, audio, [...stbl, 'stsd']);
    if (!stsd) throw new Error('no stsd');
    const [entry] = mp4Boxes(file, stsd.start + 8, stsd.end);
    expect(entry.type).toBe('Opus');
    const [dOps] = mp4Boxes(file, entry.start + 28, entry.end);
    expect(dOps.type).toBe('dOps');
    // Two channels, skipping libopus's 312 samples.
    expect(file[dOps.start + 1]).toBe(2);
    expect((file[dOps.start + 2] << 8) | file[dOps.start + 3]).toBe(312);
    // The picture keeps track 1; the movie is as long as the longer.
    const tkhd = inTrack(file, picture, ['tkhd']);
    if (!tkhd) throw new Error('no tkhd');
    expect(u32(file, tkhd.start + 12)).toBe(1);
    const mvhd = find(file, ['moov', 'mvhd']);
    if (!mvhd) throw new Error('no mvhd');
    expect(u32(file, mvhd.start + 16)).toBe(400);
  });

  it('reads Opus’s skip from its OpusHead', () => {
    const head = Uint8Array.of(
      ...[...'OpusHead'].map((c) => c.charCodeAt(0)),
      1,
      1,
      0x38,
      0x01,
      0x80,
      0xbb,
      0,
      0,
      0,
      0,
      0,
    );
    const file = writeMp4(video, {
      codec: 'opus',
      sampleRate: 48_000,
      channels: 2,
      description: head,
      frames: sound,
    });
    const [, audio] = tracks(file);
    const stsd = inTrack(file, audio, ['mdia', 'minf', 'stbl', 'stsd']);
    if (!stsd) throw new Error('no stsd');
    const [entry] = mp4Boxes(file, stsd.start + 8, stsd.end);
    const [dOps] = mp4Boxes(file, entry.start + 28, entry.end);
    expect(file[dOps.start + 1]).toBe(1);
    expect((file[dOps.start + 2] << 8) | file[dOps.start + 3]).toBe(0x138);
  });

  it('describes AAC with an esds of its decoder config', () => {
    const file = writeMp4(video, {
      codec: 'aac',
      sampleRate: 44_100,
      channels: 2,
      description: Uint8Array.of(0x12, 0x10),
      frames: [{ data: Uint8Array.of(1, 2, 3, 4), samples: 1024 }],
    });
    const [, audio] = tracks(file);
    const stsd = inTrack(file, audio, ['mdia', 'minf', 'stbl', 'stsd']);
    if (!stsd) throw new Error('no stsd');
    const [entry] = mp4Boxes(file, stsd.start + 8, stsd.end);
    expect(entry.type).toBe('mp4a');
    const [esds] = mp4Boxes(file, entry.start + 28, entry.end);
    expect(esds.type).toBe('esds');
    const bytes = [...file.subarray(esds.start, esds.end)];
    // The decoder config's two bytes, after its descriptor tag and length.
    const at = bytes.findIndex(
      (b, i) => b === 0x05 && bytes[i + 4] === 2 && bytes[i + 5] === 0x12,
    );
    expect(at).toBeGreaterThan(0);
    expect(bytes[at + 6]).toBe(0x10);
  });
});
