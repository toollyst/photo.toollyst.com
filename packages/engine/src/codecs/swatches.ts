import { rgbOfHex, rgbOfLab } from '../core/color/color-space';
import { writtenColors } from './written-colors';

/*
 * Swatch files, as Adobe's apps trade them: Adobe Swatch Exchange (.ase:
 * Illustrator, Photoshop, InDesign; RGB, CMYK, Lab and gray, global, spot
 * or plain, in groups) read and written, and Photoshop's own swatches
 * (.aco: version 1, with names from version 2; RGB, HSB, CMYK, Lab, gray)
 * read. Colors come in as sRGB `#rrggbb` (CMYK without a profile, ink
 * taken away from white), each with the name of the group it is in. Bytes
 * only. Pure.
 */

/** A swatch as a file has it. */
export type SwatchEntry = {
  name: string;
  color: string;
  /** Global (or spot): what is set from it follows it. */
  global: boolean;
  /** An ink of its own (an .ase's spot colors), and the four inks (%) that stand for it when the file says. */
  spot?: { cmyk?: [number, number, number, number] };
  /** The group it is in; an .aco has none. */
  group?: string;
};

/** What a block of an .ase is. */
const COLOR = 0x0001;
const GROUP_START = 0xc001;
const GROUP_END = 0xc002;

/** How a color of an .ase is used: a global one, an ink of its own, or any. */
const GLOBAL = 0;
const SPOT = 1;
const PLAIN = 2;

type Inks = [number, number, number, number];
/** A share of ink as % to a tenth: a file's floats aren't whole. */
const percent = (share: number) => Math.round(share * 1000) / 10;

const hex2 = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, '0');
const hexOf = (r: number, g: number, b: number) =>
  `#${hex2(r)}${hex2(g)}${hex2(b)}`;

/** Ink (0–1 each) as the screen color, without a profile. */
const cmyk = (c: number, m: number, y: number, k: number) =>
  hexOf(
    255 * (1 - c) * (1 - k),
    255 * (1 - m) * (1 - k),
    255 * (1 - y) * (1 - k),
  );

/** Hue (0–360), saturation and brightness (0–1) as a color. */
function hsb(h: number, s: number, v: number) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return 255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return hexOf(f(5), f(3), f(1));
}

const lab = (L: number, a: number, b: number) => {
  const [r, g, bl] = rgbOfLab(L, a, b);
  return hexOf(r, g, bl);
};

/** UTF-16 big-endian, `count` code units from `at`, without its closing null. */
function utf16(view: DataView, at: number, count: number) {
  let text = '';
  for (let k = 0; k < count; k++) {
    text += String.fromCharCode(view.getUint16(at + k * 2));
  }
  return text.replace(/\0+$/, '');
}

function readAse(view: DataView): SwatchEntry[] {
  const swatches: SwatchEntry[] = [];
  const blocks = view.getUint32(8);
  let at = 12;
  let group = '';
  for (let n = 0; n < blocks && at + 6 <= view.byteLength; n++) {
    const type = view.getUint16(at);
    const length = view.getUint32(at + 2);
    const start = at + 6;
    at = start + length;
    if (type === GROUP_END) group = '';
    if (at > view.byteLength) continue;
    if (type === GROUP_START)
      group = utf16(view, start + 2, view.getUint16(start));
    if (type !== COLOR) continue;
    const nameLength = view.getUint16(start);
    const name = utf16(view, start + 2, nameLength);
    let p = start + 2 + nameLength * 2;
    const model = String.fromCharCode(
      ...[0, 1, 2, 3].map((k) => view.getUint8(p + k)),
    );
    p += 4;
    const f = (k: number) => view.getFloat32(p + k * 4);
    const counts: Record<string, number> = {
      'RGB ': 3,
      CMYK: 4,
      'LAB ': 3,
      Gray: 1,
    };
    const count = counts[model];
    if (!count) continue;
    const color =
      model === 'RGB '
        ? hexOf(f(0) * 255, f(1) * 255, f(2) * 255)
        : model === 'CMYK'
          ? cmyk(f(0), f(1), f(2), f(3))
          : model === 'LAB '
            ? // L as a share (0–1) or as it is (0–100).
              lab(f(0) <= 1 ? f(0) * 100 : f(0), f(1), f(2))
            : hexOf(f(0) * 255, f(0) * 255, f(0) * 255);
    const kind = view.getUint16(p + count * 4);
    swatches.push({
      name: name || color,
      color,
      global: kind !== 2,
      ...(kind === SPOT
        ? {
            spot:
              model === 'CMYK'
                ? { cmyk: [f(0), f(1), f(2), f(3)].map(percent) as Inks }
                : {},
          }
        : {}),
      ...(group ? { group } : {}),
    });
  }
  return swatches;
}

function acoColor(space: number, w: number, x: number, y: number, z: number) {
  switch (space) {
    case 0:
      return hexOf(w / 257, x / 257, y / 257);
    case 1:
      return hsb((w / 65535) * 360, x / 65535, y / 65535);
    case 2:
      // Ink as the room left: 0 is all ink.
      return cmyk(1 - w / 65535, 1 - x / 65535, 1 - y / 65535, 1 - z / 65535);
    case 7:
      return lab(w / 100, ((x << 16) >> 16) / 100, ((y << 16) >> 16) / 100);
    case 8: {
      // Gray as ink: 10000 is black.
      const v = 255 * (1 - w / 10000);
      return hexOf(v, v, v);
    }
    default:
      return null;
  }
}

function readAco(view: DataView): SwatchEntry[] {
  const read = (at: number, named: boolean) => {
    const count = view.getUint16(at + 2);
    const out: { name: string; color: string | null }[] = [];
    let p = at + 4;
    for (let n = 0; n < count && p + 10 <= view.byteLength; n++) {
      const [space, w, x, y, z] = [0, 1, 2, 3, 4].map((k) =>
        view.getUint16(p + k * 2),
      );
      p += 10;
      let name = '';
      if (named) {
        const length = view.getUint32(p);
        name = utf16(view, p + 4, length);
        p += 4 + length * 2;
      }
      out.push({ name, color: acoColor(space, w, x, y, z) });
    }
    return { out, end: p };
  };
  const first = read(0, view.getUint16(0) === 2);
  let entries = first.out;
  // Version 1 then version 2, the same colors with names.
  if (
    view.getUint16(0) === 1 &&
    first.end + 4 <= view.byteLength &&
    view.getUint16(first.end) === 2
  ) {
    entries = read(first.end, true).out;
  }
  return entries.flatMap(({ name, color }) =>
    color ? [{ name: name || color, color, global: false }] : [],
  );
}

/** The swatches of an .ase or .aco file, or the colors a style sheet, a page or an SVG says; null when it has none. */
export function readSwatchFile(bytes: Uint8Array): SwatchEntry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (bytes.length >= 12 && view.getUint32(0) === 0x41534546) {
      return readAse(view); // ASEF
    }
    if (bytes.length >= 4 && [1, 2].includes(view.getUint16(0))) {
      const swatches = readAco(view);
      return swatches.length ? swatches : null;
    }
  } catch {
    // Cut short: what it has is not a swatch file this reads.
  }
  // Text, as a web file is, has no zero bytes.
  if (bytes.includes(0)) return null;
  const said = writtenColors(new TextDecoder().decode(bytes));
  return said.length ? said : null;
}

/** A name with its length before it, closed by a null, in UTF-16. */
function nameBytes(name: string): Uint8Array {
  const text = `${name.slice(0, 255)}\0`;
  const data = new DataView(new ArrayBuffer(2 + text.length * 2));
  data.setUint16(0, text.length);
  for (let i = 0; i < text.length; i++) {
    data.setUint16(2 + i * 2, text.charCodeAt(i));
  }
  return new Uint8Array(data.buffer);
}

type Block = { type: number; bytes: Uint8Array };

function colorBlock({ name, color, global, spot }: SwatchEntry): Block {
  const named = nameBytes(name);
  const inks = spot?.cmyk?.map((v) => v / 100);
  const values = inks ?? rgbOfHex(color).map((v) => v / 255);
  const bytes = new Uint8Array(named.length + 4 + values.length * 4 + 2);
  bytes.set(named);
  const data = new DataView(bytes.buffer);
  let at = named.length;
  for (const c of inks ? 'CMYK' : 'RGB ') data.setUint8(at++, c.charCodeAt(0));
  for (const v of values) {
    data.setFloat32(at, v);
    at += 4;
  }
  data.setUint16(at, spot ? SPOT : global ? GLOBAL : PLAIN);
  return { type: COLOR, bytes };
}

/** Swatches as an Adobe Swatch Exchange file (.ase): RGB (an ink of its own as the four that stand for it, when it says), global, spot or plain, those in no group first, then each group's. */
export function writeAse(swatches: readonly SwatchEntry[]): Uint8Array {
  const alone = swatches.filter(({ group }) => !group);
  const groups = [...new Set(swatches.flatMap(({ group }) => group || []))];
  const blocks: Block[] = [
    ...alone.map(colorBlock),
    ...groups.flatMap((group) => [
      { type: GROUP_START, bytes: nameBytes(group) },
      ...swatches.filter((each) => each.group === group).map(colorBlock),
      { type: GROUP_END, bytes: new Uint8Array(0) },
    ]),
  ];
  const size =
    12 + blocks.reduce((sum, block) => sum + 6 + block.bytes.length, 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x41534546);
  view.setUint16(4, 1);
  view.setUint16(6, 0);
  view.setUint32(8, blocks.length);
  let at = 12;
  for (const { type, bytes } of blocks) {
    view.setUint16(at, type);
    view.setUint32(at + 2, bytes.length);
    out.set(bytes, at + 6);
    at += 6 + bytes.length;
  }
  return out;
}
