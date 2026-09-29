import { renderAdjust } from './adjust/render';
import { renderBlur } from './blur/render';
import { renderBorder } from './border/render';
import { renderCollage } from './collage/render';
import { renderCrop } from './crop/render';
import type { LayerRenderer } from './define';
import { renderDuotone } from './duotone/render';
import { renderEncode } from './encode/render';
import { renderFilter } from './filter/render';
import { renderGrain } from './grain/render';
import type { LayerKind, layerSpecs } from './index';
import { renderPixelate } from './pixelate/render';
import { renderResize } from './resize/render';
import { renderSharpen } from './sharpen/render';
import { renderSplit } from './split/render';
import { renderText } from './text/render';
import { renderTransform } from './transform/render';
import { renderVignette } from './vignette/render';

/** Worker only. One renderer per layer kind; the type keeps the two lists in sync. */
export const renderers: {
  [K in LayerKind]: LayerRenderer<(typeof layerSpecs)[K]['props']>;
} = {
  crop: renderCrop,
  transform: renderTransform,
  resize: renderResize,
  border: renderBorder,
  collage: renderCollage,
  adjust: renderAdjust,
  filter: renderFilter,
  duotone: renderDuotone,
  blur: renderBlur,
  sharpen: renderSharpen,
  pixelate: renderPixelate,
  grain: renderGrain,
  vignette: renderVignette,
  text: renderText,
  split: renderSplit,
  encode: renderEncode,
};
