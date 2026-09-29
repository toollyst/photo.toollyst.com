import { renderAdjust } from './adjust/render';
import { renderBorder } from './border/render';
import { renderCrop } from './crop/render';
import type { LayerRenderer } from './define';
import { renderEncode } from './encode/render';
import type { LayerKind, layerSpecs } from './index';
import { renderResize } from './resize/render';
import { renderTransform } from './transform/render';

/** Worker only. One renderer per layer kind; the type keeps the two lists in sync. */
export const renderers: {
  [K in LayerKind]: LayerRenderer<(typeof layerSpecs)[K]['props']>;
} = {
  crop: renderCrop,
  transform: renderTransform,
  resize: renderResize,
  border: renderBorder,
  adjust: renderAdjust,
  encode: renderEncode,
};
