import { createCanvas } from '../../render/canvas';
import { displacePixels } from '../../render/strokes/liquify';
import { smoothSkin } from '../../retouch/skin';
import type { LayerRenderer } from '../define';
import { faceField } from './field';
import { faceParts } from './points';
import { skinArea } from './skin-mask';
import type { face } from './spec';

/**
 * The picture under the layer, its skin smoothed where the face's points
 * say it is skin, then the face moved by its shape settings (so the skin is
 * smoothed where the points were found, before anything moves).
 */
export const renderFace: LayerRenderer<typeof face.props> = (input, props) => {
  const { points, skin, texture, ...shape } = props;
  const { width, height } = input;
  const field = faceField(points, shape, width, height);
  const parts = skin > 0 ? faceParts(points, width, height) : null;
  const area = parts && skinArea(parts, width, height);
  if (!field && !area) return input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  if (area) {
    smoothSkin(image, area, { smooth: skin / 100, texture: texture / 100 });
  }
  if (field) {
    const out = new ImageData(width, height);
    displacePixels(image, field, out.data);
    context.putImageData(out, 0, 0);
  } else {
    context.putImageData(image, 0, 0);
  }
  return canvas;
};
