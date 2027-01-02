import type { Size } from '@photo/engine';

import type { PsdEffect, PsdFile, PsdLayer } from './psd';

/*
 * The patterns a Photoshop file holds (pure): which of them its layers
 * use, and how one lies: in Photoshop a pattern repeats at its own pixels
 * times its scale, from the layer's reference point when it is linked with
 * the layer and the picture's corner when not, moved by its phase. Here a
 * repeat is a share of the picture's shorter side and moved by shares of
 * itself.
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
