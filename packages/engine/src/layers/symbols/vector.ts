import { hexOfRgb, rgbOfHex } from '../../core/color/color-space';
import { type SymbolInstance, stainOf } from '../../core/path/symbols';
import { placementBox } from '../../core/place/geometry';
import type { PropsOf } from '../../schema';
import {
  artMarks,
  type BrushArt,
  type BrushArtLookup,
  brushIsVector,
} from '../brushes';
import type { BrushPainting, VectorLayer, VectorMark } from '../vector';
import type { symbols } from './spec';

type Props = PropsOf<typeof symbols.props>;

/**
 * Where a copy's artwork lands: its own pixels (0–1 across, −0.5–0.5 down
 * its height) to the box's, around its middle.
 */
function copyMap(
  instance: SymbolInstance,
  art: BrushArt,
  box: { width: number; height: number },
) {
  const w = art.bounds.width || 1;
  const h = art.bounds.height || 1;
  const k = ((instance.size / 100) * Math.min(box.width, box.height)) / h;
  const angle = (instance.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = (instance.x - 0.5) * box.width;
  const cy = (instance.y - 0.5) * box.height;
  return {
    scale: k,
    map: (u: number, v: number) => {
      const x = (u - 0.5) * w * k;
      const y = v * h * k;
      return { x: cx + x * cos - y * sin, y: cy + x * sin + y * cos };
    },
  };
}

/** A copy's colors stained by its tint. */
function recolorOf(instance: SymbolInstance) {
  const stain = stainOf(instance);
  return (color: string) =>
    stain && color.startsWith('#') ? hexOfRgb(stain(rgbOfHex(color))) : color;
}

/** The copies as marks: the symbol's outlines moved to each, or its picture laid there. */
export function symbolMarks(
  props: Props,
  box: { width: number; height: number },
  art: BrushArtLookup | undefined,
): VectorMark[] {
  const symbol = art?.(props.brushArt) ?? null;
  if (!symbol) return [];
  const marks: VectorMark[] = [];
  // Pictures laid alike (tint, see-through) go as one painting.
  const pictures = new Map<
    string,
    Extract<BrushPainting, { type: 'picture' }>
  >();
  for (const instance of props.instances) {
    const { map, scale } = copyMap(instance, symbol, box);
    const opacity = instance.opacity / 100;
    if (!(opacity > 0)) continue;
    if (symbol.marks) {
      const shared = {
        opacity,
        blend: 'source-over' as const,
        dx: 0,
        dy: 0,
      };
      for (const mark of artMarks(
        symbol,
        map,
        true,
        scale,
        recolorOf(instance),
      )) {
        marks.push(
          opacity >= 1
            ? mark
            : {
                ...mark,
                mix: mark.mix
                  ? { ...mark.mix, opacity: mark.mix.opacity * opacity }
                  : shared,
              },
        );
      }
    } else if (symbol.picture) {
      const key = `${instance.tint ?? ''}:${instance.tintAmount ?? 0}:${opacity}`;
      let painting = pictures.get(key);
      if (!painting) {
        painting = {
          type: 'picture',
          picture: symbol.picture,
          places: [],
          colorize: 'none',
          stroke: '#000000',
          ...(opacity < 1 ? { opacity } : {}),
          ...(instance.tint && instance.tintAmount
            ? { stain: { color: instance.tint, amount: instance.tintAmount } }
            : {}),
        };
        pictures.set(key, painting);
      }
      painting.places.push({ map, rigid: true });
    }
  }
  for (const painted of pictures.values()) {
    marks.push({ trace: () => {}, fill: { type: 'none' }, painted });
  }
  return marks;
}

/** A symbol set as vectors: its copies in its box, turned with it. */
export const symbolsVector: VectorLayer = {
  can: (props, isVector) => brushIsVector(props, isVector ?? (() => false)),
  draw(raw, image, _loaded, art) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    return {
      place: { placement: props.placement, cx: box.cx, cy: box.cy },
      marks: symbolMarks(props, box, art),
    };
  },
};
