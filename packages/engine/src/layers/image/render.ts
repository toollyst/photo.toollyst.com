import { placementBox } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { image } from './spec';

export const renderImage: LayerRenderer<typeof image.props> = (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  const picture = props.photos[0] ? context.photo(props.photos[0]) : null;
  if (!picture) return canvas;

  const box = placementBox(props.placement, input);
  let width = box.width;
  let height = box.height;
  if (props.fit !== 'stretch') {
    const scale = (props.fit === 'cover' ? Math.max : Math.min)(
      box.width / picture.width,
      box.height / picture.height,
    );
    width = picture.width * scale;
    height = picture.height * scale;
  }
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.angle);
  if (props.fit === 'cover') {
    ctx.beginPath();
    ctx.rect(-box.width / 2, -box.height / 2, box.width, box.height);
    ctx.clip();
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, -width / 2, -height / 2, width, height);
  return canvas;
};
