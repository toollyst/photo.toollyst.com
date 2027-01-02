import {
  PATTERNS,
  type PatternLook,
  type PatternName,
  type Pixels,
  patternTile,
  type Size,
} from '@photo/engine';

import type { PsdEffect, PsdFile, PsdLayer, PsdPattern } from './psd';

/*
 * The patterns a Photoshop file holds (pure): which of them its layers
 * use, and how one lies: in Photoshop a pattern repeats at its own pixels
 * times its scale, from the layer's reference point when it is linked with
 * the layer and the picture's corner when not, moved by its phase. Here a
 * repeat is a share of the picture's shorter side and moved by shares of
 * itself. Written, each is the picture repeated, or the built-in pattern
 * drawn as large as it shows, its colors in it (a file's are pictures).
 */

/** What fills, strokes or overlays with a pattern of the file, by its id. */
export type PsdPatternUse = {
  id?: string;
  name?: string;
  /** Moves with the layer: `linked` in fills and strokes, `align` in overlays. */
  linked?: boolean;
  align?: boolean;
  phase?: { x: number; y: number };
  /** 1 being the pattern's own size. */
  scale?: number;
  angle?: number;
};

export type PsdPatternOverlay = PsdEffect &
  Omit<PsdPatternUse, 'id' | 'name'> & { pattern?: PsdPatternUse };

/** The patterns of a file that a layer can name: how large each is, by id. */
export type PsdPatternsHeld = ReadonlyMap<string, Size>;

export const patternsHeld = ({ patterns }: PsdFile): PsdPatternsHeld =>
  new Map(
    (patterns ?? []).flatMap(({ id, bounds }) =>
      bounds.w > 0 && bounds.h > 0
        ? [[id, { width: bounds.w, height: bounds.h }]]
        : [],
    ),
  );

/** A pattern's key among what the file's layers draw (`psdPixels`). */
export const patternKey = (id: string) => `pattern:${id}`;

/** An overlay's pattern with how it lies. */
export const overlaidPattern = ({
  pattern,
  ...lies
}: PsdPatternOverlay): PsdPatternUse => ({ ...lies, ...pattern });

/** The ids of the patterns a layer repeats, whether the file holds them or not. */
export function patternsOf({ vectorFill, effects }: PsdLayer): string[] {
  const strokes = (effects?.stroke ?? []).filter(
    ({ fillType }) => fillType === 'pattern',
  );
  return [
    vectorFill?.type === 'pattern' ? vectorFill : undefined,
    ...strokes.map(({ pattern }) => pattern),
    effects?.patternOverlay?.pattern,
  ].flatMap((use) => use?.id ?? []);
}

/** How a pattern lies here (`layOfPattern`), and its picture (an asset). */
export type PatternLies = { image: string } & ReturnType<typeof layOfPattern>;

/** A share of one repeat, the nearest to none. */
const share = (of: number) => of - Math.round(of);

/** In two thousandths of a percent: what is left is no pixel in the largest picture. */
const fine = (n: number) => Math.round(n * 1e4) / 1e4;

/**
 * How a pattern of the size `tile` lies, from `corner` (where ours starts,
 * in pixels of the file): one repeat's width as % of the file's shorter
 * side, its angle clockwise, and how far it is moved, % of a repeat.
 */
export function layOfPattern(
  use: PsdPatternUse,
  tile: Size,
  { referencePoint }: PsdLayer,
  file: Size,
  corner = { x: 0, y: 0 },
) {
  const scale = use.scale || 1;
  const width = tile.width * scale;
  const height = tile.height * scale;
  const from =
    (use.linked ?? use.align ?? true) && referencePoint
      ? referencePoint
      : { x: 0, y: 0 };
  const dx = from.x + (use.phase?.x ?? 0) - corner.x;
  const dy = from.y + (use.phase?.y ?? 0) - corner.y;
  // Whole repeats aside, along the pattern's own sides.
  const turn = (-(use.angle ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const along = share((dx * cos + dy * sin) / width) * width;
  const down = share((dy * cos - dx * sin) / height) * height;
  return {
    size: fine((100 * width) / Math.min(file.width, file.height)),
    angle: -(use.angle ?? 0) || 0,
    x: fine((100 * (along * cos - down * sin)) / width),
    y: fine((100 * (along * sin + down * cos)) / height),
  };
}

/** How a pattern is laid on a picture of the size `file`, as the file says it, its repeat among the file's patterns; null where there is nothing to repeat. */
export type PatternToPsd = (
  look: PatternLook,
  color: string,
  file: Size,
) => Required<Omit<PsdPatternUse, 'linked' | 'align'>> | null;

/**
 * The patterns of a file being written: `pictures` by the asset each is,
 * and the built-in ones drawn as they are asked for (`use`), each once.
 */
export function patternsToWrite(pictures: ReadonlyMap<string, Pixels>): {
  patterns: PsdPattern[];
  use: PatternToPsd;
} {
  const patterns: PsdPattern[] = [];
  const held = (id: string, name: string, made: () => Pixels): PsdPattern => {
    const there = patterns.find((each) => each.id === id);
    if (there) return there;
    const { width, height, data } = made();
    const bounds = { x: 0, y: 0, w: width, h: height };
    const pattern = {
      ...{ id, name, x: 0, y: 0, bounds },
      data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    };
    patterns.push(pattern);
    return pattern;
  };
  const repeat = (look: PatternLook, color: string, width: number) => {
    const { pattern, image = '', background } = look;
    if (pattern === 'image') {
      const picture = pictures.get(image);
      return picture ? held(image, 'Picture', () => picture) : null;
    }
    if (!(PATTERNS as readonly string[]).includes(pattern)) return null;
    const name = pattern as PatternName;
    const side = Math.max(2, Math.round(width));
    const id = `${name}-${side}-${color}-${background}`.replaceAll('#', '');
    return held(id, name, () => patternTile(name, side, color, background));
  };
  return {
    patterns,
    use: (look, color, file) => {
      const width = (look.size * Math.min(file.width, file.height)) / 100;
      const tile = repeat(look, color, width);
      if (!tile) return null;
      const scale = width / tile.bounds.w;
      return {
        id: tile.id,
        name: tile.name,
        scale,
        angle: -(look.angle ?? 0) || 0,
        phase: {
          x: ((look.x ?? 0) / 100) * width,
          y: ((look.y ?? 0) / 100) * tile.bounds.h * scale,
        },
      };
    },
  };
}
