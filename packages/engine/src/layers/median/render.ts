import { despeckle, dustAndScratches, rankFilter } from '../../filters/stylize';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { median } from './spec';

const RANKS: Record<string, number> = { median: 0.5, minimum: 0, maximum: 1 };

export const renderMedian: LayerRenderer<typeof median.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) => {
    const picture = { data: Uint8ClampedArray.from(data), width, height };
    const radius = Math.max(1, props.radius * scale);
    data.set(
      props.method === 'despeckle'
        ? despeckle(picture)
        : props.method === 'dust'
          ? dustAndScratches(picture, radius, props.threshold)
          : rankFilter(picture, radius, RANKS[props.method] ?? 0.5),
    );
  });
