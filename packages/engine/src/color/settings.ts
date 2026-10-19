import { labOfXyz } from '../core/color-space';
import { lutFromFunction } from '../core/lut';
import { INTENTS, type Intent } from './icc';
import {
  type BlackGeneration,
  CMYK_DEFAULT,
  type CmykSetup,
  cmykProfile,
} from './ink';
import { srgbProfile } from './profiles';
import { type BakedRgb, bakeRgb, colorTransform, readBaked } from './transform';

/*
 * A document's color management: the press it is separated for (a Custom
 * CMYK setup), how colors go there (rendering intent, black point
 * compensation) and how a proof shows it on screen (Photoshop's Proof
 * Colors: simulate the paper's white, the ink's black). From these: the
 * proof as a color table the LUT layer runs, the gamut warning, how far
 * each color is from what prints, and a color's ink. Pure.
 */

export type ColorSettings = {
  cmyk?: Partial<CmykSetup>;
  intent?: Intent;
  blackPoint?: boolean;
  proof?: { paper?: boolean; ink?: boolean };
};

export type ResolvedColor = {
  cmyk: CmykSetup;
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
  if (INTENTS.includes(raw.intent as Intent)) out.intent = raw.intent as Intent;
  if (typeof raw.blackPoint === 'boolean') out.blackPoint = raw.blackPoint;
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
    cmyk: { ...CMYK_DEFAULT, ...settings.cmyk },
    intent: settings.intent ?? 'relative',
    blackPoint: settings.blackPoint ?? true,
    // Simulating the paper simulates the ink too, as Photoshop does.
    proof: { paper, ink: paper || (settings.proof?.ink ?? false) },
  };
}

type Made = {
  toPress: (rgb: number[]) => number[];
  proof: (rgb: number[]) => number[];
  distance?: BakedRgb;
};

const made = new Map<string, Made>();

function conversions(settings: ColorSettings | undefined): Made {
  const resolved = resolveColor(settings);
  const key = JSON.stringify(resolved);
  let m = made.get(key);
  if (m) return m;
  const press = cmykProfile(resolved.cmyk);
  const screen = srgbProfile();
  const toPress = colorTransform(screen, press, {
    intent: resolved.intent,
    blackPoint: resolved.blackPoint,
  });
  const back = colorTransform(press, screen, {
    intent: resolved.proof.paper ? 'absolute' : 'relative',
    blackPoint: !resolved.proof.ink,
  });
  m = { toPress, proof: (rgb) => back(toPress(rgb)) };
  made.set(key, m);
  return m;
}

/** How the picture prints, shown on screen: a table for the LUT layer. */
export function proofLut(settings?: ColorSettings): Uint8Array {
  const { proof } = conversions(settings);
  return lutFromFunction((r, g, b) => proof([r, g, b]));
}

/** How far (ΔE) colors this far or more are from what prints count as out of gamut, as Photoshop's warning marks them. */
export const GAMUT_LIMIT = 4;

/** How far a color moves (CIELAB ΔE) on its way to the press and back, colorimetrically. */
function distanceTable(settings: ColorSettings | undefined): BakedRgb {
  const m = conversions(settings);
  if (!m.distance) {
    const resolved = resolveColor(settings);
    const press = cmykProfile(resolved.cmyk);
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
export function gamutLut(settings?: ColorSettings): Uint8Array {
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

/** The ink for a color (0–255 channels), in % as Photoshop's Info panel says it. */
export function cmykOf(
  settings: ColorSettings | undefined,
  r: number,
  g: number,
  b: number,
): number[] {
  return conversions(settings)
    .toPress([r / 255, g / 255, b / 255])
    .map((v) => Math.round(v * 100));
}

/** The press profile of the settings. */
export const pressProfile = (settings?: ColorSettings) =>
  cmykProfile(resolveColor(settings).cmyk);
