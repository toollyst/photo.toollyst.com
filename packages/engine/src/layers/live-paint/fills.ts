import {
  type Fill,
  type FillProps,
  fillOf,
} from '../../core/paint/paint-geometry';
import {
  patternArtId,
  patternPictureId,
} from '../../core/paint/pattern-tiling';
import type { LivePaintMark } from '../../core/path/live-paint';
import type { BrushArt, BrushArtLookup } from '../brushes';
import { brushArtOf } from '../brushes';
import { withArtwork } from '../pattern-fill';

/*
 * What a face of a Live Paint is filled with when it is more than a color:
 * a gradient or a pattern, set as a shape's fill is (`LivePaintMark.fill`)
 * and laid across the face's own box.
 */

type Values = Record<string, unknown>;

/** Every fill of a Live Paint's faces that is more than a color. */
const fillsOf = (props: Values): Values[] =>
  ((props.fills ?? []) as LivePaintMark[]).flatMap(({ fill }) =>
    fill ? [fill] : [],
  );

/** The layers its faces repeat as patterns, and the pictures, by id. */
export const faceArtIds = (props: Values): string[] =>
  fillsOf(props).flatMap((fill) => patternArtId(fill) ?? []);
export const facePictureIds = (props: Values): string[] =>
  fillsOf(props).flatMap((fill) => patternPictureId(fill) ?? []);

/** The artwork its faces repeat, found once each. */
export async function faceArtOf(
  props: Values,
  find: (id: string) => Promise<BrushArt | null>,
  picture?: (assetId: string) => Promise<ImageBitmap | null>,
): Promise<BrushArtLookup> {
  const all = await Promise.all(
    fillsOf(props).map((fill) => brushArtOf(fill, find, picture)),
  );
  return (id) => {
    for (const find of all) {
      const art = find(id);
      if (art) return art;
    }
    return null;
  };
}

/** What fills a face `width` × `height` pixels big, around its middle. */
export function faceFill(
  { color, fill }: Pick<LivePaintMark, 'color' | 'fill'>,
  width: number,
  height: number,
  short: number,
  art?: BrushArtLookup,
): Fill {
  if (!fill) return { type: 'color', color };
  const props = {
    fillStyle: 'solid',
    fillEnd: '#ffffff',
    fillAngle: 0,
    ...fill,
    fill: color,
  } as FillProps;
  return withArtwork(fillOf(props, width, height, short), art);
}
