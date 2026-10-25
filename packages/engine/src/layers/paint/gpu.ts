import { strokeDabs } from '../../brush/dabs';
import { mixDabs, type Pickup } from '../../brush/mixer';
import { brushTip, dabsAlone, dabsBox, paintedStroke } from '../../brush/paint';
import { IDENTITY_AFFINE } from '../../core/affine';
import type { Pixels } from '../../core/palette';
import { type SymmetryKind, symmetricStrokes } from '../../core/symmetry';
import type { Size, Stroke } from '../../core/types';
import {
  autoStrokeBox,
  drawAutoStroke,
  weighPainted,
} from '../../render/auto-mask';
import {
  type Box,
  CoverCanvas,
  type DrawSink,
  opaqueStyle,
  rgbaOfColor,
} from '../../render/drawing';
import { blendPictures } from '../../render/gpu/blend';
import { GpuDrawing } from '../../render/gpu/drawing';
import { closePicture, floatsOf } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { paintStrokes } from '../../render/mask-shapes';
import type { PropsOf } from '../../schema';
import type { paint } from './spec';

/*
 * Worker only. Brush strokes on the GPU (`render.ts`), stroke by stroke
 * as the 8-bit engine lays them: a plain stroke's coverage drawn by the
 * same canvas calls (`paintStrokes`, its soft edge the canvas's own blur)
 * and its color laid on in floats; a brush stroke's dabs stamped on the
 * GPU (`gpu/dabs.ts`, the same dabs and seeds) when its paint is its dabs
 * alone, else stamped on the CPU in floats (`paintedStroke`: noise, dual
 * tips, textures, patterns, wet edges, auto masks), and put on by its
 * blend; a mixer brush reads the wet paint back and mixes it in floats
 * (`mixDabs`). Nothing is rounded to 8 bits but a stroke's coverage. An
 * overlay: the engine lays it over the picture.
 */

type Props = PropsOf<typeof paint.props>;

/** What a paint layer lays, stroke by stroke; it may read back what it has laid. */
export type Painting = (sink: DrawSink, cover: CoverCanvas) => Promise<void>;

/** Straight floats as bytes, as a canvas would hold them: what an auto mask compares. */
function bytesOf(floats: Float32Array): Uint8ClampedArray {
  const bytes = new Uint8ClampedArray(floats.length);
  for (let i = 0; i < floats.length; i++)
    bytes[i] = Math.round(floats[i] * 255);
  return bytes;
}

/** The part `box` of a `width`-wide picture's floats. */
function partOf(floats: Float32Array, width: number, box: Box): Float32Array {
  const out = new Float32Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const at = ((box.y + y) * width + box.x) * 4;
    out.set(floats.subarray(at, at + box.width * 4), y * box.width * 4);
  }
  return out;
}

/** How far past its points a plain stroke's paint reaches: half its width, and its soft edge's blur. */
function plainReach(stroke: Stroke, side: number) {
  const size = (stroke.size / 100) * side;
  const sigma = stroke.soft ? ((size / 2) * stroke.soft) / 100 / 2 : 0;
  return size / 2 + sigma * 4 + 2;
}

/** A plain stroke (`paintStrokes`): its line's coverage, painted in its color or taken away. */
function plainStroke(
  sink: DrawSink,
  cover: CoverCanvas,
  stroke: Stroke,
  { width, height }: Size,
) {
  const reach = plainReach(stroke, Math.min(width, height));
  const xs = stroke.points.filter((_, i) => i % 2 === 0).map((n) => n * width);
  const ys = stroke.points.filter((_, i) => i % 2 === 1).map((n) => n * height);
  const box = {
    x: Math.min(...xs) - reach,
    y: Math.min(...ys) - reach,
    width: Math.max(...xs) - Math.min(...xs) + reach * 2,
    height: Math.max(...ys) - Math.min(...ys) + reach * 2,
  };
  const color = stroke.color ?? '#000';
  // Taking away goes as far as the color's alpha; painting lays the color on.
  const drawn = cover.draw(box, IDENTITY_AFFINE, (ctx) =>
    paintStrokes(
      ctx,
      [
        {
          ...stroke,
          erase: false,
          color: stroke.erase ? color : opaqueStyle(color),
        },
      ],
      width,
      height,
    ),
  );
  if (!drawn) return;
  if (stroke.erase) sink.erase(drawn);
  else sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(color) });
}

/** A plain stroke with an auto mask (`paintAutoStroke`): its coverage weighed by the mask. */
function autoStroke(
  sink: DrawSink,
  cover: CoverCanvas,
  stroke: Stroke,
  { width, height }: Size,
  seen: Pixels,
) {
  const part = autoStrokeBox(stroke, width, height);
  if (!part) return;
  const color = stroke.color ?? '#000';
  const drawn = cover.draw(part.box, IDENTITY_AFFINE, (ctx) =>
    drawAutoStroke(
      ctx,
      part,
      stroke,
      width,
      height,
      seen,
      stroke.erase ? color : opaqueStyle(color),
    ),
  );
  if (!drawn) return;
  if (stroke.erase) sink.erase(drawn);
  else sink.paint(drawn, { type: 'color', rgba: rgbaOfColor(color) });
}

/**
 * What a paint layer lays on a `image`-sized picture, as `renderPaint`
 * lays it; `under` gives what is under the layer (straight floats, the
 * whole picture), read only when a mixer brush or an auto mask asks.
 */
export function painting(
  image: Size,
  props: Props,
  under: () => Promise<Float32Array>,
): Painting {
  const { width, height } = image;
  // Each stroke with its copies, which take its dabs' chances too.
  const copies = symmetricStrokes(
    props.strokes,
    {
      kind: props.symmetry as SymmetryKind,
      x: props.symmetryX / 100,
      y: props.symmetryY / 100,
      angle: props.symmetryAngle,
      segments: props.segments,
      size: props.symmetrySize / 100,
    },
    width,
    height,
  );
  return async (sink, cover) => {
    let below: Float32Array | null = null;
    const read = async () => {
      below ??= await under();
      return below;
    };
    let seenPixels: Pixels | null = null;
    const seen = async (): Promise<Pixels> => {
      seenPixels ??= { width, height, data: bytesOf(await read()) };
      return seenPixels;
    };
    // A dirty mixer brush carries its paint from stroke to stroke.
    let carried: Pickup | null = null;
    for (const [index, each] of copies.entries()) {
      for (const stroke of each) {
        const seed = index + 1;
        if (!stroke.brush) {
          if (stroke.autoMask === undefined) {
            plainStroke(sink, cover, stroke, image);
          } else autoStroke(sink, cover, stroke, image, await seen());
          continue;
        }
        const { brush } = stroke;
        if (brush.mixer && !stroke.erase) {
          const dabs = strokeDabs(stroke, width, height, seed);
          const sampled = brushTip(brush, stroke).tip !== null;
          const box = dabsBox(dabs, width, height, sampled);
          if (!box) continue;
          const layer = await sink.read(box);
          const picked = mixDabs(
            {
              ...box,
              layer,
              under: brush.sampleAll ? partOf(await read(), width, box) : null,
            },
            dabs,
            stroke,
            brush.dirty ? carried : null,
          );
          carried = picked ?? carried;
          sink.write(box, layer);
          continue;
        }
        if (stroke.autoMask === undefined && dabsAlone(brush)) {
          sink.stroke(stroke, seed);
          continue;
        }
        const painted = paintedStroke(stroke, width, height, seed);
        if (!painted) continue;
        if (stroke.autoMask !== undefined) {
          weighPainted(painted, stroke, width, height, await seen());
        }
        sink.painted(painted, brush.blend ?? 'normal', stroke.erase);
      }
    }
  };
}

export const gpuPaint: GpuRenderer<typeof paint.props> = async (
  input,
  props,
  context,
) => {
  const { device } = context;
  const { width, height } = input;
  // What the strokes read under the layer: the input, with what is under
  // a layer (board) when there is one.
  const under = async () => {
    const shown = context.under
      ? blendPictures(device, context.under, input, 100, 'source-over', true)
      : input;
    const floats = await floatsOf(device, shown);
    if (shown !== input && shown !== context.under) closePicture(device, shown);
    return floats;
  };
  const sink = new GpuDrawing(device, width, height);
  try {
    await painting(input, props, under)(sink, new CoverCanvas(width, height));
  } catch (error) {
    sink.discard();
    throw error;
  }
  return sink.finish();
};
