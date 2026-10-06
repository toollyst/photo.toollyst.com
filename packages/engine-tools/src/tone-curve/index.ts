import {
  CURVE_CHANNELS,
  type Curve,
  defineTool,
  isLinearCurve,
  LINEAR_CURVE,
} from '@photo/engine';
import { SplineIcon } from 'lucide-react';

const NAMES = { rgb: 'RGB', red: 'red', green: 'green', blue: 'blue' };

export const toneCurve = defineTool({
  id: 'tone-curve',
  slug: 'tone-curve',
  name: 'Tone Curve',
  description:
    'Bend the curve to set contrast, lift or crush the blacks, or tint the shadows and highlights one channel at a time.',
  category: 'adjust',
  icon: SplineIcon,
  keywords: [
    'curves',
    'tone curve',
    'contrast',
    'matte',
    'fade',
    'rgb curve',
    'color grading',
  ],
  // Starts as a gentle S, so an opened photo shows what a curve does.
  layers: [
    {
      id: 'curve',
      kind: 'curve',
      props: {
        curve: { ...LINEAR_CURVE, rgb: [0, 0, 0.25, 0.21, 0.75, 0.79, 1, 1] },
      },
    },
  ],
  fields: {
    curve: { bind: 'curve.curve' },
  },
  summarize: (values, t) => {
    const curve = values.curve as Curve;
    const bent = CURVE_CHANNELS.filter(
      (channel) => !isLinearCurve(curve[channel]),
    );
    return bent.length
      ? `${t('Curve')} · ${bent.map((channel) => t(NAMES[channel])).join(', ')}`
      : t('Straight curve');
  },
});
