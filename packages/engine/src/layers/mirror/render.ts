import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { mirror } from './spec';

export const renderMirror: LayerRenderer<typeof mirror.props> = (
  input,
  props,
) => {
  const { width: w, height: h } = input;
  const [canvas, context] = createCanvas(w, h);
  context.drawImage(input, 0, 0);
  const hw = Math.floor(w / 2);
  const hh = Math.floor(h / 2);
  /** Draws part of the input flipped into a target area. */
  const flip = (
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    horizontal: boolean,
    vertical: boolean,
  ) => {
    context.save();
    context.translate(dx + (horizontal ? sw : 0), dy + (vertical ? sh : 0));
    context.scale(horizontal ? -1 : 1, vertical ? -1 : 1);
    context.drawImage(input, sx, sy, sw, sh, 0, 0, sw, sh);
    context.restore();
  };
  switch (props.keep) {
    case 'left':
      flip(0, 0, hw, h, w - hw, 0, true, false);
      break;
    case 'right':
      flip(w - hw, 0, hw, h, 0, 0, true, false);
      break;
    case 'top':
      flip(0, 0, w, hh, 0, h - hh, false, true);
      break;
    case 'bottom':
      flip(0, h - hh, w, hh, 0, 0, false, true);
      break;
    case 'quad':
      flip(0, 0, hw, hh, w - hw, 0, true, false);
      flip(0, 0, hw, hh, 0, h - hh, false, true);
      flip(0, 0, hw, hh, w - hw, h - hh, true, true);
      break;
  }
  return canvas;
};
