// The Beginner editor: the photo on a dot grid, a stack of its layers, a
// dock, a bar beside what is selected, and sheets to add things, adjust
// the photo and export it. A panel of the editor: it builds on
// @photo/editor's public API, knows no other panel, and the distribution
// registers it (`beginnerPanel`, in the studio's `editor` place).

// Its parts, each on its own.
export { AllSettingsSheet, SettingsBeside } from './features/all-settings';
// The bars beside the selection: each kind of thing has one, and more can
// be registered with these.
export { boardBar } from './features/board-bar';
export { effectBar } from './features/effect-bar';
export { paintBar } from './features/paint-bar';
export { photoBar } from './features/photo-bar';
export { shapeBar } from './features/shape-bar';
export { textBar } from './features/text-bar';
// The screen, and the panel that puts it in the studio.
export {
  BEGINNER_BARS,
  BeginnerEditor,
  type BeginnerEditorProps,
  beginnerPanel,
} from './pages/beginner-editor';
// A feature that asks for something first: its form in the column, one line each.
export {
  type FeatureForm,
  type FeatureScreen,
  featureForm,
  registerFeatureForms,
} from './shared/lib/feature-forms';
export {
  type BarTarget,
  barTarget,
  defineLayerBar,
  type LayerBarDefinition,
  type LayerBarProps,
  layerBarFor,
  layerBars,
  registerLayerBars,
} from './shared/lib/layer-bars';
export { AddSheet } from './widgets/add-sheet';
export { BeginnerStage } from './widgets/beginner-stage';
export { Dock } from './widgets/dock';
export { ExportButton } from './widgets/export-sheet';
export { LayerStack } from './widgets/layer-stack';
export { TopBar } from './widgets/top-bar';
