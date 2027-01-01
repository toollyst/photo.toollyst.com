import { fromPixels, type Placement, type Size } from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { addBoard } from '../edits';

/*
 * A bar that says how long something in the picture is for real
 * (Photoshop's Place Scale Marker): a layer of a bar and its length, in the
 * photo's measurement scale, or the document's own unit. Pure.
 */

/** How much of the picture's width it takes, about. */
const SHARE = 0.2;

/** The largest of 1, 2 and 5 times a power of ten that is no more than this. */
export function roundLength(most: number): number {
  const ten = 10 ** Math.floor(Math.log10(most) + 1e-9);
  const times = [5, 2, 1].find((each) => each * ten <= most * (1 + 1e-9)) ?? 1;
  return Number((times * ten).toPrecision(6));
}

/** So many pixels of the picture are so long, and in what. */
function scaleOf({ layout }: PhotoDocument): {
  pixels: number;
  length: number;
  unit: string;
} {
  if (layout?.scale) return layout.scale;
  const unit = layout?.units;
  const ppi = layout?.ppi;
  const length =
    unit && unit !== '%' && ppi ? fromPixels(1000, unit, ppi) : null;
  return length && unit
    ? { pixels: 1000, length, unit }
    : { pixels: 1, length: 1, unit: 'px' };
}

/**
 * Puts the bar in the picture's bottom left, on a layer of its own: a round
 * length when none is given. Its result is that layer's selected step.
 */
export function addScaleBar(
  photo: PhotoDocument,
  frame: Size,
  {
    length: asked,
    ink = '#ffffff',
    halo = '#000000',
    others = [],
  }: {
    /** In the scale's unit. */
    length?: number;
    ink?: string;
    halo?: string;
    others?: string[];
  } = {},
): Edit<string> | null {
  const { pixels, length: real, unit } = scaleOf(photo);
  const each = pixels / real;
  const length = asked ?? roundLength((SHARE * frame.width) / each);
  const width = length * each;
  if (!(width > 0) || width > frame.width) return null;
  const short = Math.min(frame.width, frame.height);
  const [edge, thick, letters] = [0.04, 0.008, 0.035].map((n) => n * short);
  const place = (
    x: number,
    y: number,
    w: number,
    h: number,
  ): { placement: Placement } => ({
    placement: {
      x: x / frame.width,
      y: y / frame.height,
      width: w / frame.width,
      height: h / frame.height,
      rotation: 0,
    },
  });
  const top = frame.height - edge - thick;
  // Room for its words however short the bar is.
  const wide = Math.max(width, letters * 6);
  const x = Math.min(edge, Math.max(0, frame.width - width - edge));
  return addBoard(photo, {
    name: 'Scale bar',
    others,
    contents: [
      {
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill: ink,
          stroke: halo,
          strokeWidth: 12,
          strokeAlign: 'outside',
          ...place(x, top, width, thick),
        },
      },
      {
        toolId: 'layer:text',
        values: {
          text: `${length} ${unit}`,
          position: 'free',
          fit: 'fill',
          align: 'center',
          color: ink,
          outline: halo,
          outlineWidth: 6,
          ...place(
            Math.max(0, x + width / 2 - wide / 2),
            top - letters * 1.4,
            wide,
            letters,
          ),
        },
      },
    ],
  });
}
