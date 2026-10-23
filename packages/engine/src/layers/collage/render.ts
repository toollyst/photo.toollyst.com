import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { collagePlan, PLACEHOLDER_CSS } from './plan';
import type { collage } from './spec';

export const renderCollage: LayerRenderer<typeof collage.props> = (
  input,
  props,
  context,
) => {
  const images = [input, ...props.photos.map((id) => context.photo(id))];
  const plan = collagePlan(images, props, context.scale);
  const [canvas, ctx] = createCanvas(plan.width, plan.height);
  fillBackground(ctx, props.background);
  for (const { box, radius, image, drawn } of plan.cells) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, radius);
    ctx.clip();
    const picture = image === null ? null : images[image];
    if (picture && drawn) {
      ctx.drawImage(picture, drawn.x, drawn.y, drawn.w, drawn.h);
    } else {
      ctx.fillStyle = PLACEHOLDER_CSS;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    ctx.restore();
  }
  return canvas;
};
