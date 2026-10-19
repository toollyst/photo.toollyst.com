import type { LayerRenderer } from '../define';
import type { animation } from './spec';

/** The frames are drawn when the animation is saved; the picture passes through. */
export const renderAnimation: LayerRenderer<typeof animation.props> = (input) =>
  input;
