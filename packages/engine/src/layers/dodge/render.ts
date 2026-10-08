import { Retouch, samplePicture } from '../../render/retouch';
import { type ToneMode, type ToneRange, toneBrush } from '../../retouch/tone';
import type { LayerRenderer } from '../define';
import type { dodge } from './spec';

export const renderDodge: LayerRenderer<typeof dodge.props> = (
  input,
  props,
  context,
) => {
  const retouch = new Retouch(
    samplePicture(input, props.sample, context),
    input.width,
    input.height,
  );
  for (const stroke of props.strokes) {
    const box = retouch.boxOf(stroke);
    if (!box) continue;
    const coverage = retouch.coverage(stroke, box);
    if (stroke.erase) {
      retouch.erase(box, coverage);
      continue;
    }
    const pixels = retouch.read(box);
    toneBrush(
      pixels.data,
      props.mode as ToneMode,
      props.range as ToneRange,
      props.exposure / 100,
    );
    retouch.paint(box, pixels, coverage);
  }
  return retouch.out;
};
