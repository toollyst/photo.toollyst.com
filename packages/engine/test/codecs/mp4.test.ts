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
