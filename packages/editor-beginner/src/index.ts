// The Beginner editor: the photo on a dot grid over a small dock, the column
// with all of what is selected beside it (on a phone, a row and a sheet
// under it), and sheets to add things and export the photo. A panel of the
// editor: it builds on @photo/editor's public API, knows no other panel, and
// the distribution registers it (`beginnerPanel`, in the studio's `editor`
// place).

// The screen, and the panel that puts it in the studio.
export {
  BeginnerEditor,
  type BeginnerEditorProps,
  beginnerPanel,
  EDITOR_FILL_WAYS,
  EDITOR_FORMS,
  EDITOR_PARTS,
  EDITOR_TOOLS,
} from './pages/beginner-editor';
// A feature that asks for something first: its form in the column, one line each.
export {
  type FeatureForm,
  type FeatureScreen,
  featureForm,
  registerFeatureForms,
} from './shared/lib/feature-forms';
// One way to fill what is selected, listed at the top of Fill, one line each.
export {
  type FillWay,
  fillWay,
  registerFillWays,
} from './shared/lib/fill-ways';
// What a kind of thing shows first in the column, one line each.
export { type OwnPart, registerOwnParts } from './shared/lib/own-parts';
