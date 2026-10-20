import {
  ensureFont,
  type HeldFont,
  heldFamily,
  LOCAL_FONT,
  readsLocalFonts,
} from './fonts';
import { deviceStack } from './layout';

/*
 * The device's font stacks (Sans, Serif …) as files: the installed face
 * the browser draws a stack with, found among the faces of the stack's
 * named families by measuring both, so outlines read from it are the
 * letters drawn. A stack drawn with a face the device doesn't list (a
 * Mac's system font) has none, and stays a picture in vector files.
 */

/** Faces each stack may draw with, by PostScript name, in the stack's order (a Mac's and Windows'). */
export const DEVICE_FACES: Record<string, string[]> = {
  sans: [
    'SegoeUI',
    'SegoeUI-Bold',
    'SegoeUI-Black',
    'Roboto-Regular',
    'Roboto-Bold',
    'Roboto-Black',
    'Helvetica',
    'Helvetica-Bold',
    'ArialMT',
    'Arial-BoldMT',
  ],
  serif: [
    'Georgia',
    'Georgia-Bold',
    'TimesNewRomanPSMT',
    'TimesNewRomanPS-BoldMT',
    'Times-Roman',
    'Times-Bold',
  ],
  mono: [
    'Menlo-Regular',
    'Menlo-Bold',
    'Consolas',
    'Consolas-Bold',
    'CourierNewPSMT',
    'CourierNewPS-BoldMT',
  ],
  impact: ['Impact'],
  hand: [
    'BradleyHandITCTT-Bold',
    'SegoePrint',
    'SegoePrint-Bold',
    'ComicSansMS',
    'ComicSansMS-Bold',
  ],
  rounded: [
    'SFProRounded-Regular',
    'SFProRounded-Bold',
    'SFProRounded-Black',
    'ArialRoundedMTBold',
  ],
};

/** Whether a font value is one of the device's stacks. */
export const isDeviceFont = (font: unknown) =>
  typeof font === 'string' && Object.hasOwn(DEVICE_FACES, font);

/** What is measured of a face: a line and letters that tell faces apart. */
const SAMPLE = ['Hamburgefontsiv 0123', 'R', 'G', 'Q', 'a', 'g', 'W', 'y'];

type Metrics = {
  width: number;
  actualBoundingBoxLeft: number;
  actualBoundingBoxRight: number;
  actualBoundingBoxAscent: number;
  actualBoundingBoxDescent: number;
};

/** A face's print at 100 px: each sample's advance and inked box. */
export const facePrint = (measure: (text: string) => Metrics) =>
  SAMPLE.flatMap((text) => {
    const m = measure(text);
    return [
      m.width,
      m.actualBoundingBoxLeft,
      m.actualBoundingBoxRight,
      m.actualBoundingBoxAscent,
      m.actualBoundingBoxDescent,
    ];
  });

/** Whether two prints are one face: within a quarter pixel at 100 px (a made-up bold is not). */
export const samePrint = (a: number[], b: number[]) =>
  a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) < 0.25);

let measuring: OffscreenCanvasRenderingContext2D | null = null;

function printOf(font: string): number[] | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  measuring ??= new OffscreenCanvas(1, 1).getContext('2d');
  if (!measuring) return null;
  const context = measuring;
  context.font = font;
  return facePrint((text) => context.measureText(text));
}

const found = new Map<string, Promise<HeldFont | null>>();

/**
 * How long a drawing waits for the device to tell a font at all: a font
 * API that hangs never holds up a file. Once it has told one, a slow
 * lookup (the first, on a busy machine) is waited for, up to
 * DEVICE_FACE_LONGEST.
 */
export const DEVICE_FACE_WAIT = 4000;
export const DEVICE_FACE_LONGEST = 30_000;

/** Whether the device has told this thread a font. */
let answered = false;

/** `face`, or null when the device tells nothing within `wait` or the lookup outlasts `longest`. */
const untilAnswered = (
  face: Promise<HeldFont | null>,
  wait: number,
  longest: number,
) =>
  Promise.race([
    face,
    new Promise<null>((resolve) => {
      setTimeout(() => {
        if (!answered) resolve(null);
      }, wait);
      setTimeout(() => resolve(null), longest);
    }),
  ]);

async function findFace(font: string, weight: number) {
  const drawn = printOf(`${weight} 100px ${deviceStack(font)}`);
  if (!drawn) return null;
  for (const name of DEVICE_FACES[font]) {
    await ensureFont(`${LOCAL_FONT}${name}`, weight, '');
    answered = true;
    const held: HeldFont = { kind: 'local', name };
    const print = printOf(`${weight} 100px "${heldFamily(held)}"`);
    if (print && samePrint(drawn, print)) return held;
  }
  return null;
}

/**
 * The installed face a device stack draws with at `weight`, on this
 * thread; null when it is not a stack, or the device has no such face
 * (or doesn't tell its fonts in time: the lookup goes on, and a later
 * drawing takes its answer).
 */
export function deviceFace(
  font: unknown,
  weight: unknown,
): Promise<HeldFont | null> {
  if (!isDeviceFont(font) || !readsLocalFonts()) return Promise.resolve(null);
  const w = Number(weight) || 400;
  const key = `${font}|${w}`;
  let face = found.get(key);
  if (!face) {
    face = findFace(String(font), w);
    found.set(key, face);
  }
  return untilAnswered(face, DEVICE_FACE_WAIT, DEVICE_FACE_LONGEST);
}
