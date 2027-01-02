import type { ExportStep } from '../files/export-settings';
import type { FileMetadata } from '../library/library';

/*
 * Several shots made into one new photo: a bracket of exposures (HDR), a
 * sweep (a panorama), a sweep of brackets (an HDR panorama), a focus stack, or shots of one place laid together.
 * Settings and what they are as the engine's layer on the reference shot.
 * Pure; the editor draws it and keeps what it was made of (`Merged`).
 */

export const MERGE_KINDS = [
  'hdr',
  'panorama',
  'hdr-panorama',
  'focus',
  'stack',
] as const;
export type MergeKind = (typeof MERGE_KINDS)[number];

export type MergeSettings = {
  /** Lined up first, for shots taken by hand (a panorama always is). */
  align: boolean;
  /** HDR: how much of what moved between the shots shows once, as it is in the reference. */
  ghosts: 'off' | 'low' | 'medium' | 'high';
  /** A stack: what of all the shots each place shows. */
  way: 'median' | 'mean' | 'lighten' | 'darken';
  /** A panorama: how it is laid flat. */
  layout: 'auto' | 'perspective' | 'cylindrical' | 'spherical';
  /** A panorama's ragged edges: cut off, stretched to the frame (`stretch`, the rest cut off), filled from the picture, or left clear. */
  edges: 'crop' | 'stretch' | 'fill' | 'clear';
  /** 1–100 %. */
  stretch: number;
  /** A panorama's horizon turned, in degrees, from the level it is given. */
  turn: number;
};

export const DEFAULT_MERGE: MergeSettings = {
  align: true,
  ghosts: 'medium',
  way: 'median',
  layout: 'auto',
  edges: 'crop',
  stretch: 100,
  turn: 0,
};

/** What a photo was merged of: kept with it, to be merged again. */
export type Merged = {
  kind: MergeKind;
  settings: MergeSettings;
  /** The photos (work ids), in the order they were taken. */
  of: string[];
  /** The one the others were lined up on. */
  reference: string;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const oneOf = <T>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

/** Settings as given made whole on top of `base`. */
export function normalizeMerge(
  value: unknown,
  base: MergeSettings = DEFAULT_MERGE,
): MergeSettings {
  const given = isObject(value) ? value : {};
  return {
    align: typeof given.align === 'boolean' ? given.align : base.align,
    ghosts: oneOf(
      ['off', 'low', 'medium', 'high'] as const,
      given.ghosts,
      base.ghosts,
    ),
    way: oneOf(
      ['median', 'mean', 'lighten', 'darken'] as const,
      given.way,
      base.way,
    ),
    layout: oneOf(
      ['auto', 'perspective', 'cylindrical', 'spherical'] as const,
      given.layout,
      base.layout,
    ),
    edges: oneOf(
      ['crop', 'stretch', 'fill', 'clear'] as const,
      given.edges,
      base.edges,
    ),
    stretch: Math.round(num(given.stretch, base.stretch, 1, 100)),
    turn: num(given.turn, base.turn, -45, 45),
  };
}

/** What a merged photo keeps, read back; null when it isn't that. */
export function readMerged(value: unknown): Merged | null {
  if (!isObject(value)) return null;
  const { kind, of, reference } = value;
  if (!MERGE_KINDS.includes(kind as MergeKind) || !Array.isArray(of)) {
    return null;
  }
  const ids = of.filter((id): id is string => typeof id === 'string');
  if (typeof reference !== 'string' || !ids.includes(reference)) return null;
  return {
    kind: kind as MergeKind,
    settings: normalizeMerge(value.settings),
    of: ids,
    reference,
  };
}

/** The merge as a layer on the reference shot (an HDR panorama's last: its brackets are merged first, each on its own); `others`: the names the rest go by. `showGhosts`: red where only the reference shows. */
export function mergeStep(
  kind: MergeKind,
  settings: MergeSettings,
  others: readonly string[],
  showGhosts = false,
): ExportStep {
  if (kind === 'panorama' || kind === 'hdr-panorama') {
    const { layout, edges, stretch, turn } = settings;
    return {
      toolId: 'layer:panorama',
      values: {
        photos: [...others],
        layout,
        turn,
        blend: true,
        boundaryWarp: edges === 'stretch' ? stretch : 0,
        fillEdges: edges === 'fill',
        crop: edges === 'crop' || edges === 'stretch',
      },
    };
  }
  const isHdr = kind === 'hdr';
  return {
    toolId: 'layer:stack',
    values: {
      photos: [...others],
      mode: kind === 'stack' ? settings.way : kind,
      align: settings.align,
      ghosts: isHdr ? settings.ghosts : 'off',
      showGhosts: isHdr && showGhosts,
    },
  };
}

/** How much light a shot was given, in stops, from what its file says; null when it doesn't. */
export function stopsOf(file: FileMetadata | null | undefined): number | null {
  if (!file?.shutter) return null;
  // A lens that tells no f-number told none in the others either.
  const aperture = file.aperture || 1;
  return (
    Math.log2(file.shutter / aperture ** 2) + Math.log2((file.iso || 100) / 100)
  );
}

/**
 * Which shot the others are lined up on: of a bracket the one whose light
 * is in the middle, of a sweep or a focus stack the middle one, of a stack
 * the first.
 */
export function referenceOf(kind: MergeKind, light: readonly number[]): number {
  if (kind === 'stack') return 0;
  const middle = (light.length - 1) >> 1;
  if (kind !== 'hdr') return middle;
  const order = light.map((_, k) => k).sort((a, b) => light[a] - light[b]);
  return order[middle] ?? 0;
}

const MADE_AS: Record<MergeKind, string> = {
  hdr: 'HDR',
  panorama: 'Pano',
  'hdr-panorama': 'HDR-Pano',
  focus: 'Focus',
  stack: 'Stack',
};

/** What a merged photo is called: after its reference, "IMG_2041-HDR.png". */
export const mergedName = (reference: string, kind: MergeKind) =>
  `${reference.replace(/\.[^.]{1,8}$/, '') || 'Photo'}-${MADE_AS[kind]}.png`;
