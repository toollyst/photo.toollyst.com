import { labOfXyz } from '../core/color/color-space';
import { type LutTable, lutFromFunction } from '../core/color/lut';
import { type ColorProfile, INTENTS, type Intent } from './icc';
import {
  type BlackGeneration,
  CMYK_DEFAULT,
  type CmykSetup,
  cmykProfile,
  PAPER_SETUPS,
  PAPERS,
  type PrintPaper,
} from './ink';
import { isPressAsset, keptPress, type PressProfile } from './press';
import { srgbProfile } from './profiles';
import { colorProgram } from './program';
import {
  type BakedRgb,
  bakeRgb,
  type ConvertOptions,
  colorTransform,
  readBaked,
} from './transform';

/*
 * A document's color management: the press it is separated for (a Custom
 * CMYK setup, or a printer's own profile), how colors go there (rendering intent, black point
 * compensation) and how a proof shows it on screen (Photoshop's Proof
 * Colors: simulate the paper's white, the ink's black). From these: the
 * proof as a color table the LUT layer runs, the gamut warning, how far
 * each color is from what prints, and a color's ink. Pure.
 */

export type ColorSettings = {
  cmyk?: Partial<CmykSetup>;
  /** A printer's own profile (RGB or CMYK), in place of the Custom CMYK press. */
  press?: PressProfile;
  intent?: Intent;
  blackPoint?: boolean;
  proof?: { paper?: boolean; ink?: boolean };
  /** Plain black is laid over what is under it, which stays on its plates. */
  overprintBlack?: boolean;
  /** How far inks of their own and what they meet go into each other, in mm: no paper shows when the plates are a little off. */
  trap?: number;
};

/** The widest trap, in mm. */
export const MAX_TRAP = 2;

export type ResolvedColor = {
  cmyk: CmykSetup;
  /** The printer profile's name when there is one (it is the press then). */
  press: string | null;
  intent: Intent;
  blackPoint: boolean;
  proof: { paper: boolean; ink: boolean };
};

const BLACKS: readonly BlackGeneration[] = [
  'none',
  'light',
  'medium',
  'heavy',
  'maximum',
];

const between = (v: unknown, low: number, high: number) =>
  typeof v === 'number' && Number.isFinite(v)
    ? Math.round(Math.min(high, Math.max(low, v)))
    : undefined;

/** Settings as kept: what reads, in range; nothing for what is the default. */
export function colorSettingsOf(kept: unknown): ColorSettings | undefined {
  if (!kept || typeof kept !== 'object') return undefined;
  const raw = kept as Record<string, unknown>;
  const out: ColorSettings = {};
  if (raw.cmyk && typeof raw.cmyk === 'object') {
    const c = raw.cmyk as Record<string, unknown>;
    const cmyk: Partial<CmykSetup> = {};
    if (PAPERS.includes(c.inks as PrintPaper)) cmyk.inks = c.inks as PrintPaper;
    const dotGain = between(c.dotGain, 0, 40);
    if (dotGain !== undefined) cmyk.dotGain = dotGain;
    if (c.separation === 'gcr' || c.separation === 'ucr')
      cmyk.separation = c.separation;
    if (BLACKS.includes(c.blackGeneration as BlackGeneration))
      cmyk.blackGeneration = c.blackGeneration as BlackGeneration;
    const blackLimit = between(c.blackLimit, 0, 100);
    if (blackLimit !== undefined) cmyk.blackLimit = blackLimit;
    const totalLimit = between(c.totalLimit, 200, 400);
    if (totalLimit !== undefined) cmyk.totalLimit = totalLimit;
    if (Object.keys(cmyk).length) out.cmyk = cmyk;
  }
  const press = raw.press as Record<string, unknown> | undefined;
  if (press && typeof press === 'object' && typeof press.name === 'string') {
    const { name, asset, model, icc } = press;
    if (
      typeof asset === 'string' &&
      isPressAsset(asset) &&
      (model === 'cmyk' || model === 'rgb')
    ) {
      out.press = { name, model, asset };
    } else if (
      typeof icc === 'string' &&
      icc.length > 0 &&
      icc.length < MAX_PRESS
    ) {
      out.press = { name, icc };
    }
  }
  if (INTENTS.includes(raw.intent as Intent)) out.intent = raw.intent as Intent;
  if (typeof raw.blackPoint === 'boolean') out.blackPoint = raw.blackPoint;
  if (raw.overprintBlack === true) out.overprintBlack = true;
  if (typeof raw.trap === 'number' && raw.trap > 0) {
    out.trap = Math.round(Math.min(MAX_TRAP, raw.trap) * 100) / 100;
  }
  if (raw.proof && typeof raw.proof === 'object') {
    const p = raw.proof as Record<string, unknown>;
    const proof: ColorSettings['proof'] = {};
    if (typeof p.paper === 'boolean') proof.paper = p.paper;
    if (typeof p.ink === 'boolean') proof.ink = p.ink;
    if (Object.keys(proof).length) out.proof = proof;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Settings with every default filled in (Photoshop's: relative colorimetric with black point compensation). */
export function resolveColor(settings: ColorSettings = {}): ResolvedColor {
  const paper = settings.proof?.paper ?? false;
  return {
    cmyk: {
      ...PAPER_SETUPS[settings.cmyk?.inks ?? CMYK_DEFAULT.inks],
      ...settings.cmyk,
    },
    press: settings.press?.name ?? null,
    intent: settings.intent ?? 'relative',
    blackPoint: settings.blackPoint ?? true,
    // Simulating the paper simulates the ink too, as Photoshop does.
    proof: { paper, ink: paper || (settings.proof?.ink ?? false) },
  };
}

/** The most ink a printer takes, % of all four together, as far as the settings say: a profile says none, and most sheets take this much. */
export const inkLimitOf = (settings?: ColorSettings): number =>
  settings?.press ? 300 : resolveColor(settings).cmyk.totalLimit;

type Made = {
  /** A color (0–1) to the press's own numbers: its inks, or its RGB. */
  toPress: (rgb: number[]) => number[];
  /** The press's numbers as the proof shows them. */
  shown: (device: number[]) => number[];
  proof: (rgb: number[]) => number[];
  distance?: BakedRgb;
};

const made = new Map<string, Made>();

/** The longest press profile kept as base64, from before they were assets. */
const MAX_PRESS = 4_000_000;

/** A number for each printer profile's bytes, to key what is made from them. */
const pressIds = new Map<string, number>();
const pressKey = (settings: ColorSettings | undefined) => {
  const press = settings?.press;
  if (!press) return 0;
  if ('asset' in press) return press.asset;
  const { icc } = press;
  let id = pressIds.get(icc);
  if (!id) {
    id = pressIds.size + 1;
    pressIds.set(icc, id);
  }
  return id;
};

/** The settings' press: the printer's profile when it reads, else the Custom CMYK one. */
function pressOf(settings: ColorSettings | undefined): ColorProfile {
  const own = settings?.press ? keptPress(settings.press) : null;
  return own ?? cmykProfile(resolveColor(settings).cmyk);
}

/** A key for what is made from the settings: the same for the same press, intent and proof. */
export const colorKey = (settings: ColorSettings | undefined) =>
  `${JSON.stringify(resolveColor(settings))}|${pressKey(settings)}`;

/** How a proof converts: to the press as the settings say, then back as the proof shows it. */
function proofWays(settings: ColorSettings | undefined) {
  const resolved = resolveColor(settings);
  const there: ConvertOptions = {
    intent: resolved.intent,
    blackPoint: resolved.blackPoint,
  };
  const back: ConvertOptions = {
    intent: resolved.proof.paper ? 'absolute' : 'relative',
    blackPoint: !resolved.proof.ink,
  };
  return { there, back };
}

/** The settings' conversions, made once. */
export function conversions(settings: ColorSettings | undefined): Made {
  const key = colorKey(settings);
  let m = made.get(key);
  if (m) return m;
  const press = pressOf(settings);
  const screen = srgbProfile();
  const ways = proofWays(settings);
  const toPress = colorTransform(screen, press, ways.there);
  const shown = colorTransform(press, screen, ways.back);
  m = { toPress, shown, proof: (rgb) => shown(toPress(rgb)) };
  made.set(key, m);
  return m;
}

/** Points along each axis of a view's table: twice as fine as a LUT's own, so it is within a level of the proof itself. */
export const VIEW_GRID = 33;

/** The ink each point of a view's table takes and what it shows as, in the order `lutFromFunction` goes. */
type Printed = { inks: number; ink: Float32Array; shown: Float32Array };
const printed = new Map<string, Printed>();

/** Every view of a press starts from the same points on it: worked out once, for the last two. */
function printedGrid(settings: ColorSettings | undefined): Printed {
  const key = colorKey(settings);
  let grid = printed.get(key);
  if (grid) return grid;
  const { toPress, shown } = conversions(settings);
  const inks = toPress([1, 1, 1]).length;
  const ink = new Float32Array(VIEW_GRID ** 3 * inks);
  let at = 0;
  const seen = lutFromFunction((r, g, b) => {
    const taken = toPress([r, g, b]);
    ink.set(taken, at);
    at += inks;
    return shown(taken);
  }, VIEW_GRID);
  grid = { inks, ink, shown: seen.data };
  if (printed.size >= 2) printed.delete(printed.keys().next().value ?? '');
  printed.set(key, grid);
  return grid;
}

/** A view's table, by each point's color, its ink and what it shows as on paper. */
export function printedLut(
  settings: ColorSettings | undefined,
  color: (rgb: number[], ink: number[], shown: number[]) => readonly number[],
): LutTable {
  const { inks, ink, shown } = printedGrid(settings);
  let i = 0;
  return lutFromFunction((r, g, b) => {
    const at = i++;
    return color(
      [r, g, b],
      Array.from({ length: inks }, (_, c) => ink[at * inks + c]),
      [shown[at * 3], shown[at * 3 + 1], shown[at * 3 + 2]],
    );
  }, VIEW_GRID);
}

/** How the picture prints, shown on screen: a table for the 8-bit LUT layer. */
export const proofLut = (settings?: ColorSettings): LutTable =>
  printedLut(settings, (_rgb, _ink, shown) => shown);

/**
 * How the picture prints, shown on screen, as the steps the GPU takes for
 * each pixel (`colorProgram`): the proof's own conversions, read from the
 * profiles' own tables, nothing worked out into a grid first.
 */
export function proofProgram(settings?: ColorSettings): Float32Array {
  const press = pressOf(settings);
  const screen = srgbProfile();
  const ways = proofWays(settings);
  return colorProgram(3, (steps) => {
    // From the pixel as it is, past sRGB too (RT-123), into the press.
    steps.fromWorkingSpace();
    steps.map(screen, press, ways.there);
    steps.fromPcs(press, ways.there.intent);
    steps.convert(press, screen, ways.back);
  });
}

/** How far (ΔE) colors this far or more are from what prints count as out of gamut, as Photoshop's warning marks them. */
export const GAMUT_LIMIT = 4;

/**
 * How far a color moves (CIELAB ΔE) on its way to the press and back,
 * colorimetrically, as the steps the GPU takes for each pixel: the warning
 * marks each pixel by its own distance, so its edge is never smeared.
 */
export function distanceProgram(settings?: ColorSettings): Float32Array {
  const press = pressOf(settings);
  return colorProgram(1, (steps) => {
    // The pixel as it is, past sRGB too (RT-123): a P3 color the press
    // can't print is marked, not judged as its sRGB edge.
    steps.fromWorkingSpace();
    steps.saveLab();
    steps.fromPcs(press, 'relative');
    steps.toPcs(press, 'relative');
    steps.distance();
  });
}

/** How far a color moves (CIELAB ΔE) on its way to the press and back, colorimetrically. */
function distanceTable(settings: ColorSettings | undefined): BakedRgb {
  const m = conversions(settings);
  if (!m.distance) {
    const press = pressOf(settings);
    const screen = srgbProfile();
    const there = colorTransform(screen, press, { intent: 'relative' });
    const toLab = (device: number[]) =>
      labOfXyz(press.toPcs('relative')(device));
    const fromLab = (rgb: number[]) => labOfXyz(screen.toPcs('relative')(rgb));
    m.distance = bakeRgb(
      (rgb) => {
        const a = fromLab(rgb);
        const b = toLab(there(rgb));
        return [Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])];
      },
      1,
      17,
    );
  }
  return m.distance;
}

/** Each color out of gamut as Photoshop's gray warning; the rest as it is. */
export function gamutLut(settings?: ColorSettings): LutTable {
  const table = distanceTable(settings);
  const out = [0];
  return lutFromFunction((r, g, b) => {
    readBaked(table, r, g, b, out);
    return out[0] >= GAMUT_LIMIT ? [0.5, 0.5, 0.5] : [r, g, b];
  });
}

/** How far a color (0–255 channels) is from what the press prints, ΔE. */
export function gamutDistance(
  settings: ColorSettings | undefined,
  r: number,
  g: number,
  b: number,
): number {
  const out = [0];
  readBaked(distanceTable(settings), r / 255, g / 255, b / 255, out);
  return out[0];
}

/** The ink for a color (0–255 channels), in % as Photoshop's Info panel says it; null when the press is an RGB printer. */
export function cmykOf(
  settings: ColorSettings | undefined,
  r: number,
  g: number,
  b: number,
): number[] | null {
  if (pressOf(settings).spec.model !== 'cmyk') return null;
  return conversions(settings)
    .toPress([r / 255, g / 255, b / 255])
    .map((v) => Math.round(v * 100));
}

/**
 * The grays (0–255) whose dots a press still holds: the lightest with a dot
 * of `light` %, the darkest with room for one of `dark` % in its blackest
 * plate. A picture kept between them loses no highlight to bare paper and
 * no shadow to ink run together. Null for a printer with no inks of its own.
 */
export function pressRange(
  settings: ColorSettings | undefined,
  { light, dark }: { light: number; dark: number },
): { black: number; white: number } | null {
  if (pressOf(settings).spec.model !== 'cmyk') return null;
  const { toPress } = conversions(settings);
  const most = (gray: number) =>
    Math.max(...toPress([gray / 255, gray / 255, gray / 255])) * 100;
  let white = 255;
  while (white > 128 && most(white) < light) white--;
  let black = 0;
  while (black < 127 && most(black) > dark) black++;
  return { black, white };
}

/** The press profile of the settings. */
export const pressProfile = (settings?: ColorSettings) => pressOf(settings);
