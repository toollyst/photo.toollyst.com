import { type RepeatSettings, repeatMaps } from '../../core/path/repeat';
import { createCanvas } from '../../render/canvas';
import { drawnBox } from '../../render/screen/drawn';
import type { LayerRenderer } from '../define';
import type { repeat } from './spec';

/** What is drawn below it on its layer, again through each copy's map. */
export const renderRepeat: LayerRenderer<typeof repeat.props> = (
  input,
  props,
) => {
  const { width, height } = input;
  const [source, sourceContext] = createCanvas(width, height);
  sourceContext.drawImage(input, 0, 0);
  const box = drawnBox(
    sourceContext.getImageData(0, 0, width, height).data,
    width,
    height,
  );
  if (!box) return source;
  const [canvas, context] = createCanvas(width, height);
  context.imageSmoothingQuality = 'high';
  for (const map of repeatMaps(props as RepeatSettings, input, box)) {
    context.setTransform(...map);
    // Only the artwork's box, so many copies stay quick.
    context.drawImage(
      source,
      box.x,
      box.y,
      box.width,
      box.height,
      box.x,
      box.y,
      box.width,
      box.height,
    );
  }
  return canvas;
};
