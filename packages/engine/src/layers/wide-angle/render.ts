import {
  isPlainWideAngle,
  remapPixels,
  type WideAngleCorrection,
  wideAngleMap,
} from '../../filters/wide-angle';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { wideAngle } from './spec';

/** The picture under the layer as a straight lens would have taken it. */
export const renderWideAngle: LayerRenderer<typeof wideAngle.props> = (
  input,
  props,
) => {
  const settings = {
    correction: String(props.correction) as WideAngleCorrection,
    focal: props.focal,
    scale: props.scale,
    lines: props.lines,
    horizontals: props.horizontals,
    verticals: props.verticals,
  };
  if (isPlainWideAngle(settings)) return input;
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const out = new ImageData(width, height);
  remapPixels(
    { data: image.data, width, height },
    wideAngleMap(settings, width, height),
    out.data,
  );
  context.putImageData(out, 0, 0);
  return canvas;
};
