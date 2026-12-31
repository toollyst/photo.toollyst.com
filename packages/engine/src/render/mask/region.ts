import type { RegionValues } from '../../layers/region';
import { createCanvas } from '../canvas';

type Source = ImageBitmap | OffscreenCanvas;

/**
 * Keeps `effected` only where the region says, over the untouched `input`.
 * The soft edge is drawn as a blurred shadow, which every canvas supports.
 */
export function withinRegion(
  input: Source,
  effected: Source,
  region: RegionValues,
): Source {
  if (region.scope === 'all') return effected;
  const { width, height } = input;
  const [mask, maskContext] = createCanvas(width, height);
  const x = region.area.x * width;
  const y = region.area.y * height;
  const w = region.area.width * width;
  const h = region.area.height * height;
  const blur = (Math.min(width, height) * region.feather) / 100;
  // Draw the shape off-canvas and let only its (blurred) shadow land on it.
  const shift = width + blur * 4;
  maskContext.shadowColor = '#000';
  maskContext.shadowBlur = blur;
  maskContext.shadowOffsetX = shift;
  maskContext.beginPath();
  if (region.shape === 'ellipse') {
    maskContext.ellipse(
      x + w / 2 - shift,
      y + h / 2,
      w / 2,
      h / 2,
      0,
      0,
      Math.PI * 2,
    );
  } else {
    maskContext.rect(x - shift, y, w, h);
  }
  maskContext.fill();

  const [layer, layerContext] = createCanvas(width, height);
  layerContext.drawImage(effected, 0, 0, width, height);
  layerContext.globalCompositeOperation =
    region.scope === 'inside' ? 'destination-in' : 'destination-out';
  layerContext.drawImage(mask, 0, 0);

  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  context.drawImage(layer, 0, 0);
  return canvas;
}
