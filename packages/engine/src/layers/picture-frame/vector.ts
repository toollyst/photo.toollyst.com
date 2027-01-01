import {
  FRAME_COLORS,
  type FrameKind,
  frameParts,
} from '../../core/drawn/frame';
import { tracePath } from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { PropsOf } from '../../schema';
import type { VectorLayer } from '../vector';
import type { pictureFrame } from './spec';

type Props = PropsOf<typeof pictureFrame.props>;

/** A frame as its outlines, round its box. */
export const frameVector: VectorLayer = {
  draw(raw, image) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    const { width, height } = box;
    const kind = props.style as FrameKind;
    const [color, second] =
      props.colors === 'mine'
        ? [props.color, props.second]
        : FRAME_COLORS[kind];
    const short = Math.min(image.width, image.height);
    const parts = frameParts({
      kind,
      width,
      height,
      size: (props.size / 100) * short,
      margin: (props.margin / 100) * short,
      detail: props.detail,
      seed: props.seed,
      light: props.light,
      color,
      second,
    });
    const to = ({ x, y }: { x: number; y: number }) => ({
      x: x - width / 2,
      y: y - height / 2,
    });
    return {
      place: { placement: props.placement, cx: box.cx, cy: box.cy },
      marks: parts.map(({ path, color: fill }) => ({
        trace: (tracer) => tracePath(tracer, path, to),
        fill: { type: 'color' as const, color: fill },
        fillRule: 'nonzero' as const,
      })),
    };
  },
};
