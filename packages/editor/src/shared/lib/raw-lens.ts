import {
  type AtRadii,
  everyRadius,
  type LensDoing,
  type LensMeasured,
} from '@photo/engine';

import {
  type Entry,
  numberAt,
  readIfd,
  startsWith,
  type Tiff,
  textAt,
  tiffOf,
} from './tiff-read';

/*
 * What a RAW file tells of the lens that took it: the camera's own tables
 * in Sony's and Fujifilm's files (their places as ExifTool documents them,
 * what the numbers mean measured on real files against the pictures the
 * cameras made of them, docs/build/items/N-30.md), and the warps a DNG
 * asks for (Adobe's DNG specification, OpcodeList2 and 3). Pure but for
 * reading the file.
 */

export type RawLens = {
  /** What the file tells, its radii in the half diagonals of the picture its camera makes. */
  lens: Omit<LensMeasured, 'name'> | null;
  /** That half diagonal in the RAW's pixels; null where the file doesn't say. */
  half: number | null;
  /** What the camera undid in the RAW's own numbers already. */
  done: LensDoing[];
};

const NOTHING: RawLens = { lens: null, half: null, done: [] };

type Ifd = { tiff: Tiff; entries: Map<number, Entry> };

const list = ({ tiff, entries }: Ifd, tag: number): number[] => {
  const entry = entries.get(tag);
  return entry
    ? Array.from(
        { length: entry.count },
        (_, i) => numberAt(tiff, entry, i) ?? Number.NaN,
      )
    : [];
};

/** The least light a lens lets come to a corner, and still is corrected. */
const DARKEST = 0.05;

/** A table whose ratios a lens can have; undefined when it isn't one, or is of a lens that does nothing. */
const sound = (table: AtRadii, least = 0.4): AtRadii | undefined =>
  table.length >= 3 &&
  table.every(([, value]) => value > least && value < 1.6) &&
  table.some(([, value]) => value !== 1)
    ? table
    : undefined;

const isTold = (lens: NonNullable<RawLens['lens']>) =>
  !!(lens.bend || lens.red || lens.blue || lens.light || lens.lean);

/*
 * Sony: tables beside the picture's own size, as many knots as the first
 * number says, each half a step farther than the last whole one. The
 * vignetting's is there too, but the camera has evened the RAW by it.
 */
const SONY = {
  shade: 0x7031,
  color: 0x7035,
  bend: 0x7037,
  crop: [0xc620, 0x74c8],
  /** "Auto", and a newer camera's. */
  evened: [257, 272],
};

function sony(ifd: Ifd): RawLens | null {
  const knots = (tag: number, colors: number) => {
    const [count = 0, ...values] = list(ifd, tag);
    const n = count / colors;
    return Number.isInteger(n) && n >= 3 && values.length >= count
      ? Array.from({ length: colors }, (_, c) =>
          values.slice(c * n, (c + 1) * n),
        )
      : null;
  };
  const at = (values: readonly number[], unit: number) =>
    sound(
      values.map(
        (value, i) =>
          [(i + 0.5) / (values.length - 1), 1 + value * unit] as const,
      ),
    );
  const bend = knots(SONY.bend, 1);
  const colors = knots(SONY.color, 2);
  const [shade] = list(ifd, SONY.shade);
  if (!bend && !colors && shade === undefined) return null;
  const warp = bend && at(bend[0], 2 ** -14);
  const [red, blue] = colors?.map((each) => at(each, 2 ** -21)) ?? [];
  const [wide, high] =
    SONY.crop.map((tag) => list(ifd, tag)).find((size) => size.length === 2) ??
    [];
  const lens = {
    ...(warp
      ? { bend: everyRadius(warp).map(([r, by]) => [r, r * by] as const) }
      : {}),
    ...(red ? { red: everyRadius(red) } : {}),
    ...(blue ? { blue: everyRadius(blue) } : {}),
  };
  return {
    lens: isTold(lens) ? lens : null,
    half: wide && high ? Math.hypot(wide, high) / 2 : null,
    done: SONY.evened.includes(shade) ? ['vignetting'] : [],
  };
}

/*
 * Fujifilm: after a first number, the knots' radii in the photo and how
 * much farther from the middle the lens put them, in hundredths, and how
 * much of the light came there. Its table of colors is left: on real files
 * its blue moved most pictures' blue farther off than it was.
 */
const FUJI = { inside: 0xf000, bend: 0xf00b, light: 0xf010 };

function fujifilm(ifd: Ifd, half: number | null): RawLens | null {
  const table = (
    tag: number,
    of: (value: number) => number,
    least?: number,
  ) => {
    const [, ...values] = list(ifd, tag);
    const n = values.length / 2;
    if (!Number.isInteger(n) || n < 3) return undefined;
    const knots = values
      .slice(0, n)
      .map((radius, i) => [radius, of(values[n + i])] as const);
    return sound(knots[0][0] > 0 ? [[0, 1], ...knots] : knots, least);
  };
  const bend = table(FUJI.bend, (value) => 1 + value / 100);
  const light = table(FUJI.light, (value) => value / 100, DARKEST);
  if (!bend && !light) return null;
  return {
    lens: {
      ...(bend
        ? { bend: everyRadius(bend).map(([r, by]) => [r / by, r] as const) }
        : {}),
      ...(light ? { light: everyRadius(light) } : {}),
    },
    half,
    done: [],
  };
}

const DNG = {
  version: 0xc612,
  kind: 0x00fe,
  size: [0x0100, 0x0101],
  active: 0xc68d,
  /** What is asked for of the sensor's numbers, and of the picture made of them. */
  before: 0xc741,
  after: 0xc74e,
  warp: 1,
  fisheye: 2,
  light: 3,
};

/** One thing a DNG asks for: which, and its numbers after the count of its planes, if it has one. */
type Asked = { id: number; planes: number; values: number[] };

/** A DNG's list of them: always the larger end first. */
function asked({ tiff: { view }, entries }: Ifd, tag: number): Asked[] {
  const entry = entries.get(tag);
  if (!entry || entry.count < 4) return [];
  const end = entry.at + entry.count;
  const many = view.getUint32(entry.at);
  const all: Asked[] = [];
  let at = entry.at + 4;
  for (let i = 0; i < many && at + 16 <= end; i++) {
    const id = view.getUint32(at);
    const from = at + 16;
    const to = from + view.getUint32(at + 12);
    at = to;
    if (to > end) break;
    const hasPlanes = id === DNG.warp || id === DNG.fisheye;
    if (!hasPlanes && id !== DNG.light) continue;
    const start = from + (hasPlanes ? 4 : 0);
    all.push({
      id,
      planes: hasPlanes ? view.getUint32(from) : 1,
      values: Array.from({ length: Math.floor((to - start) / 8) }, (_, n) =>
        view.getFloat64(start + n * 8),
      ),
    });
  }
  return all;
}

/** Radii a warp is read at, a little past a corner. */
const RADII = Array.from({ length: 96 }, (_, i) => ((i + 1) * 1.06) / 96);

function dng(ifd: Ifd): RawLens | null {
  const [top = 0, left = 0, bottom, right] = list(ifd, DNG.active);
  const [width, height] = DNG.size.map((tag) => list(ifd, tag)[0] ?? 0);
  const [wide, high] =
    right && bottom ? [right - left, bottom - top] : [width, height];
  if (!(wide > 0 && high > 0)) return null;
  const half = Math.hypot(wide, high) / 2;
  const lens: NonNullable<RawLens['lens']> = {};
  /** From the lens's middle to the farthest corner, in half diagonals: what its radii are counted in. */
  const reach = (h: number, v: number) => {
    const [x, y] = [(h - 0.5) * wide, (v - 0.5) * high];
    lens.middle = [x / half, y / half];
    return Math.hypot(Math.abs(x) + wide / 2, Math.abs(y) + high / 2) / half;
  };
  let bent = (r: number) => r;
  const even = ({ values }: Asked) => {
    if (values.length < 7) return;
    const far = reach(values[5], values[6]);
    const [k0, k1, k2, k3, k4] = values;
    const isBent = !!lens.bend;
    lens.light = sound(
      RADII.map((r) => {
        const r2 = (r / far) ** 2;
        const gain =
          1 + r2 * (k0 + r2 * (k1 + r2 * (k2 + r2 * (k3 + r2 * k4))));
        return [isBent ? bent(r) : r, 1 / gain] as const;
      }),
      DARKEST,
    );
  };
  const warp = ({ id, planes, values }: Asked) => {
    const each = id === DNG.warp ? 6 : 4;
    if (planes < 1 || values.length < planes * each + 2) return;
    const far = reach(values[planes * each], values[planes * each + 1]);
    const plane = (p: number) => {
      const k = values.slice(p * each, (p + 1) * each);
      return (r: number) => {
        const d = r / far;
        const t = id === DNG.warp ? d : Math.atan(d);
        const t2 = t * t;
        return far * t * (k[0] + t2 * (k[1] + t2 * (k[2] + t2 * k[3])));
      };
    };
    const green = plane(planes > 2 ? 1 : 0);
    bent = green;
    lens.bend = RADII.map((r) => [r, green(r)] as const);
    if (planes > 2) {
      const against = (color: (r: number) => number) =>
        sound(RADII.map((r) => [green(r), color(r) / green(r)] as const));
      lens.red = against(plane(0));
      lens.blue = against(plane(2));
    }
    if (id === DNG.warp) {
      const of = planes > 2 ? each : 0;
      const [down, across] = values.slice(of + 4, of + 6);
      if (down || across) lens.lean = [across / far, down / far];
    }
  };
  for (const tag of [DNG.before, DNG.after]) {
    for (const each of asked(ifd, tag)) {
      if (each.id === DNG.light) even(each);
      else if (!lens.bend) warp(each);
    }
  }
  const good = lens.bend?.every(([r, to]) => to > r * 0.3 && to < r * 3);
  if (lens.bend && !good) return null;
  return isTold(lens) ? { lens, half, done: [] } : null;
}

/** What a TIFF-built RAW's bytes tell: in the directory of its full picture, among those inside the first. */
function inTiff(bytes: Uint8Array): RawLens | null {
  const tiff = tiffOf(bytes);
  if (!tiff) return null;
  const main = {
    tiff,
    entries: readIfd(tiff, tiff.view.getUint32(4, tiff.little)),
  };
  const inside = list(main, 0x014a).map((at) => ({
    tiff,
    entries: readIfd(tiff, at),
  }));
  const isDng = main.entries.has(DNG.version);
  const make = main.entries.get(0x010f);
  const read = isDng
    ? dng
    : /^sony/i.test((make && textAt(tiff, make)) ?? '')
      ? sony
      : null;
  if (!read) return null;
  for (const ifd of [...inside, main]) {
    if (isDng && (list(ifd, DNG.kind)[0] ?? 0) !== 0) continue;
    const told = read(ifd);
    if (told) return told;
  }
  return null;
}

const RAF = 'FUJIFILMCCD-RAW ';
/** A RAF's list of its own, and its sensor's directory: where each is told. */
const RAF_AT = { list: 92, sensor: 100, bytes: 128 * 1024 };

/** Half the diagonal of the picture a RAF's camera makes, by its own list. */
function rafHalf(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const many = Math.min(256, view.getUint32(0));
  for (let i = 0, at = 4; i < many && at + 8 <= bytes.length; i++) {
    const size = view.getUint16(at + 2);
    if (view.getUint16(at) === 0x0111 && size === 4) {
      return Math.hypot(view.getUint16(at + 4), view.getUint16(at + 6)) / 2;
    }
    at += 4 + size;
  }
  return null;
}

async function inRaf(file: Blob, head: DataView): Promise<RawLens | null> {
  const part = async (at: number) =>
    new Uint8Array(await file.slice(at, at + RAF_AT.bytes).arrayBuffer());
  const [own, sensor] = await Promise.all([
    part(head.getUint32(RAF_AT.list)),
    part(head.getUint32(RAF_AT.sensor)),
  ]);
  const tiff = tiffOf(sensor);
  if (!tiff) return null;
  const main = {
    tiff,
    entries: readIfd(tiff, tiff.view.getUint32(4, tiff.little)),
  };
  const [at] = list(main, FUJI.inside);
  const entries = at ? readIfd(tiff, at) : main.entries;
  return fujifilm({ tiff, entries }, own.length > 8 ? rafHalf(own) : null);
}

/** Where a RAW built on TIFF has its directories, mostly; else anywhere. */
const HEAD = 4 * 1024 * 1024;

const known = new WeakMap<Blob, Promise<RawLens>>();

/** What a RAW file tells of its lens, read once; nothing when it tells none, or can't be read. */
export function fileRawLens(file: Blob): Promise<RawLens> {
  let read = known.get(file);
  if (!read) {
    read = (async () => {
      const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
      if (startsWith(head, 0, RAF) && head.length > RAF_AT.sensor + 4) {
        return inRaf(file, new DataView(head.buffer));
      }
      const told = inTiff(head);
      if (told || file.size <= HEAD || !tiffOf(head)) return told;
      return inTiff(new Uint8Array(await file.arrayBuffer()));
    })().then(
      (told) => told ?? NOTHING,
      () => NOTHING,
    );
    known.set(file, read);
  }
  return read;
}
