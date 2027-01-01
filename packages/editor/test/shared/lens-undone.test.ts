import { directory, jpeg, own, shot } from '@photo/test-assets/camera-notes';
import { describe, expect, it } from 'vitest';

import { readLensSaid } from '../../src/shared/lib/lens-undone';

/*
 * What a camera undid of its lens, as each maker's cameras say it. Checked
 * against ExifTool's reading of its samples of 3,150 cameras
 * (docs/build/items/N-20.md).
 */

const ALL = ['distortion', 'fringes', 'vignetting'];
const said = (block: Uint8Array) => readLensSaid(jpeg(block));

/** Numbers of two bytes, as a list of them is kept in notes. */
const words = (list: number[]) =>
  Uint8Array.from(list.flatMap((n) => [n & 0xff, n >> 8]));

const sony = (shade: number, color: number, bend: number) =>
  shot({
    make: 'SONY',
    model: 'ILCE-7M3',
    notes: (at) =>
      directory(
        [
          [0x2011, { long: [shade] }],
          [0x2012, { long: [color] }],
          [0x2013, { long: [bend] }],
        ],
        at,
      ),
  });

const canon = (list: number[]) =>
  shot({
    make: 'Canon',
    model: 'Canon EOS R6',
    notes: (at) => directory([[0x4015, { bytes: words(list) }]], at),
  });

const nikon = (on: number, shade: number) => {
  const inner = directory(
    [
      [0x2a, { short: [shade] }],
      [0x2b, { bytes: Uint8Array.of(0x30, 0x31, 0x30, 0x30, on, 0, 0, 0) }],
    ],
    8,
    false,
  );
  const notes = Uint8Array.from([
    ...[...'Nikon\0\x02\x10\0\0'].map((each) => each.charCodeAt(0)),
    ...[0x4d, 0x4d, 0, 42, 0, 0, 0, 8],
    ...inner,
  ]);
  return shot({
    make: 'NIKON CORPORATION',
    model: 'NIKON Z 6',
    notes: () => notes,
  });
};

/** Olympus' notes, with its image processing in a directory of its own. */
const olympus = (model: string, bend: number, shade: number) => {
  const name = 'OLYMPUS\0II\x03\0';
  const inner = (at: number) =>
    directory(
      [
        [0x1011, { short: [bend] }],
        [0x1012, { short: [shade] }],
      ],
      at,
    );
  const first = (at: number) => directory([[0x2040, { long: [at] }]], 12);
  const at = 12 + first(0).length;
  const notes = Uint8Array.from([
    ...[...name].map((each) => each.charCodeAt(0)),
    ...first(at),
    ...inner(at),
  ]);
  return shot({ make: 'OLYMPUS CORPORATION', model, notes: () => notes });
};

const pentax = (list: number[]) =>
  shot({
    make: 'PENTAX',
    model: 'PENTAX K-5',
    notes: own('PENTAX \0II', [[0x7d, { bytes: Uint8Array.from(list) }]], 10),
  });

describe('what the camera undid of its lens', () => {
  it('is told by the makers that say it, each part by itself', () => {
    expect(said(sony(2, 2, 2)).done).toEqual(ALL);
    expect(said(sony(2, 2, 0)).done).toEqual(['fringes', 'vignetting']);
    expect(said(sony(0, 0, 0)).done).toEqual([]);
    // A compact that has no such setting does it always.
    const none = 0xffffffff;
    expect(said(sony(none, none, none)).done).toEqual(ALL);

    expect(said(canon([0x0100, 32, 1, 1, 1, 1])).done).toEqual(ALL);
    expect(said(canon([0x0100, 32, 1, 0, 1, 1])).done).toEqual([
      'fringes',
      'vignetting',
    ]);
    // Nothing written, and a compact's own kind of list.
    expect(said(canon([0, 0, 1, 1, 1, 1])).done).toBeNull();
    expect(said(canon([0x0001, 32, 1, 1, 1, 1])).done).toBeNull();

    expect(said(nikon(1, 3)).done).toEqual(ALL);
    expect(said(nikon(0, 0)).done).toEqual(['fringes']);

    expect(said(olympus('E-30', 1, 1)).done).toEqual([
      'distortion',
      'vignetting',
    ]);
    expect(said(olympus('E-30', 0, 0)).done).toEqual([]);
    // Without a mirror it always does, whatever its setting for older lenses.
    expect(said(olympus('E-M5MarkII', 0, 0)).done).toEqual([
      'distortion',
      'fringes',
    ]);

    expect(said(pentax([1, 1, 0])).done).toEqual(['distortion', 'fringes']);
    expect(said(pentax([0, 0, 0])).done).toEqual([]);
  });

  it('is known of cameras that always do it and never say so', () => {
    const of = (make: string, model: string) =>
      said(shot({ make, model })).done;
    expect(of('FUJIFILM', 'X-T5')).toEqual(ALL);
    expect(of('FUJIFILM', 'FinePix S5Pro')).toBeNull();
    expect(of('Apple', 'iPhone 15 Pro')).toEqual(ALL);
    expect(of('LEICA CAMERA AG', 'LEICA Q2')).toEqual(ALL);
    expect(of('LEICA CAMERA AG', 'LEICA M11')).toBeNull();
    expect(of('samsung', 'SM-S918N')).toEqual(ALL);
    expect(of('SAMSUNG', 'NX500')).toBeNull();
  });

  it('can’t be told of a file that says nothing', () => {
    expect(said(shot({ make: 'Canon', model: 'Canon EOS 5D' }))).toEqual({
      done: null,
      turn: 0,
    });
    expect(readLensSaid(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9))).toEqual({
      done: null,
      turn: 0,
    });
  });

  it('says how the camera lay', () => {
    const turn = (orientation: number) =>
      said(shot({ make: 'SONY', orientation })).turn;
    expect([1, 3, 6, 8].map(turn)).toEqual([0, 180, 90, 270]);
  });

  it('is what Lightroom undid, in a picture it made', () => {
    const made = (crs: string) => {
      const xmp = `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description ${crs}/></x:xmpmeta>`;
      const length = xmp.length + 2;
      return readLensSaid(
        Uint8Array.from([
          ...[0xff, 0xd8, 0xff, 0xe1, length >> 8, length & 0xff],
          ...[...xmp].map((each) => each.charCodeAt(0)),
          ...[0xff, 0xd9],
        ]),
      ).done;
    };
    const applied = 'crs:AlreadyApplied="True"';
    expect(made(`crs:LensProfileEnable="1" ${applied}`)).toEqual(ALL);
    expect(made(`crs:AutoLateralCA="1" ${applied}`)).toEqual(['fringes']);
    expect(made(`crs:LensProfileEnable="0" ${applied}`)).toBeNull();
    // Settings written beside a picture they aren't in yet.
    expect(
      made('crs:LensProfileEnable="1" crs:AlreadyApplied="False"'),
    ).toBeNull();
  });
});
