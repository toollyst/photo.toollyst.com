import type { ToneMode, ToneRange } from '../../core/types';
import { retouching } from '../../render/retouch';
import { toneBrush } from '../../retouch/tone';
import type { LayerRenderer } from '../define';
import { dodge } from './spec';

export const renderDodge: LayerRenderer<typeof dodge.props> = async (
  input,
  props,
  context,
) => {
  const { retouch, strokes, keep } = retouching(
    'dodge',
    dodge.props,
    props,
    input,
    context,
  );
  for (const stroke of strokes) {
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
      stroke.tone ?? (props.mode as ToneMode),
      stroke.range ?? (props.range as ToneRange),
      props.exposure / 100,
    );
    retouch.paint(box, pixels, coverage);
  }
  await keep();
  return retouch.out;
};
