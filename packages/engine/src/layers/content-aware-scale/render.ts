import { contentAwareScale } from '../../filters/seam-carve';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { seamPlan, skinOf } from './plan';
import type { contentAwareScale as spec } from './spec';

export const renderContentAwareScale: LayerRenderer<typeof spec.props> = (
  input,
  props,
  { status },
) => {
  const { width, height } = input;
  const plan = seamPlan(input, props);
  if (!plan) return input;
  const { to } = plan;
  status('Finding what can give…');
  const [, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const pixels = context.getImageData(0, 0, width, height);
  const carved = contentAwareScale(
    { data: pixels.data, width, height },
    plan.carved.width,
    plan.carved.height,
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
