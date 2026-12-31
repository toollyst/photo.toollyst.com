import { frameAround, subjectBox } from '../../core/area/subject';
import { FULL_RECT, parseAspect } from '../../core/place/geometry';
import { createCanvas, fillBackground } from '../../render/canvas';
import { cachedSubjectMask } from '../cutout/segment';
import type { LayerRenderer } from '../define';
import type { framing } from './spec';

/**
 * Frames the subject the cutout model finds in this photo, so one setting
 * frames every photo of a batch the same way. With no subject found, the
 * whole photo is framed.
 */
export const renderFraming: LayerRenderer<typeof framing.props> = async (
  input,
  props,
  context,
) => {
  const mask = await cachedSubjectMask(input, context.status, context.asker);
  const box = subjectBox(mask) ?? FULL_RECT;
  const frame = frameAround(input, box, {
    aspect: parseAspect(props.aspect),
    margin: props.margin,
    align: props.align === 'bottom' ? 'bottom' : 'center',
  });
  const [canvas, canvasContext] = createCanvas(frame.width, frame.height);
  fillBackground(canvasContext, props.background);
  canvasContext.drawImage(input, frame.x, frame.y);
  return canvas;
};
