import type { Stroke, ToneMode, ToneRange } from '../../core/types';
import { type Retouch, retouching } from '../../render/strokes/retouch';
import { toneBrush } from '../../retouch/tone';
import type { LayerRenderer } from '../define';
import { dodge } from './spec';

/** What a layer does where a stroke doesn't say itself. */
type Toning = { mode: string; range: string; exposure: number };

/** One stroke lightened, darkened, or its color changed. */
export function dodgeStroke(
  retouch: Retouch,
  stroke: Stroke,
  { mode, range, exposure }: Toning,
) {
  const box = retouch.boxOf(stroke);
  if (!box) return;
  const coverage = retouch.coverage(stroke, box);
  if (stroke.erase) {
    retouch.erase(box, coverage);
    return;
  }
  const pixels = retouch.read(box);
  toneBrush(
    pixels.data,
    stroke.tone ?? (mode as ToneMode),
    stroke.range ?? (range as ToneRange),
    exposure / 100,
  );
  retouch.paint(box, pixels, coverage);
}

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
  for (const stroke of strokes) dodgeStroke(retouch, stroke, props);
  await keep();
  return retouch.out;
};
