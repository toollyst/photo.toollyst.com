import type { PatternName } from '../../core/paint/pattern';
import { createCanvas } from '../../render/canvas';
import { builtInTile, patternPaint } from '../../render/pattern';
import type { LayerRenderer } from '../define';
import type { pattern } from './spec';

export const renderPattern: LayerRenderer<typeof pattern.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  let tile: OffscreenCanvas | ImageBitmap;
  let side: number;
  if (props.pattern === 'image') {
    if (!props.image) throw new Error('This pattern has no picture.');
    const pixels = await context.asset(props.image);
    if (!pixels) throw new Error('This pattern’s picture is missing.');
    tile = pixels;
    // The picture's own pixels, as small as the preview is.
    side = (pixels.width * props.scale * context.scale) / 100;
  } else {
    side = (Math.min(input.width, input.height) * props.size) / 100;
    tile = builtInTile(
      props.pattern as PatternName,
      side,
      props.color,
      props.background,
    );
  }
  const paint = patternPaint(ctx, tile, {
    side,
    angle: props.angle,
    origin: {
      x: (props.offsetX / 100) * side,
      y: ((props.offsetY / 100) * side * tile.height) / tile.width,
    },
  });
  if (!paint) return canvas;
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, input.width, input.height);
  return canvas;
};
