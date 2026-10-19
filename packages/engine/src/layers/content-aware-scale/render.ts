import { contentAwareScale } from '../../filters/seam-carve';
import { createCanvas } from '../../render/canvas';
import { colorRange } from '../../selection/range';
import type { Pixels } from '../../stack/panorama';
import type { LayerRenderer } from '../define';
import type { contentAwareScale as spec } from './spec';

/** Doubled seams carry the picture this much wider at most; plain scaling the rest. */
const MOST = 1.5;

const skinOf = ({ data, width, height }: Pixels) =>
  Float32Array.from(
    colorRange(data, width, height, {
      select: 'skin',
      colors: [],
      fuzziness: 40,
      low: 0,
      high: 100,
    }),
    (v) => v / 255,
  );

export const renderContentAwareScale: LayerRenderer<typeof spec.props> = (
  input,
  props,
  { status },
) => {
  const { width, height } = input;
  const to = {
    width: Math.max(1, Math.round((width * props.width) / 100)),
    height: Math.max(1, Math.round((height * props.height) / 100)),
  };
  if (to.width === width && to.height === height) return input;
  const share = props.amount / 100;
  const aware = (from: number, target: number) =>
    Math.max(
      1,
      Math.round(Math.min(from * MOST, from + (target - from) * share)),
    );
  status('Finding what can give…');
  const [, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const pixels = context.getImageData(0, 0, width, height);
  const carved = contentAwareScale(
    { data: pixels.data, width, height },
    aware(width, to.width),
    aware(height, to.height),
    props.protectSkin ? skinOf : undefined,
  );
  const [middle, middleContext] = createCanvas(carved.width, carved.height);
  const image = middleContext.createImageData(carved.width, carved.height);
  image.data.set(carved.data);
  middleContext.putImageData(image, 0, 0);
  if (carved.width === to.width && carved.height === to.height) return middle;
  const [canvas, out] = createCanvas(to.width, to.height);
  out.imageSmoothingQuality = 'high';
  out.drawImage(middle, 0, 0, to.width, to.height);
  return canvas;
};
