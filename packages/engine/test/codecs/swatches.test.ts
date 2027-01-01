import { describe, expect, it } from 'vitest';

import { readSwatchFile, writeAse } from '../../src/codecs/swatches';
import { labOf, rgbOfLab } from '../../src/core/color/color-space';

/** Bytes written big-endian, as both files are. */
class Bytes {
  parts: number[] = [];
  u16(n: number) {
    this.parts.push((n >> 8) & 255, n & 255);
    return this;
  }
  u32(n: number) {
    return this.u16(n >>> 16).u16(n & 0xffff);
  }
  f32(n: number) {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, n);
    this.parts.push(...new Uint8Array(view.buffer));
    return this;
  }
  text(s: string) {
    for (const c of s) this.parts.push(c.charCodeAt(0));
    return this;
  }
  utf16(s: string) {
    for (const c of `${s}\0`) this.u16(c.charCodeAt(0));
    return this;
  }
  get length() {
    return this.parts.length;
  }
  get bytes() {
    return Uint8Array.from(this.parts);
  }
}

/** An ASE color block. */
function color(name: string, model: string, values: number[], kind: number) {
  const data = new Bytes()
    .u16(name.length + 1)
    .utf16(name)
    .text(model);
  for (const v of values) data.f32(v);
  data.u16(kind);
  return [...new Bytes().u16(1).u32(data.length).bytes, ...data.bytes];
}

describe('Lab', () => {
  it('goes back to the sRGB color it came from', () => {
    for (const rgb of [
      [255, 0, 0],
      [12, 200, 90],
      [128, 128, 128],
      [255, 255, 255],
    ]) {
      const [L, a, b] = labOf(rgb[0], rgb[1], rgb[2]);
      const back = rgbOfLab(L, a, b);
      back.forEach((v, k) => {
        expect(Math.abs(v - rgb[k])).toBeLessThanOrEqual(1);
      });
    }
  });
});

describe('swatch files', () => {
  it('reads and writes Adobe Swatch Exchange', () => {
    const swatches = [
      { name: 'Brand red', color: '#e6001e', global: true },
      { name: '하늘', color: '#3399ff', global: false },
    ];
    expect(readSwatchFile(writeAse(swatches))).toEqual(swatches);
  });

  it('keeps the groups they are in, whatever order they come', () => {
    const swatch = (name: string, group?: string) => ({
      name,
      color: '#336699',
      global: false,
      ...(group ? { group } : {}),
    });
    const [a, b, c, d] = [
      swatch('a', '벽'),
      swatch('b'),
      swatch('c', 'Floor'),
      swatch('d', '벽'),
    ];
    expect(readSwatchFile(writeAse([a, b, c, d]))).toEqual([b, a, d, c]);
  });

  it('keeps an ink of its own, and the four that stand for it', () => {
    const red = {
      name: 'Brand Red',
      color: '#c8102f',
      global: true,
      spot: {},
    };
    const gold = {
      name: 'Gold',
      color: '#cca333',
      global: true,
      spot: { cmyk: [0, 20, 75, 20] as [number, number, number, number] },
    };
    const read = readSwatchFile(writeAse([red, gold]));
    expect(read?.[0]).toEqual(red);
    expect(read?.[1].name).toBe('Gold');
    expect(read?.[1].spot).toEqual(gold.spot);
  });

  it('reads CMYK, Lab and gray, spot as global, in groups', () => {
    const group = new Bytes().u16(6).utf16('Group').bytes;
    const blocks = [
      ...new Bytes().u16(0xc001).u32(group.length).bytes,
      ...group,
      ...color('Ink', 'CMYK', [0, 1, 1, 0], 1),
      ...color('Mid', 'LAB ', [0.5, 0, 0], 2),
      ...new Bytes().u16(0xc002).u32(0).bytes,
      ...color('Black', 'Gray', [0], 2),
    ];
    const file = Uint8Array.from([
      ...new Bytes().text('ASEF').u16(1).u16(0).u32(5).bytes,
      ...blocks,
    ]);
    const read = readSwatchFile(file);
    expect(read?.map(({ spot }) => spot)).toEqual([
      { cmyk: [0, 100, 100, 0] },
      undefined,
      undefined,
    ]);
    expect(read?.map((s) => [s.name, s.color, s.global])).toEqual([
      ['Ink', '#ff0000', true],
      ['Mid', '#777777', false],
      ['Black', '#000000', false],
    ]);
  });

  it('reads Photoshop swatches, with names from version 2', () => {
    const records = [
      [0, 65535, 32896, 0, 0],
      [2, 65535, 0, 65535, 65535], // no cyan, all magenta: 0 is all ink
      [8, 10000, 0, 0, 0],
    ];
    const one = new Bytes().u16(1).u16(records.length);
    for (const r of records) for (const v of r) one.u16(v);
    const two = new Bytes().u16(2).u16(records.length);
    ['Orange', 'Cyan-ish', 'Black'].forEach((name, k) => {
      for (const v of records[k]) two.u16(v);
      two.u32(name.length + 1).utf16(name);
    });
    const read = readSwatchFile(Uint8Array.from([...one.bytes, ...two.bytes]));
    expect(read).toEqual([
      { name: 'Orange', color: '#ff8000', global: false },
      { name: 'Cyan-ish', color: '#ff00ff', global: false },
      { name: 'Black', color: '#000000', global: false },
    ]);
    // Version 1 alone: named by their colors.
    expect(readSwatchFile(one.bytes)?.[0]).toEqual({
      name: '#ff8000',
      color: '#ff8000',
      global: false,
    });
  });

  it('turns away what is not a swatch file', () => {
    expect(readSwatchFile(new TextEncoder().encode('hello'))).toBeNull();
    expect(readSwatchFile(new Uint8Array(0))).toBeNull();
    expect(
      readSwatchFile(new TextEncoder().encode('a { color: red }')),
    ).toEqual([{ name: '#FF0000', color: '#ff0000', global: false }]);
  });
});
