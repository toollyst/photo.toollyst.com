import { createCanvas } from './canvas';

/*
 * Worker only. How a layer's pixels go over what is below them.
 */

/**
 * Mixes a pixel layer's result over its input with the layer's opacity, blend
 * mode and mask (alpha: where the layer shows).
 */
export function blendOver(
  below: ImageBitmap,
  layer: ImageBitmap,
  opacity: number,
  blend: string,
  overlay = false,
  mask: OffscreenCanvas | null = null,
): ImageBitmap {
  // A full-strength normal layer replaces what's below, unless it only holds
  // an overlay, which always goes over its input.
  if (!overlay && !mask && opacity >= 100 && blend === 'source-over') {
    return layer;
  }
  const { width, height } = below;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(below, 0, 0);
  if (!mask) {
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = blend as GlobalCompositeOperation;
    context.drawImage(layer, 0, 0, width, height);
    layer.close();
    return canvas.transferToImageBitmap();
  }
  // The layer blended in full, then mixed with what's below by mask × opacity:
  // below × (1 − m) + blended × m, added up in premultiplied color.
  let blended: ImageBitmap | OffscreenCanvas = layer;
  if (overlay || blend !== 'source-over') {
    const [full, fullContext] = createCanvas(width, height);
    fullContext.drawImage(below, 0, 0);
    fullContext.globalCompositeOperation = blend as GlobalCompositeOperation;
    fullContext.drawImage(layer, 0, 0, width, height);
    blended = full;
  }
  const [shown, shownContext] = createCanvas(width, height);
  shownContext.drawImage(blended, 0, 0, width, height);
  shownContext.globalAlpha = opacity / 100;
  shownContext.globalCompositeOperation = 'destination-in';
  shownContext.drawImage(mask, 0, 0);
  context.globalAlpha = opacity / 100;
  context.globalCompositeOperation = 'destination-out';
  context.drawImage(mask, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'lighter';
  context.drawImage(shown, 0, 0);
  layer.close();
  return canvas.transferToImageBitmap();
}
