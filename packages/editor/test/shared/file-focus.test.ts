import {
  ascii,
  directory,
  jpeg,
  own,
  shot,
  tiffHead,
} from '@photo/test-assets/camera-notes';
import { describe, expect, it } from 'vitest';

import { fileFocus, readFocus } from '../../src/shared/lib/file-focus';

/*
 * Where cameras write what they focused on, each maker's notes made here as
 * its cameras write them. Checked against ExifTool's own reading of its
 * sample files of 3,500 cameras (docs/build/items/N-09.md).
 */

const canon =
  ({
    x = [-1000, 0, 1500],
    y = [0, 500, -1000],
    sharp = 0b100,
    picked = 0,
    mode = 0,
    kind = 248,
    turned = 0,
    size = [6000, 4000],
  } = {}) =>
  (at: number) => {
    const list = [
      0,
      2,
      x.length,
      x.length,
      ...size,
      ...size,
      ...x.map(() => 300),
      ...x.map(() => 200),
      ...x,
      ...y,
      sharp,
      picked,
    ];
    list[0] = list.length * 2;
    return directory(
      [
        [0x01, { short: [16, 0, 0, 0, 0, 0, 0, mode] }],
        [0x04, { signed: [...Array(26).fill(0), kind, turned] }],
        [0x26, { short: list }],
      ],
      at,
    );
  };

const sony =
  ({
    place = [6000, 4000, 1500, 3000],
    frame = [300, 200, 257],
    mode = 2,
  } = {}) =>
  (at: number) =>
    directory(
      [
        [0x201b, { bytes: Uint8Array.of(mode) }],
        [0x2027, { short: place }],
        [
          0x2037,
          { bytes: Uint8Array.from(frame.flatMap((n) => [n & 0xff, n >> 8])) },
        ],
      ],
      at,
    );

const nikon = (
  record: Uint8Array,
  { mode = 'AF-S  ', crop = [0, 6000, 4000, 6000, 4000, 0, 0] } = {},
) =>
  (() => {
    const inner = directory(
      [
        [0x07, { text: mode }],
        [0x1b, { short: crop }],
        [0xb7, { bytes: record }],
      ],
      8,
      false,
    );
    const bytes = Uint8Array.from([
      ...ascii('Nikon\0\x02\x10\0\0'),
      ...tiffHead(false),
      ...inner,
    ]);
    return () => bytes;
  })();

/** Nikon's record of its version, with numbers at places in it. */
function nikonRecord(
  version: string,
  shorts: Record<number, number>,
  bytes: Record<number, number> = {},
  little = true,
) {
  const record = new Uint8Array(0x60);
  record.set(ascii(version));
  const view = new DataView(record.buffer);
  for (const [at, n] of Object.entries(shorts)) {
    view.setUint16(Number(at), n, little);
  }
  for (const [at, n] of Object.entries(bytes)) record[Number(at)] = n;
  return record;
}

const at = (block: Uint8Array) => readFocus(jpeg(block));
const places = (block: Uint8Array) =>
  at(block)?.places.map(({ x, y }) => [
    Math.round(x * 1000) / 1000,
    Math.round(y * 1000) / 1000,
  ]);

describe('Canon', () => {
  const make = 'Canon';
  const model = 'Canon EOS R6';
  it('says which of its points were sharp, counted up from the middle', () => {
    expect(at(shot({ make, model, notes: canon() }))).toEqual({
      places: [{ x: 0.75, y: 0.75, width: 0.05, height: 0.05 }],
      sure: true,
      size: { width: 6000, height: 4000 },
    });
  });
  it('else the point that was picked, not surely sharp', () => {
    const focus = at(
      shot({ make, model, notes: canon({ sharp: 0, picked: 1 }) }),
    );
    expect(focus?.sure).toBe(false);
    expect(focus?.places[0].x).toBeCloseTo(1 / 3, 9);
  });
  it('counts down in its compacts, and says how it turned their pictures', () => {
    const compact = { kind: 250, sharp: 2 };
    expect(places(shot({ make, model, notes: canon(compact) }))).toEqual([
      [0.5, 0.625],
    ]);
    expect(
      places(
        shot({
          make,
          model: 'Canon PowerShot SX720 HS',
          size: [4000, 6000],
          notes: canon({ ...compact, sharp: 4, turned: 3 }),
        }),
      ),
    ).toEqual([[0.25, 0.25]]);
  });
  it('says nothing of a photo focused by hand', () => {
    expect(at(shot({ make, model, notes: canon({ mode: 3 }) }))).toBeNull();
  });
  it('is read in its own byte order, and from the notes a DNG keeps', () => {
    expect(
      places(shot({ make, model, notes: canon(), little: false })),
    ).toEqual([[0.75, 0.75]]);
    // Counted from where they were in the camera's file.
    const was = 1234;
    const notes = canon()(was);
    const kept = Uint8Array.from([
      ...ascii('Adobe\0MakN'),
      0,
      0,
      (notes.length + 6) >> 8,
      (notes.length + 6) & 0xff,
      0x49,
      0x49,
      0,
      0,
      was >> 8,
      was & 0xff,
      ...notes,
    ]);
    expect(
      places(shot({ make, model, main: [[0xc634, { bytes: kept }]] })),
    ).toEqual([[0.75, 0.75]]);
  });
});

describe('Sony', () => {
  const make = 'SONY';
  it('says a place and its size', () => {
    expect(
      at(shot({ make, model: 'ILCE-7M4', notes: sony() }))?.places,
    ).toEqual([{ x: 0.25, y: 0.75, width: 0.05, height: 0.05 }]);
  });
  it('writes the middle where it doesn’t know, with no size', () => {
    const middle = { place: [6000, 4000, 3000, 2000] };
    expect(
      at(shot({ make, notes: sony({ ...middle, frame: [0, 0, 0] }) })),
    ).toBeNull();
    expect(places(shot({ make, notes: sony(middle) }))).toEqual([[0.5, 0.5]]);
  });
  it('says nothing by hand; most compacts leave how unsaid', () => {
    const notes = sony({ mode: 0 });
    expect(at(shot({ make, model: 'ILCE-7M4', notes }))).toBeNull();
    expect(places(shot({ make, model: 'DSC-HX80', notes }))).toEqual([
      [0.25, 0.75],
    ]);
  });
  it('is upright whichever way the camera was held', () => {
    const turned = (orientation: number) =>
      at(shot({ make, orientation, notes: sony() }));
    expect(
      [1, 2, 3, 4, 5, 6, 7, 8].map((each) => {
        const [{ x, y }] = turned(each)?.places ?? [];
        return [x, y];
      }),
    ).toEqual([
      [0.25, 0.75],
      [0.75, 0.75],
      [0.75, 0.25],
      [0.25, 0.25],
      [0.75, 0.25],
      [0.25, 0.25],
      [0.25, 0.75],
      [0.75, 0.75],
    ]);
    expect(turned(6)?.size).toEqual({ width: 4000, height: 6000 });
  });
  it('isn’t said of a picture cropped or turned since', () => {
    for (const size of [
      [4000, 4000],
      [4000, 6000],
    ] as const) {
      expect(at(shot({ make, size: [...size], notes: sony() }))).toBeNull();
    }
    // Made smaller, it is the same picture.
    expect(places(shot({ make, size: [1500, 1000], notes: sony() }))).toEqual([
      [0.25, 0.75],
    ]);
  });
});

describe('Nikon', () => {
  const make = 'NIKON CORPORATION';
  it('says an area of its sensor, whichever way round its numbers are', () => {
    const area = { 62: 6000, 64: 4000, 66: 1500, 68: 1000, 70: 300, 72: 400 };
    for (const little of [true, false]) {
      expect(
        at(
          shot({
            make,
            model: 'NIKON Z 9',
            notes: nikon(nikonRecord('0400', area, {}, little)),
          }),
        )?.places,
      ).toEqual([{ x: 0.25, y: 0.25, width: 0.05, height: 0.1 }]);
    }
  });
  it('takes the middle of the frame for a picture of another shape', () => {
    const area = { 62: 6000, 64: 4000, 66: 1500, 68: 1000, 70: 300, 72: 400 };
    const block = shot({
      make,
      size: [4000, 4000],
      notes: nikon(nikonRecord('0400', area)),
    });
    expect(at(block)?.places[0].x).toBeCloseTo(0.125, 9);
    expect(at(block)?.places[0].y).toBeCloseTo(0.25, 9);
  });
  it('numbers the points of its viewfinder: known where the camera’s are', () => {
    // 51 points: the 1st is the middle, the 6th right of it, the 3rd at the top.
    const record = nikonRecord('0100', {}, { 6: 1, 8: 0b100101 });
    const block = (model: string, crop?: number[]) =>
      shot({ make, model, notes: nikon(record, { crop }) });
    expect(places(block('NIKON D750'))).toEqual([
      [0.5, 0.5],
      [0.5, 0.371],
      [0.547, 0.5],
    ]);
    expect(at(block('NIKON D9999'))).toBeNull();
    // Only the middle of the sensor kept (DX): the points lie farther out.
    expect(
      places(block('NIKON D750', [2, 6000, 4000, 4000, 2666, 1000, 667])),
    ).toEqual([
      [0.5, 0.5],
      [0.5, 0.306],
      [0.571, 0.5],
    ]);
  });
  it('says nothing by hand', () => {
    const area = { 62: 6000, 64: 4000, 66: 1500, 68: 1000, 70: 300, 72: 400 };
    const notes = nikon(nikonRecord('0400', area), { mode: 'MF    ' });
    expect(at(shot({ make, notes }))).toBeNull();
  });
});

describe('others', () => {
  it('Fujifilm says a pixel of the photo', () => {
    const notes = (mode: number) =>
      own('FUJIFILM\x0c\0\0\0', [
        [0x1021, { short: [mode] }],
        [0x1023, { short: [1500, 1000] }],
      ]);
    const make = 'FUJIFILM';
    expect(places(shot({ make, notes: notes(0) }))).toEqual([[0.25, 0.25]]);
    expect(at(shot({ make, notes: notes(1) }))).toBeNull();
  });
  it('Olympus and OM System say shares, a directory further in', () => {
    const settings = directory(
      [
        [0x301, { short: [0, 65] }],
        [
          0x305,
          {
            rational: [
              [0, 1],
              [1, 5],
              [2, 5],
              [1, 5],
              [2, 5],
            ],
          },
        ],
      ],
      200,
    );
    for (const [make, name, skip] of [
      ['OLYMPUS CORPORATION', 'OLYMPUS\0II\x03\0', 12],
      ['OM Digital Solutions', 'OM SYSTEM\0\0\0II\x04\0', 16],
    ] as const) {
      const notes = () => {
        const bytes = new Uint8Array(200 + settings.length);
        bytes.set(own(name, [[0x2020, { long: [200] }]], skip)());
        bytes.set(settings, 200);
        return bytes;
      };
      expect(places(shot({ make, notes }))).toEqual([[0.2, 0.4]]);
    }
  });
  it('Panasonic says shares, and a number too large where it doesn’t know', () => {
    const notes = (x: number) => (at: number) =>
      Uint8Array.from([
        ...ascii('Panasonic\0\0\0'),
        ...directory(
          [
            [0x07, { short: [1] }],
            [
              0x4d,
              {
                rational: [
                  [x, 256],
                  [64, 256],
                ],
              },
            ],
          ],
          at + 12,
        ),
      ]);
    const make = 'Panasonic';
    expect(places(shot({ make, notes: notes(128) }))).toEqual([[0.5, 0.25]]);
    expect(at(shot({ make, notes: notes(0xffffffff) }))).toBeNull();
  });
  it('a phone’s subject area, unless it is the whole scene', () => {
    const area = (short: number[]) =>
      shot({
        make: 'Apple',
        size: [4000, 3000],
        exif: [[0x9214, { short }]],
      });
    expect(at(area([1000, 600, 400, 300]))?.places).toEqual([
      { x: 0.25, y: 0.2, width: 0.1, height: 0.1 },
    ]);
    expect(at(area([2015, 1511, 2217, 1330]))).toBeNull();
  });
  it('a camera no one knows, damaged notes and a file with none say nothing', async () => {
    expect(at(shot({ make: 'Zorki', notes: sony() }))).toBeNull();
    for (const make of ['Canon', 'SONY', 'NIKON', 'FUJIFILM', 'OLYMPUS']) {
      const noise = Uint8Array.from({ length: 300 }, (_, i) => (i * 73) % 251);
      expect(at(shot({ make, notes: () => noise }))).toBeNull();
    }
    expect(readFocus(new Uint8Array(20))).toBeNull();
    expect(await fileFocus(new Blob([]))).toBeNull();
  });
});
