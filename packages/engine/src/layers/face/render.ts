import { bent } from '../../render/bent';
import { taken } from '../../render/breath';
import { createCanvas } from '../../render/canvas';
import { smoothSkinSteps } from '../../retouch/skin';
import type { LayerRenderer } from '../define';
import { faceBendSteps } from './field';
import { faceParts } from './points';
import { skinArea } from './skin-mask';
import type { face } from './spec';

/**
 * The picture under the layer, its skin smoothed where the face's points
 * say it is skin, then the face moved by its shape settings (so the skin is
 * smoothed where the points were found, before anything moves).
 */
export const renderFace: LayerRenderer<typeof face.props> = async (
  input,
  props,
  { check },
) => {
  const { points, skin, texture, ...shape } = props;
  const { width, height } = input;
  const live = () => {
    check();
    return true;
  };
  const bend = await taken(faceBendSteps(points, shape, width, height), live);
  const parts = skin > 0 ? faceParts(points, width, height) : null;
  const area = parts && skinArea(parts, width, height);
  if (!bend && !area) return input;
  let smooth: OffscreenCanvas | null = null;
  if (area) {
    const [canvas, context] = createCanvas(width, height);
    context.drawImage(input, 0, 0);
    const { x, y, ...size } = area.box;
    const image = context.getImageData(x, y, size.width, size.height);
    await taken(
      smoothSkinSteps(
        image,
        { ...area, box: { x: 0, y: 0, ...size } },
        { smooth: skin / 100, texture: texture / 100 },
      ),
      live,
    );
    context.putImageData(image, x, y);
    if (!bend) return canvas;
    smooth = canvas;
  }
  return bend
    ? bent(smooth ?? input, bend.field, { sharp: true }, check, bend.box)
    : input;
};
