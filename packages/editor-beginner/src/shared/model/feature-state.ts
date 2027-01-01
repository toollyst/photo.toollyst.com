import type { FeatureId } from '@photo/editor';

/*
 * Which features the editor offers by name. One that needs nothing but a
 * press is on; the rest wait for the screen their item of docs/build makes
 * (what to type, a brush, a page to look at), and none of them shows until
 * then. Every feature that is not a layer of its own is here once: a new
 * one doesn't compile until it says which.
 */

/**
 * Neither a press nor waiting: it has a screen of its own (Camera RAW and
 * the lens are the photo's values, the white balance dropper their tool,
 * and the crop levels the photo), so it is not in the lists.
 */
type OwnScreen = 'screen';

/**
 * Nor this one: it has a button of its own beside what it is for, which
 * opens what it asks for too (`registerFeatureForms`).
 */
type OwnButton = 'button';

/** What a feature waits for: the item of docs/build that gives it a screen. */
type Item = `${'S' | 'A' | 'N'}-${number}`;

type NamedFeature = Exclude<FeatureId, `layer:${string}`>;

export const FEATURE_STATE = {
  // Done by a press.
  stamp: 'on',
  'smart-punctuation': 'on',
  'clean-up': 'on',
  'scale-bar': 'on',
  'reveal-all': 'on',
  'add-artboard': 'on',
  'auto-settings': 'on',
  'text-to-shapes': 'on',
  'to-path': 'on',
  'outline-stroke': 'on',
  'smooth-path': 'on',
  'add-anchor-points': 'on',
  'divide-objects-below': 'on',
  'expand-appearance': 'on',
  'create-gradient-mesh': 'on',
  'linked-copy': 'on',
  'repeat-layer': 'on',
  'make-pattern': 'on',
  'break-instance': 'on',
  'expand-live-paint': 'on',
  'release-live-paint': 'on',
  'release-compound-path': 'on',
  'merge-down': 'on',
  rasterize: 'on',
  // With the values of a picture on the photo.
  'fit-background': 'button',
  'real-size': 'button',
  'transform-again': 'on',
  'make-with-top-object': 'on',
  'make-live-paint': 'on',
  'compound-path': 'on',
  merge: 'on',
  'live-blend': 'on',
  'objects-on-path': 'on',
  'replace-contents': 'on',
  'auto-align-layers': 'on',
  'auto-blend-layers': 'on',
  'match-exposure': 'on',
  'select-all': 'on',
  'invert-area': 'on',
  deselect: 'on',
  'select-subject': 'on',
  'select-sky': 'on',
  'select-focus': 'on',

  'camera-raw': 'screen',
  'pick-white-balance': 'screen',
  'lens-profile': 'screen',
  'white-paper': 'screen',
  'focus-blur': 'screen',
  straighten: 'screen',
  // The tools that draw a selection.
  'select-rect': 'screen',
  'select-ellipse': 'screen',
  'select-lasso': 'screen',
  'magnetic-lasso': 'screen',
  'quick-selection': 'screen',
  // Those that find what is pressed.
  'select-people': 'screen',
  'select-object': 'screen',
  'select-named': 'screen',
  'select-color': 'screen',
  'depth-range': 'screen',

  // A tool of its own: the moment it paints from is picked in its options.
  'history-brush': 'screen',
  'pattern-brush': 'screen',
  // A button of the tools that mend the photo.
  'heal-blemishes': 'screen',
  'heal-dust': 'screen',
  // In the face tool, beside the face it is of.
  'open-eyes': 'screen',
  'visualize-spots': 'screen',
  // A tool of its own: a line pressed becomes a text to edit.
  'photo-text': 'screen',

  // What is selected: its softness beside its size, its box a tool.
  'feather-area': 'screen',
  'transform-selection': 'screen',
  'modify-selection': 'screen',
  // A slider of its own, listed with what the layer has (`EDITOR_FORMS`).
  decontaminate: 'screen',
  // What is done with it: buttons of their own, over how its edge is refined.
  'fill-area': 'button',
  'stroke-area': 'button',
  'path-from-area': 'button',
  'retouch-area': 'button',
  'delete-area': 'button',
  'mask-from-area': 'button',
  'copy-area': 'button',
  'crop-to-selection': 'button',

  // A tool of its own (Q), and how a layer goes by the one under it: a switch of the layer's.
  'live-mask': 'screen',
  clip: 'button',
  'release-clip': 'button',
  'opacity-mask': 'button',

  // A text's own: its fonts and their axes in its values, the ruler over it, a tool.
  'installed-fonts': 'screen',
  'font-files': 'screen',
  'variable-font': 'screen',
  'tab-stops': 'screen',
  'touch-type': 'screen',

  // Tools of their own, taken with a picture's values; and one of the planes' options.
  perspective: 'screen',
  warp: 'screen',
  'envelope-distort': 'screen',
  'three-d': 'screen',
  'vector-puppet-warp': 'screen',
  'liquify-tools': 'screen',
  'perspective-grid': 'screen',
  'attach-to-perspective': 'screen',
  'straighten-warp': 'screen',
  face: 'screen',
  body: 'screen',

  // Over many photos, on Home: looked at large, and what may be set aside found;
  // what is said of them, and who is in them, beside them.
  'assisted-culling': 'screen',
  'keyword-list': 'screen',
  'metadata-presets': 'screen',
  'capture-time': 'screen',
  people: 'screen',

  // One photo's edits, or a preset, put on many: on Home and from the photo's own ⋯.
  'copy-to-all': 'screen',
  'sync-settings': 'screen',
  'auto-sync': 'screen',
  'develop-presets': 'screen',

  // The photos to take one from; put in, its picture’s own values.
  'sky-replacement': 'screen',

  actions: 'screen',

  'export-photos': 'screen',
  'export-all': 'screen',

  print: 'screen',
  book: 'screen',
  'web-gallery': 'screen',
  'before-after': 'screen',
  slideshow: 'screen',
  'work-video': 'screen',

  // Tools of their own; points put on one level or above each other are its options.
  pen: 'screen',
  curvature: 'screen',
  'edit-points': 'screen',
  'average-points': 'screen',

  // The ways of the pencil, then those of the path eraser.
  pencil: 'screen',
  shaper: 'screen',
  'blob-brush': 'screen',
  'magnetic-pen': 'screen',
  'path-eraser': 'screen',
  'erase-shapes': 'screen',
  'smooth-tool': 'screen',
  'join-tool': 'screen',

  // Buttons over several shapes; the ways of the shape builder; a tool of its own; a form.
  combine: 'button',
  'shape-builder': 'screen',
  knife: 'screen',
  'part-in-front': 'screen',
  'line-tools': 'screen',
  'split-into-grid': 'screen',
  // What each asks for first, its outcome outlined on the photo.
  'offset-path': 'screen',
  'simplify-path': 'screen',
  'stroke-path': 'screen',

  // A tool of its own, the gaps among its options.
  'live-paint-bucket': 'screen',
  'live-paint-gaps': 'screen',

  // The ways of a tool of its own.
  'spray-symbols': 'screen',
  symbolism: 'screen',

  // What a linked copy has of its own, in its part.
  'symbol-overrides': 'screen',
  'nine-slice': 'screen',

  // Lists in the column of a shape, a path or a text.
  appearance: 'screen',
  'live-effects': 'screen',
  'graphic-style': 'screen',
  // Kept in their own screen, the guide a part of the swatches'.
  swatches: 'screen',
  // In the brush's list, and among the shapes to add.
  'brush-presets': 'screen',
  'custom-shapes': 'screen',
  'color-guide': 'screen',
  recolor: 'screen',

  // What they ask for first, the shapes it gives seen on the photo.
  trace: 'screen',
  'trace-picture': 'screen',

  // With the text's values, and round what its lines go.
  'text-on-path': 'screen',
  'area-type': 'screen',
  'area-type-options': 'screen',
  'thread-text': 'screen',
  'text-wrap': 'screen',
  'text-effects': 'screen',
  'change-case': 'screen',

  // The tool that looks through all of the photo's words (⌘F).
  'find-replace': 'screen',
  'check-spelling': 'screen',
  'find-font': 'screen',

  // In the list's blend and its menus; and what each asks for first.
  'pass-through': 'button',
  'select-same': 'button',
  flip: 'button',
  skew: 'screen',
  frame: 'screen',

  // The light the effects share, by itself.
  'global-light': 'screen',

  // Lists of their own; a sheet has a window, and its columns are the variables.
  'layer-comps': 'screen',
  'saved-selections': 'screen',
  'save-selection': 'on',
  'data-sets': 'on',
  variables: 'button',

  // Over what is picked; and what is seen on the photo as it is set.
  align: 'button',
  'transform-each': 'screen',
  arrange: 'screen',

  'canvas-size': 'screen',
  'trim-marks': 'screen',
  // The Artboard tool (⇧A): its list, and the photo.
  'change-artboard': 'screen',
  'fit-artboard': 'screen',
  'remove-artboard': 'screen',

  guides: 'screen',
  grid: 'screen',
  'document-settings': 'screen',
  count: 'screen',
  'color-samples': 'screen',
  'record-measurements': 'screen',

  slices: 'screen',

  'color-settings': 'screen',

  libraries: 'screen',

  mockup: 'screen',

  keyframe: 'screen',
  motion: 'screen',
  'pan-and-zoom': 'screen',
  transition: 'screen',

  'video-clip': 'screen',
  'clip-speed': 'screen',
  'clip-sound': 'screen',
  'detach-sound': 'screen',
  'split-clip': 'screen',
  'close-gaps': 'screen',
} as const satisfies Record<NamedFeature, 'on' | OwnScreen | OwnButton | Item>;

/** Layers put on what is on another layer, by a press on that layer: not in the Add sheet, which lays a layer over the photo. */
const ON_LAYERS: ReadonlySet<string> = new Set(['layer:matting']);

/** A layer of the photo's own that its ⋯ has a line for: no list has it too. */
const IN_MENU: ReadonlySet<string> = new Set(['layer:assign-profile']);

/** Whether a feature has a button of its own beside what it is for, so no list has it too. */
export const hasButton = (id: string): boolean =>
  IN_MENU.has(id) || (FEATURE_STATE as Record<string, string>)[id] === 'button';

/** Whether a press on the feature's name does it. */
export const isOn = (id: string): boolean =>
  ON_LAYERS.has(id) || (FEATURE_STATE as Record<string, string>)[id] === 'on';
