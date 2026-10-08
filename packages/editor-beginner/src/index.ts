// The Beginner editor: the photo on a dot grid, a stack of its layers, a
// dock, a bar beside what is selected, and sheets to add things, give the
// photo a look and export it. A panel of the editor: it builds on
// @photo/editor's public API, knows no other panel, and the distribution
// registers it.

export {
  type BarTarget,
  barTarget,
  defineLayerBar,
  type LayerBarDefinition,
  type LayerBarProps,
  layerBarFor,
  registerLayerBars,
} from './shared/lib/layer-bars';
