import {
  getLayerSpec,
  isOutlinable,
  isThreeD,
  isWrapping,
  layerIs,
  layerKindOf,
  layerSpecs,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { maskedStepOf, maskIdOf } from './area/area-out';
import { takesMatting } from './area/matting';
import { artboardsOf } from './canvas/artboards';
import type { PhotoDocument } from './document';
import { photoFields } from './edit';
import { placedOf } from './layers/align';
import { fitLayerOf } from './layers/fit-background';
import { canFrame, frameOf } from './layers/frames';
import { usesGlobalLight } from './layers/global-light';
import { takesGraphicStyle } from './layers/graphic-style';
import { INSTANCE_TOOL } from './layers/instance';
import { SYMBOLS_TOOL } from './layers/symbols';
import { clippedBy, maskStepOf } from './mask/clip';
import { onlyBelow } from './mask/only-below';
import {
  clipGaps,
  clipOf,
  detachSound,
  mediaClips,
} from './motion/media-clips';
import { isDepthBlur } from './photo/depth-focus';
import { isBendable } from './photo/distort';
import {
  BOARD_TOOL,
  boardOf,
  groupSteps,
  onlyThingOn,
  onlyThings,
  selectedThing,
  TEXT_TOOL,
} from './read';
import { BITMAP_TOOL, canBake } from './retouch/bake';
import { textBoxes } from './text/text-flow';
import { textStepProps } from './text/text-path';
import { takesAppearance } from './vector/appearance';
import {
  hasLiveOutline,
  isBanded,
  isBrushed,
  makeWithTopObject,
  takesEffects,
  takesEnvelope,
  takesPins,
} from './vector/live-effects';
import { isLivePaintStep } from './vector/live-paint';
import { isStrokedStep } from './vector/path-ops';
import { pathStepOf } from './vector/path-points';
import { isCombinable, isShapeStep, outlineOf } from './vector/paths';
import { colorsUsed } from './vector/recolor';
import { repeatOn } from './vector/repeat';

/*
 * The features, each attached to what it works on (docs/features-by-
 * object.md), and which of them a photo offers now: what its document
 * holds and what is selected decide. A feature exists once; a screen (the
 * Beginner editor, later others) or an agent takes the ones that apply and
 * runs them by id (the editor's `runFeature`). The engine's layers are
 * features as they are, one each; the rest are the edits that are not a
 * layer (merge, select, combine, flip …).
 */

/**
 * What a feature works on, as the person sees it: the photo, a picture on
 * it (an image, Pixels), text, a shape or path, a layer, the selected area,
 * several things picked together, several open photos.
 */
export type FeatureTarget =
  | 'photo'
  | 'picture'
  | 'text'
  | 'shape'
  | 'layer'
  | 'area'
  | 'several'
  | 'photos';

/**
 * How a hand reaches it: a layer put on (its settings then shown), one edit
 * done at once, strokes painted on the photo, something shaped on the photo
 * (a box, points, a mesh), or a few settings first (a bar).
 */
export type FeatureUse = 'layer' | 'edit' | 'brush' | 'stage' | 'bar';

/** What is there to work on: the photo always, the rest when present. */
export type FeatureTargets = {
  /** The selected picture's step. */
  picture?: string;
  /** The selected text's step. */
  text?: string;
  /** The selected shape's or path's step. */
  shape?: string;
  /**
   * The selected layer: a thing on the photo (its step), or a layer of
   * things (its group, `id` is the group's). `groupId` is the layer whole:
   * that group, or the one a thing is alone on.
   */
  layer?: { id: string; stepId: string; groupId?: string };
  /** The photo has a selected area. */
  area?: true;
  /** Steps picked together, two or more. */
  several?: readonly string[];
  /** The same, a layer that holds a single thing being that thing. */
  things?: readonly string[];
  /** How many photos are open, when more than this one. */
  photos?: number;
  /** Whether an open photo's file can be see-through; none is known to be when left out. */
  clear?: (photoId: string) => boolean;
};

export type Feature = {
  /** `layer:<kind>` for a layer; a word for an edit (`merge-down`). */
  id: string;
  name: string;
  description: string;
  on: FeatureTarget;
  /** Its group among the target's features, in `FEATURE_GROUPS`. */
  group: string;
  use: FeatureUse;
  /** Whether it can work on what is there now, beyond its target being there. */
  applies?: (photo: PhotoDocument, targets: FeatureTargets) => boolean;
};

/** The groups a target's features fall in, in the order they are shown. */
export const FEATURE_GROUPS: readonly {
  id: string;
  label: string;
  on: FeatureTarget;
}[] = [
  { id: 'add', label: 'Add', on: 'photo' },
  { id: 'adjust', label: 'Adjust', on: 'photo' },
  { id: 'effects', label: 'Effects', on: 'photo' },
  { id: 'retouch', label: 'Retouch', on: 'photo' },
  { id: 'select', label: 'Select', on: 'photo' },
  { id: 'canvas', label: 'Canvas', on: 'photo' },
  { id: 'export', label: 'Export', on: 'photo' },
  { id: 'convert', label: 'Convert', on: 'photo' },
  { id: 'words', label: 'Words', on: 'photo' },
  { id: 'reshape', label: 'Reshape', on: 'picture' },
  { id: 'type', label: 'Text', on: 'text' },
  { id: 'path', label: 'Shape', on: 'shape' },
  { id: 'layer', label: 'Layer', on: 'layer' },
  { id: 'area', label: 'Selection', on: 'area' },
  { id: 'arrange', label: 'Arrange', on: 'several' },
  { id: 'photos', label: 'Several photos', on: 'photos' },
  { id: 'versions', label: 'Versions', on: 'photo' },
  { id: 'library', label: 'Library', on: 'photo' },
  { id: 'automate', label: 'Automate', on: 'photo' },
];

/** Whether a step draws something of its own. */
const drawsContent = ({ toolId }: PhotoDocument['steps'][number]) => {
  const kind = layerKindOf(toolId);
  return !!kind && getLayerSpec(kind)?.content === true;
};
/** Whether a layer has something of its own to draw, not a change to the photo alone. */
const holdsContent = (
  photo: PhotoDocument,
  layer: NonNullable<FeatureTargets['layer']>,
) =>
  (layer.groupId
    ? groupSteps(photo, layer.groupId)
    : photo.steps.filter(({ id }) => id === layer.stepId)
  ).some(drawsContent);

/** Layers that change the photo's colors and light, not an effect over it. */
const ADJUSTMENTS = new Set([
  'adjust',
  'tone',
  'levels',
  'curve',
  'lut',
  'hue',
  'hue-saturation',
  'brightness-contrast',
  'mixer',
  'balance',
  'match',
  'duotone',
  'posterize',
  'few-colors',
  'threshold',
  'gradient-map',
  'color-balance',
  'photo-filter',
  'channel-mixer',
  'black-white',
  'selective-color',
  'presence',
  'color-grading',
  'lens-correction',
]);

/** Retouching layers painted on the photo, the liquify among them. */
const BRUSHED = new Set(['clone', 'heal', 'dodge', 'rub', 'liquify']);

/** Retouching put on as a layer and set by its frame, not painted. */
const FRAMED = new Set(['red-eye']);

/**
 * Layers that work on what is on another layer alone, by whether it has
 * what they are for: features of that layer, put on it.
 */
/** The layer selected is, or holds, a video or a sound. */
const playsFile: NonNullable<Feature['applies']> = (photo, { layer }) =>
  !!layer && !!clipOf(photo, layer.id);

const ON_LAYER: Record<string, NonNullable<Feature['applies']>> = {
  matting: (photo, targets) =>
    takesMatting(photo, layerHolding(photo, targets), targets.clear),
};

/** Layers that are a part of others, never put on by themselves. */
const NOT_ALONE = new Set(['board']);

/**
 * Layers an edit puts on, keeping what is on the canvas where it is
 * (Canvas size, the artboards) or reading the photo's file (Camera RAW),
 * not put on as they are.
 */
const BY_EDIT = new Set(['canvas', 'artboards', 'raw']);

/** An engine layer as a feature: put on the photo, its settings shown. */
function layerFeature(kind: string): Feature | null {
  const spec = getLayerSpec(kind);
  const tool = getTool(`layer:${kind}`);
  if (!spec || !tool || NOT_ALONE.has(kind) || BY_EDIT.has(kind)) return null;
  const base = {
    id: tool.id,
    name: tool.name,
    description: spec.description,
  };
  if (ON_LAYER[kind]) {
    const applies = ON_LAYER[kind];
    return { ...base, on: 'layer', group: 'layer', use: 'layer', applies };
  }
  // One that reads other open photos (a collage, a PDF's pages).
  if (photoFields(tool).length) {
    return { ...base, on: 'photos', group: 'photos', use: 'layer' };
  }
  if (spec.content) return { ...base, on: 'photo', group: 'add', use: 'layer' };
  if (FRAMED.has(kind)) {
    return { ...base, on: 'photo', group: 'retouch', use: 'layer' };
  }
  if (BRUSHED.has(kind) || spec.retouch) {
    return {
      ...base,
      on: 'photo',
      group: 'retouch',
      // An area (its mask) rather than strokes: fill, patch.
      use: 'strokes' in spec.props ? 'brush' : 'stage',
    };
  }
  if (spec.role === 'geometry') {
    return { ...base, on: 'photo', group: 'canvas', use: 'layer' };
  }
  if (spec.role === 'output') {
    return { ...base, on: 'photo', group: 'export', use: 'layer' };
  }
  return {
    ...base,
    on: 'photo',
    group: ADJUSTMENTS.has(kind) ? 'adjust' : 'effects',
    use: 'layer',
  };
}

/** Any size: whether a step has an outline does not depend on it. */
const UNIT_FRAME = { width: 1, height: 1 };

const stepOf = (photo: PhotoDocument, id: string | undefined) =>
  id ? photo.steps.find((step) => step.id === id) : undefined;

/** The layer's id an edit takes: its group for a layer of things. */
const layerId = (targets: FeatureTargets) => targets.layer?.id ?? '';

/** The layer whole, for what works on all of it: with a thing alone on it, not the thing. */
export const wholeLayerId = ({ layer }: FeatureTargets) =>
  layer?.groupId ?? layer?.id ?? '';

/** The layer what is selected is on, or is. */
export const layerHolding = (
  photo: PhotoDocument,
  { layer }: FeatureTargets,
): string | undefined =>
  layer?.groupId ?? boardOf(photo, stepOf(photo, layer?.stepId))?.id;

/** Which of the thing selected and the layer it is alone on are clipped. */
export const clippedIds = (
  photo: PhotoDocument,
  targets: FeatureTargets,
): string[] =>
  [...new Set([layerId(targets), wholeLayerId(targets)])].filter(
    (id) => clippedBy(photo, id) !== null,
  );

/** Picked together, or the one layer selected. */
const placedIds = (targets: FeatureTargets): string[] =>
  targets.several
    ? [...targets.several]
    : targets.layer
      ? [targets.layer.id]
      : [];

/** Whether some of them have a box to move (not locked, not anchored). */
const placed = (photo: PhotoDocument, targets: FeatureTargets) =>
  placedOf(photo, placedIds(targets)).length > 0;

/** The edits that are not a layer, each on what it works on. */
const EDITS: readonly Feature[] = [
  // The photo.
  {
    id: 'pencil',
    name: 'Pencil',
    description:
      'A line drawn by hand, made a path of a few smooth curves; closed when it ends where it began.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'curvature',
    name: 'Curvature',
    description:
      'A smooth path through the points clicked, round where they lie on a curve; a point given twice is a corner.',
    on: 'photo',
    group: 'add',
    use: 'stage',
  },
  {
    id: 'find-replace',
    name: 'Find and replace',
    description:
      'Finds words in all the photo’s text and replaces them everywhere at once, in any case or matching it, whole words or anywhere, as Illustrator’s and Photoshop’s Find and Replace.',
    on: 'photo',
    group: 'words',
    use: 'edit',
    applies: (photo) =>
      photo.steps.some((step) => step.toolId === 'layer:text'),
  },
  {
    id: 'check-spelling',
    name: 'Check spelling',
    description:
      'Finds the words in the photo’s text that the dictionary doesn’t have, and words said twice, with what each might be; words taught to it stay right on this device.',
    on: 'photo',
    group: 'words',
    use: 'edit',
    applies: (photo) =>
      photo.steps.some((step) => step.toolId === 'layer:text'),
  },
  {
    id: 'change-case',
    name: 'Change case',
    description:
      'The letters of the text themselves made UPPERCASE, lowercase, Title Case or Sentence case, each keeping its style.',
    on: 'photo',
    group: 'words',
    use: 'edit',
    applies: (photo) =>
      photo.steps.some((step) => step.toolId === 'layer:text'),
  },
  {
    id: 'smart-punctuation',
    name: 'Smart punctuation',
    description:
      'Curled quotes and apostrophes, en and em dashes, ellipses, fractions and one space after a full stop, all through the text.',
    on: 'photo',
    group: 'words',
    use: 'edit',
    applies: (photo) =>
      photo.steps.some((step) => step.toolId === 'layer:text'),
  },
  {
    id: 'find-font',
    name: 'Find font',
    description:
      'The fonts the text is set in and where, and one changed for another everywhere at once.',
    on: 'photo',
    group: 'words',
    use: 'edit',
    applies: (photo) =>
      photo.steps.some((step) => step.toolId === 'layer:text'),
  },
  {
    id: 'magnetic-pen',
    name: 'Magnetic pen',
    description:
      'A path along the edges between the points clicked, as Photoshop’s Freeform Pen with Magnetic on: the strongest edges near each line, a few smooth curves, closed or open.',
    on: 'photo',
    group: 'add',
    use: 'stage',
  },
  {
    id: 'line-tools',
    name: 'Arc, spiral and grids',
    description:
      'Illustrator’s line tools: an arc between two points, a spiral winding in, a rectangular or polar grid in a box; each a path to edit.',
    on: 'photo',
    group: 'add',
    use: 'stage',
  },
  {
    id: 'path-eraser',
    name: 'Path eraser',
    description:
      'Takes away the parts of paths a drag passes over: a closed path opens there, an open one may fall in pieces.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'smooth-tool',
    name: 'Smooth tool',
    description:
      'Smooths the part of a path a drag passes over: its points made smooth, and those the curve can lose taken out.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'join-tool',
    name: 'Join tool',
    description: 'A scrub between two open ends of paths joins them.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'liquify-tools',
    name: 'Liquify tools',
    description:
      'Illustrator’s Warp, Twirl, Pucker, Bloat, Scallop, Crystallize and Wrinkle: a brush that pushes, turns, draws in, pushes out or crumples the shapes and paths it passes over.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'shaper',
    name: 'Shaper',
    description:
      'A rough drawing made the shape it means: a line, rectangle, ellipse, polygon or triangle, drawn true and editable. What is no shape stays the line drawn.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'spray-symbols',
    name: 'Symbol sprayer',
    description:
      'Sprays copies of a layer along a stroke, a symbol set whose copies stay editable.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'blob-brush',
    name: 'Blob brush',
    description:
      'Paints filled shapes that join with the shapes of the same color they touch.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'erase-shapes',
    name: 'Eraser on shapes',
    description: 'Cuts a stroke out of the filled shapes and paths it crosses.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'knife',
    name: 'Knife',
    description:
      'Cuts the filled shapes and paths along a drawn line into pieces.',
    on: 'photo',
    group: 'add',
    use: 'brush',
  },
  {
    id: 'shape-builder',
    name: 'Shape builder',
    description:
      'Go over the pieces overlapping shapes make: they become one, or go. The shapes you don’t touch stay as they are.',
    on: 'photo',
    group: 'add',
    use: 'stage',
  },
  {
    id: 'part-in-front',
    name: 'Part in front',
    description:
      'Draw round a part of a layer: it shows in front of everything there, and follows the layer.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
  },
  {
    id: 'stamp',
    name: 'Stamp visible',
    description: 'Everything that shows, as pixels on a new layer on top.',
    on: 'photo',
    group: 'convert',
    use: 'edit',
    applies: (photo) => canBake(photo, { kind: 'stamp' }),
  },
  {
    id: 'trace',
    name: 'Image trace',
    description: 'The picture as filled vector shapes on a new layer.',
    on: 'photo',
    group: 'convert',
    use: 'bar',
  },
  {
    id: 'trace-picture',
    name: 'Image trace',
    description: 'The picture as filled vector shapes on a new layer.',
    on: 'picture',
    group: 'reshape',
    use: 'bar',
  },
  {
    id: 'pen',
    name: 'Pen',
    description: 'Draws a path, point by point.',
    on: 'photo',
    group: 'add',
    use: 'stage',
  },
  {
    id: 'face',
    name: 'Face',
    description: 'Reshapes a face and smooths its skin, found on the device.',
    on: 'photo',
    group: 'retouch',
    use: 'bar',
  },
  {
    id: 'body',
    name: 'Body shape',
    description:
      'Reshapes a body: its shoulders, arms, waist, hips and thighs, and longer legs, found on the device.',
    on: 'photo',
    group: 'retouch',
    use: 'bar',
  },
  {
    id: 'canvas-size',
    name: 'Canvas size',
    description:
      'Makes the canvas larger or smaller around the picture, what is on it kept in place; the new space can be filled from the picture.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'clean-up',
    name: 'Clean up',
    description:
      'Takes away stray points, shapes that paint nothing and text with no letters.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
    applies: (photo) => photo.steps.length > 0,
  },
  {
    id: 'reveal-all',
    name: 'Reveal all',
    description:
      'Grows the canvas round every layer that reaches past it, so all of it shows; the layers stay where they are.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
    applies: (photo) => photo.steps.length > 0,
  },
  {
    id: 'color-settings',
    name: 'Color settings',
    description:
      'The press the picture is separated and proofed for (inks, dot gain, black generation, ink limits), the rendering intent, and how the proof shows the paper and the ink.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'add-artboard',
    name: 'Add artboard',
    description:
      'A new page beside the others, saved as a file or PDF page of its own.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
  },
  {
    id: 'change-artboard',
    name: 'Change artboard',
    description: 'Renames, moves or resizes a page.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
    applies: (photo) => artboardsOf(photo) !== null,
  },
  {
    id: 'trim-marks',
    name: 'Create trim marks',
    description:
      'Cut marks outside the corners of the layers picked, or of everything drawn, as a path on top; Japanese marks doubled at the bleed.',
    on: 'photo',
    group: 'add',
    use: 'edit',
    applies: (photo) => photo.steps.some(drawsContent),
  },
  {
    id: 'fit-artboard',
    name: 'Fit artboard',
    description:
      'Fits a page round the art on it, or round the layers picked: Fit to Artwork Bounds and Fit to Selected Art.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
    applies: (photo) => artboardsOf(photo) !== null,
  },
  {
    id: 'remove-artboard',
    name: 'Remove artboard',
    description: 'Takes a page away; what is on the canvas stays.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
    applies: (photo) => artboardsOf(photo) !== null,
  },
  {
    id: 'layer-comps',
    name: 'Layer comps',
    description:
      'Versions of a design in one document: which layers show, where they are and how they look, by name, to switch between and save each as a file.',
    on: 'photo',
    group: 'versions',
    use: 'bar',
  },
  {
    id: 'variables',
    name: 'Variables',
    description:
      'Name what a layer can change from one version to the next: whether it shows, a text layer’s words, an image layer’s picture.',
    on: 'photo',
    group: 'versions',
    use: 'bar',
  },
  {
    id: 'data-sets',
    name: 'Many from a sheet',
    description:
      'The design once for each row of a spreadsheet: its columns go to layers’ words, pictures or whether they show, and each row is a file.',
    on: 'photo',
    group: 'versions',
    use: 'bar',
    // A photo alone has nothing its rows could change.
    applies: ({ steps, variables }) =>
      !!variables?.sets?.length ||
      steps.some(({ toolId }) => {
        const kind = layerKindOf(toolId);
        return !!kind && getLayerSpec(kind)?.content === true;
      }),
  },
  {
    id: 'guides',
    name: 'Guides',
    description:
      'Lines to line things up on and snap to: at a place, as columns and rows, or at a layer’s edges.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
  },
  {
    id: 'straighten',
    name: 'Straighten',
    description:
      'Draw along something that should be level (or upright) and the canvas turns so it is; the Ruler says the line’s length and angle.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
  },
  {
    id: 'count',
    name: 'Count',
    description:
      'Numbered marks over the picture, in groups with their own color, never drawn in it.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'color-samples',
    name: 'Color samples',
    description:
      'Places pinned on the photo whose color is read in numbers while values change, never drawn in it.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'scale-bar',
    name: 'Scale bar',
    description:
      'A bar on the photo that says how long a round length is for real, in the measured scale or the document’s unit.',
    on: 'photo',
    group: 'canvas',
    use: 'edit',
  },
  {
    id: 'slices',
    name: 'Slices',
    description:
      'Parts saved as files of their own: a box, or what a layer draws, from the finished picture or the layer alone, at the sizes and formats set (1x, 2x …).',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'swatches',
    name: 'Swatches',
    description:
      'Colors kept by name in the document, alone or in groups, from a file (.ase, .aco, CSS, HTML, SVG) too: put on layers, and those made to be followed change everything they are on.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'recolor',
    name: 'Recolor',
    description:
      'Each color the design uses changed into another wherever it is, or every hue turned and all of them made more or less vivid and light.',
    on: 'photo',
    group: 'adjust',
    use: 'bar',
    applies: (photo) => colorsUsed(photo).length > 0,
  },
  {
    id: 'color-guide',
    name: 'Color guide',
    description:
      'A color group of colors that go with one, by a harmony rule: analogous, monochromatic, triad, complementary, split complementary, square, compound or shades.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'brush-presets',
    name: 'Brush presets',
    description:
      'Brushes kept by name to paint with again: one defined from a layer or the selection as a sampled tip (Define Brush Preset), its settings changed, or deleted.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'custom-shapes',
    name: 'Custom shapes',
    description:
      'Outlines kept by name to draw again as a path, anywhere and at any size: defined from shapes and paths (Define Custom Shape), drawn with the Custom Shape tool, or deleted.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'libraries',
    name: 'Libraries',
    description:
      'Swatches and text and graphic styles kept on this device, saved from one photo and used in any other.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'font-files',
    name: 'Fonts',
    description:
      'Font files the photo holds (TTF, OTF, WOFF) for its text: any font you have, drawn, outlined and exported as the app’s own.',
    on: 'text',
    group: 'type',
    use: 'bar',
  },
  {
    id: 'capture-time',
    name: 'Edit capture time',
    description:
      'When photos were taken: the first set to a time and the others moved as much, all shifted for a time zone, or back to their files’.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'people',
    name: 'People',
    description:
      'Faces found in your photos on this device, named once and suggested in the others; find photos by who is in them.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'metadata-presets',
    name: 'Metadata presets',
    description:
      'What you often say about photos (creator, copyright, keywords, a caption) kept by name and said of many photos at once.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'keyword-list',
    name: 'Keyword list',
    description:
      'Keywords under others, with synonyms; finding one finds the photos tagged with what is under it, and exports say the parents too, unless a keyword is private.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'assisted-culling',
    name: 'Assisted culling',
    description:
      'Finds the photos to set aside, as Lightroom’s assisted culling does: closed eyes and soft focus, read on this device, flagged as rejects if you like.',
    on: 'photo',
    group: 'library',
    use: 'bar',
  },
  {
    id: 'actions',
    name: 'Actions',
    description:
      'Edits recorded by name, as they are made or from the last undo steps, and played again on this photo or on many, open or in Recent (Batch).',
    on: 'photo',
    group: 'automate',
    use: 'bar',
  },
  {
    id: 'grid',
    name: 'Grid',
    description: 'A grid over the canvas to line things up on and snap to.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'perspective-grid',
    name: 'Perspective grid',
    description:
      'One-, two- or three-point perspective to draw on: what goes on its planes is drawn in perspective.',
    on: 'photo',
    group: 'canvas',
    use: 'stage',
  },
  {
    id: 'document-settings',
    name: 'Units and resolution',
    description:
      'What the canvas is measured in, the pixels an inch for print and exported files, the bleed past where it is cut, and snapping.',
    on: 'photo',
    group: 'canvas',
    use: 'bar',
  },
  {
    id: 'select-rect',
    name: 'Rectangle selection',
    description: 'Selects a box of the photo.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'select-ellipse',
    name: 'Ellipse selection',
    description: 'Selects an oval of the photo.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'select-lasso',
    name: 'Lasso',
    description: 'Selects what is drawn around.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'magnetic-lasso',
    name: 'Magnetic lasso',
    description: 'Selects along the edges near the points clicked around it.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'quick-selection',
    name: 'Quick selection',
    description: 'Selects what a brush is rubbed over, out to its edges.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'select-subject',
    name: 'Select subject',
    description: 'Selects the person or thing the photo is of.',
    on: 'photo',
    group: 'select',
    use: 'edit',
  },
  {
    id: 'select-sky',
    name: 'Select sky',
    description: 'Selects the sky, as a model on the device finds it.',
    on: 'photo',
    group: 'select',
    use: 'edit',
  },
  {
    id: 'select-people',
    name: 'Select people',
    description:
      'Selects everyone or one person, whole or in parts: face and body skin, hair, clothes, brows, eyes, lips, teeth.',
    on: 'photo',
    group: 'select',
    use: 'bar',
  },
  {
    id: 'select-object',
    name: 'Select object',
    description: 'Selects the thing in a box drawn round it, or brushed over.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'select-named',
    name: 'Find by name',
    description:
      'Selects things by what they are called, in Korean or English: every chair, a red umbrella. Each can be left out or put back.',
    on: 'photo',
    group: 'select',
    use: 'bar',
  },
  {
    id: 'depth-range',
    name: 'Depth range',
    description: 'Selects what lies between two depths, from near to far.',
    on: 'photo',
    group: 'select',
    use: 'bar',
  },
  {
    id: 'select-focus',
    name: 'Select in focus',
    description:
      'Selects what is sharp, more or less of it: Photoshop’s Focus Area.',
    on: 'photo',
    group: 'select',
    use: 'edit',
  },
  {
    id: 'select-color',
    name: 'Select color',
    description: 'Selects what has the color of the point picked.',
    on: 'photo',
    group: 'select',
    use: 'stage',
  },
  {
    id: 'select-all',
    name: 'Select all',
    description: 'Selects the whole photo.',
    on: 'photo',
    group: 'select',
    use: 'edit',
  },
  {
    id: 'saved-selections',
    name: 'Saved selections',
    description:
      'Selections kept by name, to select again or add to, take from or cross with what is selected; those the photo’s light makes; two of them mixed.',
    on: 'photo',
    group: 'select',
    use: 'bar',
  },
  // A picture placed on the photo.
  {
    id: 'perspective',
    name: 'Perspective',
    description: 'Moves the picture’s corners on their own.',
    on: 'picture',
    group: 'reshape',
    use: 'stage',
    applies: (photo, { picture }) => !!picture && isBendable(photo, picture),
  },
  {
    id: 'warp',
    name: 'Warp',
    description: 'Bends the picture with a mesh, or a style (arc, flag …).',
    on: 'picture',
    group: 'reshape',
    use: 'stage',
    applies: (photo, { picture }) => !!picture && isBendable(photo, picture),
  },
  {
    id: 'linked-copy',
    name: 'Linked copy',
    description:
      'A copy that follows it: change the original and every linked copy changes, each with its own place, size and colors.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      !!layer &&
      holdsContent(photo, layer) &&
      stepOf(photo, layer.stepId)?.toolId !== INSTANCE_TOOL,
  },
  {
    id: 'repeat-layer',
    name: 'Repeat',
    description:
      'What is on it drawn again around a circle, in a grid or mirrored, following it as it changes.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      !!layer &&
      holdsContent(photo, layer) &&
      !!boardOf(photo, stepOf(photo, layer.stepId)) &&
      !repeatOn(photo, layer.stepId),
  },
  {
    id: 'symbol-overrides',
    name: 'Dynamic symbol',
    description:
      'Recolors parts of what an instance draws (fill, stroke, opacity, look) in that instance alone; the rest follows the original.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      photo.steps.some(
        (step) => step.id === layer?.stepId && step.toolId === INSTANCE_TOOL,
      ),
  },
  {
    id: 'replace-contents',
    name: 'Replace contents',
    description:
      'A smart object, or Pixels, shows another picture instead, its transform, mask and style kept.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      !!layer &&
      photo.steps.some(
        (step) =>
          (step.id === layer.stepId && step.toolId === BITMAP_TOOL) ||
          (layer.groupId !== undefined &&
            step.groupId === layer.groupId &&
            step.toolId === BOARD_TOOL),
      ),
  },
  {
    id: 'break-instance',
    name: 'Break link',
    description:
      'An instance into a copy of what it draws, which no longer follows the original.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      photo.steps.some(
        (step) => step.id === layer?.stepId && step.toolId === INSTANCE_TOOL,
      ),
  },
  {
    id: 'nine-slice',
    name: '9-slice scaling',
    description:
      'Guides that keep an instance’s corners their size when it is scaled: the edges stretch one way and the middle both.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      photo.steps.some(
        (step) => step.id === layer?.stepId && step.toolId === INSTANCE_TOOL,
      ),
  },

  {
    id: 'straighten-warp',
    name: 'Straighten planes',
    description:
      'Stands a perspective warp’s near upright edges straight, or lays its near level ones level, corners the planes share moving as one.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      stepOf(photo, layer?.stepId)?.toolId === 'layer:perspective-warp',
  },
  {
    id: 'text-wrap',
    name: 'Text wrap',
    description: 'Text in a box flows around it, an offset off, or inside it.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) => {
      const kind = layerKindOf(stepOf(photo, layer?.stepId)?.toolId ?? '');
      const spec = kind ? getLayerSpec(kind) : undefined;
      // Round what nothing flows by, nothing would be seen.
      return (
        !!spec &&
        isWrapping(spec) &&
        photo.steps.some(
          ({ id, toolId }) =>
            id !== layer?.stepId &&
            toolId === TEXT_TOOL &&
            textBoxes(photo, id).length > 0,
        )
      );
    },
  },
  {
    id: 'live-paint-bucket',
    name: 'Live paint bucket',
    description:
      'Fills a face of the live paint where it is clicked, or strokes or hides an edge there.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
    applies: (photo, { layer }) =>
      isLivePaintStep(stepOf(photo, layer?.stepId)),
  },
  {
    id: 'live-paint-gaps',
    name: 'Gap options',
    description:
      'How far apart the ends of its paths may be and still close a face off.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, { layer }) =>
      isLivePaintStep(stepOf(photo, layer?.stepId)),
  },
  {
    id: 'expand-live-paint',
    name: 'Expand live paint',
    description: 'Each painted face and stroked edge as a plain path.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      isLivePaintStep(stepOf(photo, layer?.stepId)),
  },
  {
    id: 'release-compound-path',
    name: 'Release compound path',
    description: 'Each of the path’s parts as a path of its own, filled again.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      (pathStepOf(photo, layer?.stepId ?? '')?.path.length ?? 0) > 1,
  },
  {
    id: 'release-live-paint',
    name: 'Release live paint',
    description:
      'Its paths back as paths of their own, outlined and not filled.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      isLivePaintStep(stepOf(photo, layer?.stepId)),
  },
  // Text.
  {
    id: 'text-to-shapes',
    name: 'Convert to shapes',
    description: 'The letters as a filled path, in the same place.',
    on: 'text',
    group: 'type',
    use: 'edit',
    applies: (photo, { text }) => {
      const props = text ? textStepProps(photo, text) : null;
      return !!props && isOutlinable(props);
    },
  },
  {
    id: 'text-on-path',
    name: 'Text on path',
    description: 'The text runs along a path or shape, which it takes in.',
    on: 'text',
    group: 'type',
    use: 'edit',
    applies: (photo, { text }) =>
      !!text &&
      photo.steps.some(
        (step) => step.id !== text && !!outlineOf(step, UNIT_FRAME),
      ),
  },
  {
    id: 'area-type',
    name: 'Text in a shape',
    description:
      'The text wraps inside a shape or closed path, which it takes in.',
    on: 'text',
    group: 'type',
    use: 'edit',
    applies: (photo, { text }) =>
      !!text &&
      photo.steps.some(
        (step) => step.id !== text && !!outlineOf(step, UNIT_FRAME),
      ),
  },
  {
    id: 'area-type-options',
    name: 'Area type options',
    description:
      'The text’s box cut into rows and columns with a gutter between, inset from its edges, its lines flowing down each column or across each row, set from each box’s top, middle or bottom or spread to fill it, the first baseline where it should be, as Illustrator’s Area Type Options.',
    on: 'text',
    group: 'type',
    use: 'bar',
  },
  {
    id: 'thread-text',
    name: 'Threaded text',
    description:
      'The text runs on into another box when its own is full, or back to one box.',
    on: 'text',
    group: 'type',
    use: 'edit',
  },
  // A shape or path.
  {
    id: 'to-path',
    name: 'Convert to path',
    description: 'The shape as a path whose points can be moved.',
    on: 'shape',
    group: 'path',
    use: 'edit',
    applies: (photo, { shape }) => isShapeStep(stepOf(photo, shape)),
  },
  {
    id: 'stroke-path',
    name: 'Stroke path',
    description:
      'Draws the brush along its outline, as strokes on a paint layer that stay strokes; it can fade in and out as a pen pressed.',
    on: 'shape',
    group: 'path',
    use: 'edit',
  },
  {
    id: 'edit-points',
    name: 'Edit points',
    description: 'Adds, moves, removes and joins the path’s points.',
    on: 'shape',
    group: 'path',
    use: 'stage',
    applies: (photo, { shape }) => !!shape && !!pathStepOf(photo, shape),
  },
  {
    id: 'outline-stroke',
    name: 'Outline stroke',
    description: 'The outline as a filled shape of its own.',
    on: 'shape',
    group: 'path',
    use: 'edit',
    applies: (photo, { shape }) => isStrokedStep(stepOf(photo, shape)),
  },
  {
    id: 'offset-path',
    name: 'Offset path',
    description: 'A copy grown or shrunk all round, under it.',
    on: 'shape',
    group: 'path',
    use: 'bar',
  },
  {
    id: 'simplify-path',
    name: 'Simplify',
    description: 'The same line with fewer points.',
    on: 'shape',
    group: 'path',
    use: 'bar',
  },
  {
    id: 'smooth-path',
    name: 'Smooth',
    description: 'Every point smooth, the line flowing through them.',
    on: 'shape',
    group: 'path',
    use: 'edit',
  },
  {
    id: 'add-anchor-points',
    name: 'Add anchor points',
    description: 'A point in the middle of every segment, the line as it was.',
    on: 'shape',
    group: 'path',
    use: 'edit',
  },
  {
    id: 'average-points',
    name: 'Average',
    description:
      'Points of one path or several moved to one height, one place across, or one point.',
    on: 'shape',
    group: 'path',
    use: 'bar',
  },
  {
    id: 'split-into-grid',
    name: 'Split into grid',
    description:
      'Rows and columns of rectangles filling where it is, a gutter apart, painted as it was; guides at their edges if wanted.',
    on: 'shape',
    group: 'path',
    use: 'bar',
  },
  {
    id: 'divide-objects-below',
    name: 'Divide objects below',
    description:
      'Cuts the filled shapes under it into the part inside it and the part outside, and goes.',
    on: 'shape',
    group: 'path',
    use: 'edit',
  },
  {
    id: 'installed-fonts',
    name: 'Installed fonts',
    description:
      'Sets the text in a font installed on this device, as Photoshop’s font menu does: only its name is kept, and a device without it draws a stand-in.',
    on: 'text',
    group: 'type',
    use: 'bar',
  },
  {
    id: 'variable-font',
    name: 'Variable font',
    description:
      'Sets a variable font’s axes on the text or some of its letters, as Photoshop’s and Illustrator’s sliders do: weight, width, slant, optical size and the font’s own, in a font file or an installed font that varies.',
    on: 'text',
    group: 'type',
    use: 'bar',
  },
  {
    id: 'tab-stops',
    name: 'Tab stops',
    description:
      'Where a tab in the text takes the letters after it, as Illustrator’s Tabs panel: left, center, right and decimal stops, and a leader filling the room before one, on the text or some of its paragraphs.',
    on: 'text',
    group: 'type',
    use: 'bar',
  },
  {
    id: 'touch-type',
    name: 'Touch Type',
    description:
      'Moves, scales or turns one letter as if it were a shape, the letters after it staying where they are; the text stays text.',
    on: 'text',
    group: 'type',
    use: 'stage',
  },
  {
    id: 'text-effects',
    name: 'Effects',
    description:
      'Live effects on the letters’ outline: offset, roughen, zig zag, pucker and bloat, twist, tweak, free distort, round corners, scribble, convert to shape, transform with copies. The text stays text.',
    on: 'text',
    group: 'type',
    use: 'bar',
    applies: (photo, { text }) => takesEffects(stepOf(photo, text)),
  },
  {
    id: 'live-effects',
    name: 'Effects',
    description:
      'Live effects on the outline: offset, roughen, zig zag, pucker and bloat, twist, tweak, free distort, round corners, scribble, convert to shape, transform with copies.',
    on: 'shape',
    group: 'path',
    use: 'bar',
    applies: (photo, { shape }) => takesEffects(stepOf(photo, shape)),
  },
  {
    id: 'expand-appearance',
    name: 'Expand appearance',
    description:
      'Its live effects, envelope, brush and 3D faces as plain paths.',
    on: 'shape',
    group: 'path',
    use: 'edit',
    applies: (photo, { shape }) =>
      hasLiveOutline(stepOf(photo, shape)) ||
      isBrushed(stepOf(photo, shape)) ||
      isBanded(stepOf(photo, shape)) ||
      isThreeD(stepOf(photo, shape)?.values ?? {}),
  },
  {
    id: 'create-gradient-mesh',
    name: 'Create gradient mesh',
    description:
      'A mesh of its color over it, clipped by it: points to color and move, the colors flowing between them.',
    on: 'shape',
    group: 'path',
    use: 'edit',
  },
  // A layer.
  {
    id: 'merge-down',
    name: 'Merge down',
    description: 'The layer and the one under it, as one layer of pixels.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, targets) =>
      canBake(photo, { kind: 'merge', ids: [wholeLayerId(targets)] }),
  },
  {
    id: 'rasterize',
    name: 'Rasterize',
    description: 'The layer as pixels, in its place.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, targets) =>
      canBake(photo, { kind: 'rasterize', id: layerId(targets) }),
  },
  {
    id: 'three-d',
    name: '3D and materials',
    description:
      'Makes a shape or path a 3D object: a plane turned in space, extruded, revolved or inflated, in perspective, lit by one light; its fill is the material, and another layer can be mapped on its front.',
    on: 'shape',
    group: 'path',
    use: 'bar',
  },
  {
    id: 'video-clip',
    name: 'Video clip',
    description:
      'Makes the layer a clip on the video timeline: when it starts and ends, and how it fades in and out.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
  },
  {
    id: 'clip-speed',
    name: 'Clip speed',
    description:
      'Plays a video clip faster or slower; its clip on the timeline grows or shrinks to play it whole.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: playsFile,
  },
  {
    id: 'clip-sound',
    name: 'Clip sound',
    description:
      'How loud a video or sound clip is, and whether voices stay as high as they were when it plays faster or slower.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: playsFile,
  },
  {
    id: 'detach-sound',
    name: 'Detach the sound',
    description:
      'Puts a video’s own sound on the timeline by itself, to be moved, cut and set apart from its picture.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, { layer }) =>
      !!layer && detachSound(photo, layer.id) !== null,
  },
  {
    id: 'split-clip',
    name: 'Split clip',
    description:
      'Cuts clips in two at a moment of the timeline; nothing looks or sounds otherwise until one part is changed.',
    on: 'photo',
    group: 'export',
    use: 'bar',
    applies: (photo) => mediaClips(photo).length > 0,
  },
  {
    id: 'close-gaps',
    name: 'Remove the gaps',
    description:
      'Closes the gaps between the clips of the timeline, what is laid over them going along.',
    on: 'photo',
    group: 'export',
    use: 'bar',
    applies: (photo) => clipGaps(photo).length > 0,
  },
  {
    id: 'transition',
    name: 'Transition',
    description:
      'Fades a clip in or out (to what is under it, or with black, white or a color), or cross fades it with the clip next to it.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
  },
  {
    id: 'keyframe',
    name: 'Keyframe',
    description:
      'Keys the layer’s place, scale, turn or opacity at a moment of the video; between keys it goes smoothly, straight or holds.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
  },
  {
    id: 'motion',
    name: 'Motion',
    description:
      'Pans, zooms or turns the layer over its clip, as Photoshop’s motion presets.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
  },
  {
    id: 'pan-and-zoom',
    name: 'Pan & Zoom',
    description:
      'Pans, zooms or turns the whole picture over the video, and fades it from and to a color.',
    on: 'photo',
    group: 'export',
    use: 'bar',
  },
  {
    id: 'vector-puppet-warp',
    name: 'Puppet warp on shapes',
    description:
      'Pins on shapes and paths, some moved, bend them as one, as Illustrator’s Puppet Warp; they stay vector and the pins stay to move again.',
    on: 'shape',
    group: 'path',
    use: 'stage',
    applies: (photo, { shape }) => takesPins(stepOf(photo, shape)),
  },
  {
    id: 'envelope-distort',
    name: 'Envelope distort',
    description:
      'Bends a shape, path or text as a whole, by a style or a mesh; it stays editable.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
    applies: (photo, { layer }) =>
      !!layer && takesEnvelope(stepOf(photo, layer.stepId)),
  },
  {
    id: 'appearance',
    name: 'Appearance',
    description:
      'More fills and outlines on a shape or text, each with its own paint, opacity and blend mode.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, { layer }) =>
      !!layer && takesAppearance(stepOf(photo, layer.stepId)),
  },
  {
    id: 'clip',
    name: 'Clipping mask',
    description: 'Shows the layer only where another layer draws.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, targets) => onlyBelow(photo, layerId(targets)) !== null,
  },
  {
    id: 'opacity-mask',
    name: 'Opacity mask',
    description:
      'Shows the layer as much as another layer is light: white shows it, black hides it.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, targets) =>
      onlyBelow(photo, layerId(targets))?.how === 'inside',
  },
  {
    id: 'select-same',
    name: 'Select same',
    description:
      'Picks everything like this one: its fill, stroke, opacity, font or kind, or the same shape at any size (Global Edit).',
    on: 'layer',
    group: 'layer',
    use: 'bar',
  },
  {
    id: 'frame',
    name: 'Frame',
    description:
      'A shape, path or text as a frame an open photo fills; on a frame, another photo in it.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      !!layer && (!!frameOf(photo, layer.id) || canFrame(photo, layer.stepId)),
  },
  {
    id: 'decontaminate',
    name: 'Decontaminate colors',
    description:
      'Along the layer’s mask’s soft edge, takes the colors from those fully inside: a cut-out keeps no halo of its old background.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, { layer }) => !!layer && !!maskedStepOf(photo, layer),
  },
  {
    id: 'mockup',
    name: 'Mockup',
    description:
      'Lays art on something in the photo (a cup, a box, a sign, a shirt), taking its shading and bending with its folds; it slides over it and stays editable.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
    applies: (photo, targets) => !!photo.groups[wholeLayerId(targets)]?.board,
  },
  {
    id: 'pass-through',
    name: 'Pass through',
    description:
      'Lets the blend modes and adjustments on a layer reach what is under it, as if they were not on a layer.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, targets) => {
      const group = photo.groups[wholeLayerId(targets)];
      return !!group?.board && !group.adjusts;
    },
  },
  {
    id: 'release-clip',
    name: 'Release clipping mask',
    description: 'Shows the layer everywhere again.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, targets) => clippedIds(photo, targets).length > 0,
  },
  {
    id: 'flip',
    name: 'Flip',
    description: 'Mirrors it, across or up and down.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: placed,
  },
  {
    id: 'transform-again',
    name: 'Transform again',
    description:
      'Moves, scales, turns or mirrors it as the last such change did, or a copy of it.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: placed,
  },
  {
    id: 'skew',
    name: 'Skew',
    description: 'Slants it sideways or up and down.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: placed,
  },
  {
    id: 'live-mask',
    name: 'Live mask',
    description:
      'Shows it only in parts worked out from the picture, as Lightroom’s masks: brush, linear and radial gradients, color and tone ranges, the subject, added, taken away or intersected; its edge refined, in one box only if you like.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
    applies: (photo, { layer }) =>
      !!layer && maskStepOf(photo, layer.id) !== null,
  },
  {
    id: 'attach-to-perspective',
    name: 'Attach to perspective',
    description:
      'Puts it on a plane of the perspective grid, or takes it off; it stays editable.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
    applies: (photo, targets) =>
      !!photo.layout?.perspective && placed(photo, targets),
  },
  {
    id: 'make-pattern',
    name: 'Make pattern',
    description:
      'A pattern swatch made of the chosen artwork, which stays as it is; or that pattern, or a picture, put on shapes and paths as their fill, tiled as a grid, bricks or hexes.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
  },
  {
    id: 'global-light',
    name: 'Global light',
    description:
      'Where the light comes from for every layer effect set to use it: drop and inner shadows, bevels.',
    on: 'photo',
    group: 'effects',
    use: 'bar',
    applies: (photo) => photo.steps.some(usesGlobalLight),
  },
  {
    id: 'graphic-style',
    name: 'Graphic style',
    description:
      'Keeps its look by name, or puts a kept look on it; what follows a look changes when the look is redefined.',
    on: 'layer',
    group: 'layer',
    use: 'bar',
    applies: (photo, targets) =>
      placedIds(targets).some((id) => takesGraphicStyle(photo, id)),
  },
  // The selected area.
  {
    id: 'fill-area',
    name: 'Fill',
    description:
      'A color or a pattern where the selection is, with a mode and opacity, on a new layer.',
    on: 'area',
    group: 'area',
    use: 'bar',
  },
  {
    id: 'stroke-area',
    name: 'Stroke',
    description:
      'A line of a color along the selection’s edge, inside, centered or outside, on a new layer.',
    on: 'area',
    group: 'area',
    use: 'bar',
  },
  {
    id: 'path-from-area',
    name: 'As path',
    description:
      'The selection’s edge as a path of few points, to edit, fill or draw along, on a new layer.',
    on: 'area',
    group: 'area',
    use: 'bar',
  },
  {
    id: 'heal-blemishes',
    name: 'Heal blemishes',
    description:
      'Finds pimples and sores on the skin of faces and heals them together. Moles and freckles are found too, and stay unless they are pressed.',
    on: 'photo',
    group: 'retouch',
    use: 'stage',
  },
  {
    id: 'heal-dust',
    name: 'Heal dust',
    description:
      'Finds the dust that lay on the camera’s sensor, soft round specks in a sky or on a wall, and heals it together. Pasted on other photos, it is looked for in each.',
    on: 'photo',
    group: 'retouch',
    use: 'stage',
  },
  {
    id: 'open-eyes',
    name: 'Open closed eyes',
    description:
      'Someone blinked: their open eyes from another photo of them, picked by the person and met with the skin round them. Only the eyes change.',
    on: 'photo',
    group: 'retouch',
    use: 'stage',
  },
  {
    id: 'photo-text',
    name: 'Edit text in photo',
    description:
      'Reads the text in the photo, takes a line away and puts it there again as text to edit, in the font most like it.',
    on: 'photo',
    group: 'words',
    use: 'stage',
  },
  {
    id: 'visualize-spots',
    name: 'Visualize spots',
    description:
      'Shows dust and specks in the even parts of the photo, and where they are, to heal.',
    on: 'photo',
    group: 'retouch',
    use: 'stage',
  },
  {
    id: 'history-brush',
    name: 'History brush',
    description:
      'Paints back the picture as it was in a snapshot, or as the photo was opened, on a layer of its own.',
    on: 'photo',
    group: 'retouch',
    use: 'brush',
  },
  {
    id: 'pattern-brush',
    name: 'Pattern brush',
    description:
      'Paints a pattern where a brush goes (Pattern Stamp): strokes apart meet in one pattern, whose kind, color and size change after.',
    on: 'photo',
    group: 'retouch',
    use: 'brush',
  },
  {
    id: 'retouch-area',
    name: 'Content-aware fill or move',
    description:
      'Removes what is selected, filling it from around, or patches, moves or copies it, matched to where it lands.',
    on: 'area',
    group: 'area',
    use: 'bar',
  },
  {
    id: 'delete-area',
    name: 'Erase selection',
    description:
      'Takes what is selected away: off the photo, filled from around it; off a layer, hidden by its mask.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  {
    id: 'mask-from-area',
    name: 'Mask from selection',
    description: 'The selected layer shows only in the selection.',
    on: 'area',
    group: 'area',
    use: 'edit',
    applies: (photo, { layer }) => !!layer && !!maskIdOf(photo, layer),
  },
  {
    id: 'copy-area',
    name: 'Copy to a layer',
    description: 'What shows in the selection, on a new layer.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  {
    id: 'feather-area',
    name: 'Feather',
    description: 'Softens the selection’s edge.',
    on: 'area',
    group: 'area',
    use: 'bar',
  },
  {
    id: 'transform-selection',
    name: 'Transform selection',
    description:
      'Moves, scales, turns or slants the selection’s edge, not what is in it.',
    on: 'area',
    group: 'area',
    use: 'stage',
  },
  {
    id: 'modify-selection',
    name: 'Border and like colors',
    description:
      'The selection made a band along its edge, or grown to the colors like it: those joined to it, or all of the photo.',
    on: 'area',
    group: 'area',
    use: 'bar',
  },
  {
    id: 'save-selection',
    name: 'Save selection',
    description: 'Keeps what is selected by name, to select it again.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  {
    id: 'invert-area',
    name: 'Invert selection',
    description: 'Selects everything but what is selected.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  {
    id: 'crop-to-selection',
    name: 'Crop to selection',
    description:
      'Cuts the canvas to the box round the selection; the layers stay on their pixels.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  {
    id: 'deselect',
    name: 'Deselect',
    description: 'Selects nothing.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  {
    id: 'record-measurements',
    name: 'Record measurements',
    description:
      'The selection’s area, perimeter, circularity, size and gray values, in the document’s units.',
    on: 'area',
    group: 'area',
    use: 'edit',
  },
  // Several things picked together.
  {
    id: 'align',
    name: 'Align',
    description:
      'Lines them up by an edge or their middles, to each other, the canvas or a key one; spaces them evenly or exactly.',
    on: 'several',
    group: 'arrange',
    use: 'bar',
  },
  {
    id: 'transform-each',
    name: 'Transform each',
    description:
      'Scales, moves, turns or mirrors each about its own point, by set or random amounts.',
    on: 'several',
    group: 'arrange',
    use: 'bar',
  },
  {
    id: 'arrange',
    name: 'Arrange',
    description: 'Lays them out in a grid, a row, a column or a circle.',
    on: 'several',
    group: 'arrange',
    use: 'bar',
  },
  {
    id: 'objects-on-path',
    name: 'Objects on path',
    description:
      'Spreads them evenly along a path and keeps them there as it or they change, turned with it if asked.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
  },
  {
    id: 'combine',
    name: 'Combine shapes',
    description:
      'Unites, subtracts, intersects or excludes the shapes; divides, trims, merges or crops them.',
    on: 'several',
    group: 'arrange',
    use: 'bar',
    applies: (photo, { things = [] }) =>
      things.filter((id) => isCombinable(stepOf(photo, id))).length >= 2,
  },
  {
    id: 'symbolism',
    name: 'Symbolism tools',
    description:
      'Shifts, scrunches, sizes, spins, stains, screens or removes the copies of a symbol set under a stroke.',
    on: 'layer',
    group: 'layer',
    use: 'brush',
    applies: (photo, { layer }) =>
      stepOf(photo, layer?.stepId ?? '')?.toolId === SYMBOLS_TOOL,
  },
  {
    id: 'make-with-top-object',
    name: 'Make with top object',
    description:
      'Bends the shapes and paths under the top one into its outline, together; they stay editable.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (photo, { several = [] }) =>
      makeWithTopObject(photo, several) !== null,
  },
  {
    id: 'live-blend',
    name: 'Blend',
    description:
      'Steps between two shapes, paths or texts, made again whenever either changes: smooth color, a number of steps or one every so far, along a straight way or a path.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (_photo, { several = [] }) => several.length === 2,
  },
  {
    id: 'make-live-paint',
    name: 'Make live paint',
    description:
      'The shapes and paths as one live paint: faces wherever they close a region off, each filled on its own, and edges between their crossings, each stroked on its own.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (photo, { things = [] }) =>
      things.some((id) => {
        const step = stepOf(photo, id);
        return (
          !!step && (!!outlineOf(step, UNIT_FRAME) || isLivePaintStep(step))
        );
      }),
  },
  {
    id: 'auto-align-layers',
    name: 'Auto-align layers',
    description:
      'Pictures of one scene moved and bent onto one of them by what they show.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (photo, { things = [] }) =>
      things.filter((id) => isBendable(photo, id)).length > 1,
  },
  {
    id: 'auto-blend-layers',
    name: 'Auto-blend layers',
    description:
      'Each picture masked so every part shows from the one sharpest there, or, for a panorama, furthest inside.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (photo, { things = [] }) =>
      things.filter((id) => isBendable(photo, id)).length > 1,
  },
  {
    id: 'compound-path',
    name: 'Make compound path',
    description:
      'The filled shapes and paths as one path of all their outlines, in the bottom one’s look, holes where they overlap.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (photo, { things = [] }) =>
      things.filter((id) => isCombinable(stepOf(photo, id))).length > 1,
  },
  {
    id: 'merge',
    name: 'Merge layers',
    description: 'Them all as one layer of pixels.',
    on: 'several',
    group: 'arrange',
    use: 'edit',
    applies: (photo, { several = [] }) =>
      canBake(photo, { kind: 'merge', ids: [...several] }),
  },
  {
    id: 'fit-background',
    name: 'Fit to the background',
    description:
      'Makes a picture put on the photo belong there: its colors, light and grain as what is behind it, and that light round its edge; its focus and a shadow on the ground too, when asked.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      !!layer && fitLayerOf(photo, layer.groupId ?? layer.id) !== null,
  },
  {
    id: 'real-size',
    name: 'Real size',
    description:
      'How tall a picture put on the photo stands on its ground, in meters, and as tall as it is said to be: by the photo’s horizon, found or put by hand.',
    on: 'layer',
    group: 'layer',
    use: 'edit',
    applies: (photo, { layer }) =>
      !!layer && fitLayerOf(photo, layer.groupId ?? layer.id) !== null,
  },
  {
    id: 'sky-replacement',
    name: 'Sky replacement',
    description:
      'Another photo’s sky in place of this one’s, its horizon on this one’s: to move, size and mirror, its edge moved and softened, and the rest lit as it would be under it.',
    on: 'photo',
    group: 'adjust',
    use: 'bar',
  },
  // Several open photos.
  {
    id: 'copy-to-all',
    name: 'Use these layers on all photos',
    description: 'Gives the other open photos a copy of this photo’s layers.',
    on: 'photos',
    group: 'photos',
    use: 'edit',
  },
  {
    id: 'develop-presets',
    name: 'Develop presets',
    description:
      'Chosen parts of a photo’s settings kept on this device by name, put on other photos, open or in Recent, as much as asked (Amount). Local adjustments find their sky or subject again on each photo.',
    on: 'photos',
    group: 'photos',
    use: 'edit',
  },
  {
    id: 'sync-settings',
    name: 'Sync settings',
    description:
      'Gives other open photos chosen parts of this photo’s settings, such as white balance and tone.',
    on: 'photos',
    group: 'photos',
    use: 'edit',
  },
  {
    id: 'match-exposure',
    name: 'Match total exposures',
    description:
      'Sets the other photos’ exposure so each comes out as bright as this one.',
    on: 'photos',
    group: 'photos',
    use: 'edit',
  },
  {
    id: 'camera-raw',
    name: 'Camera RAW',
    description:
      'A RAW photo developed again from its camera data: exposure, highlights and white balance with the light the sensor saw, so what was too bright comes back.',
    on: 'photo',
    group: 'adjust',
    use: 'bar',
  },
  {
    id: 'auto-settings',
    name: 'Auto',
    description:
      'White balance and tone set from what the photo shows, as Lightroom’s Auto: each a slider to change by hand. On several photos, each measured on its own.',
    on: 'photo',
    group: 'adjust',
    use: 'bar',
  },
  {
    id: 'pick-white-balance',
    name: 'White balance dropper',
    description:
      'A place that should be gray made gray: the photo’s temperature and tint set from the color there, a RAW’s from its camera data.',
    on: 'photo',
    group: 'adjust',
    use: 'stage',
  },
  {
    id: 'focus-blur',
    name: 'Pick focus',
    description:
      'What a blur by depth keeps in focus, set where the photo is pressed, from a box drawn on it, or on what is nearest toward the middle.',
    on: 'layer',
    group: 'layer',
    use: 'stage',
    applies: (photo, { layer }) =>
      photo.steps.some(
        (step) => step.id === layer?.stepId && isDepthBlur(step),
      ),
  },
  {
    id: 'lens-profile',
    name: 'Lens profile',
    description:
      'Undoes what the photo’s lens did (distortion, color fringes, vignetting) from its measured profile, as Lightroom’s Enable Profile Corrections: the lens its file names, or one chosen; how much of each a slider.',
    on: 'photo',
    group: 'adjust',
    use: 'bar',
  },
  {
    id: 'white-paper',
    name: 'White paper',
    description:
      'Evens the darkness and the color the lens and the sensor made toward the edges, by a photo of plain white paper taken with the same lens, as Lightroom’s Flat-Field Correction.',
    on: 'photo',
    group: 'adjust',
    use: 'bar',
  },
  {
    id: 'auto-sync',
    name: 'Auto sync',
    description:
      'While on, each change to this photo’s settings is made on the chosen other photos too.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'export-photos',
    name: 'Export with settings',
    description:
      'Chosen photos as files made the same way: size, sharpening, a watermark, file names and metadata, or a preset.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'export-all',
    name: 'Export all',
    description: 'Every open photo’s file, in one ZIP.',
    on: 'photos',
    group: 'photos',
    use: 'edit',
  },
  {
    id: 'print',
    name: 'Print',
    description:
      'Chosen photos laid out on pages, a grid or a picture package, with borders, captions and cut guides: one PDF or a JPEG a page.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'book',
    name: 'Book',
    description:
      'Chosen photos laid out as a book: a cover with a title, page layouts in turn, captions and page numbers; one PDF or a JPEG a page.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'web-gallery',
    name: 'Web gallery',
    description:
      'Chosen photos as a site of plain files: a grid of thumbnails and a page a photo, with captions; one ZIP to open or put on a web host.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'before-after',
    name: 'Before and after',
    description:
      'A photo as it was opened and as it is now in one picture: beside each other, stacked, or parted by a line, with words on each.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'slideshow',
    name: 'Slideshow',
    description:
      'Chosen photos a slide each, fitted or filling, with words, title slides and fades: a video, or a PDF a page a slide.',
    on: 'photos',
    group: 'photos',
    use: 'bar',
  },
  {
    id: 'work-video',
    name: 'Video of the work',
    description:
      'How the photo was made, as a video as long as asked: every edit its history has, strokes as they were drawn and moves as they went, of all of it or closer to each edit.',
    on: 'photo',
    group: 'export',
    use: 'bar',
  },
];

/** Every feature: the engine's layers, then the edits. */
export const FEATURES: readonly Feature[] = [
  ...Object.keys(layerSpecs).flatMap((kind) => layerFeature(kind) ?? []),
  ...EDITS,
];

export const getFeature = (id: string): Feature | undefined =>
  FEATURES.find((feature) => feature.id === id);

/** What its features take of the editor: the steps picked together, how many photos are open, which of them can be see-through. */
export type FeatureContext = {
  picked?: readonly string[];
  photos?: number;
  clear?: FeatureTargets['clear'];
};

/**
 * What a photo holds to work on: what is selected (a thing, a layer; one
 * that holds a single thing is that thing, picked on the photo or as its
 * layer), its selected area, the steps picked together (`picked`, kept by
 * the editor) and how many photos are open.
 */
export function featureTargets(
  photo: PhotoDocument,
  { picked = [], photos = 1, clear }: FeatureContext = {},
): FeatureTargets {
  const targets: FeatureTargets = clear ? { clear } : {};
  const step = selectedThing(photo);
  const kind = step ? layerKindOf(step.toolId) : null;
  if (step?.toolId === BOARD_TOOL && step.groupId) {
    const { id, groupId } = step;
    targets.layer = { id: groupId, stepId: id, groupId };
  } else if (step && kind) {
    const { id } = step;
    const board = boardOf(photo, step)?.id;
    const alone = !!board && onlyThingOn(photo, board)?.id === id;
    targets.layer = { id, stepId: id, ...(alone ? { groupId: board } : {}) };
    if (kind === 'text') targets.text = id;
    else if (isShapeStep(step) || kind === 'path') targets.shape = id;
    else if (layerIs(kind, 'picture')) targets.picture = id;
  }
  if (photo.area) targets.area = true;
  const known = picked.filter((id) => stepOf(photo, id));
  if (known.length >= 2) {
    targets.several = known;
    targets.things = onlyThings(photo, known);
  }
  if (photos >= 2) targets.photos = photos;
  return targets;
}

const present = (on: FeatureTarget, targets: FeatureTargets) =>
  on === 'photo' ||
  (on === 'layer' ? !!targets.layer || !!targets.several : !!targets[on]);

/**
 * The features the photo offers now, in catalog order: those whose target
 * is there and that can work on it.
 */
export function featuresFor(
  photo: PhotoDocument,
  context: FeatureContext = {},
): Feature[] {
  const targets = featureTargets(photo, context);
  return FEATURES.filter(
    (feature) =>
      present(feature.on, targets) &&
      (!feature.applies || feature.applies(photo, targets)),
  );
}
