import type { LayerRenderer } from '../define';
import type { timeline } from './spec';

/** The video is made when it is saved; the picture passes through. */
export const renderTimeline: LayerRenderer<typeof timeline.props> = (input) =>
  input;
