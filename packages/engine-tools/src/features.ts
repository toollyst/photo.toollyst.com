import { type AnyTool, fieldSpec } from '@photo/engine';
import {
  AlignCenter,
  Bandage,
  BoxSelect,
  Combine,
  Copy,
  Download,
  Eraser,
  Feather,
  FlipHorizontal2,
  Frame,
  Images,
  Lasso,
  LayoutGrid,
  Merge,
  PaintBucket,
  PenTool,
  PersonStanding,
  ScanFace,
  Scissors,
  Shapes,
  Spline,
  SquareDashed,
  SquareStack,
  Stamp,
  SunMoon,
  Type,
  WandSparkles,
  Waves,
} from 'lucide-react';
import type { ComponentType } from 'react';

/*
 * The base features, each attached to what it works on (docs/features-by-
 * object.md). A feature exists once; a service (the Beginner editor, a tool
 * page, an agent) picks the features of what is selected and lays out their
 * screen. Data only: how each one runs is the editor's (an edit, a stroke, a
 * tool on the photo), named here by `use`.
 */

/**
 * What a feature works on, as the person sees it: the photo, a picture
 * placed on it (an image, Pixels), text, a shape or path, a layer, a
 * selected area, several things picked together, several open photos.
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

/** The features that are not a tool on the catalog, by the edit they make. */
export type FeatureEdit =
  | 'clone'
  | 'heal'
  | 'remove'
  | 'dodge'
  | 'liquify'
  | 'face'
  | 'trace'
  | 'pen'
  | 'stamp'
  | 'select-box'
  | 'select-lasso'
  | 'select-subject'
  | 'select-color'
  | 'perspective'
  | 'warp'
  | 'text-to-shapes'
  | 'to-path'
  | 'edit-points'
  | 'flip'
  | 'skew'
  | 'clip'
  | 'merge-down'
  | 'rasterize'
  | 'fill-area'
  | 'delete-area'
  | 'mask-from-area'
  | 'copy-area'
  | 'feather-area'
  | 'invert-area'
  | 'align'
  | 'arrange'
  | 'combine'
  | 'merge'
  | 'copy-to-all'
  | 'export-all';

/**
 * How a person reaches it: a tool put on as a layer, whose bar sets its
 * inputs; one edit, done at once; strokes painted on the stage; something
 * shaped on the stage (points, a mesh, a selection); or a bar of its own.
 */
export type FeatureUse =
  | { kind: 'tool'; toolId: string }
  | { kind: 'edit' | 'brush' | 'stage' | 'bar'; edit: FeatureEdit };

export type Feature = {
  id: string;
  name: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  on: FeatureTarget;
  /** Its group among the target's features (`FEATURE_GROUPS`). */
  group: string;
  use: FeatureUse;
};

/** The groups a target's features fall in, in the order they are shown. */
export const FEATURE_GROUPS: readonly {
  id: string;
  label: string;
  on: FeatureTarget;
}[] = [
  { id: 'adjust', label: 'Adjust', on: 'photo' },
  { id: 'edit', label: 'Edit', on: 'photo' },
  { id: 'effects', label: 'Effects', on: 'photo' },
  { id: 'retouch', label: 'Retouch', on: 'photo' },
  { id: 'select', label: 'Select', on: 'photo' },
  { id: 'text', label: 'Text', on: 'photo' },
  { id: 'combine', label: 'Combine & split', on: 'photo' },
  { id: 'convert', label: 'Convert', on: 'photo' },
  { id: 'reshape', label: 'Reshape', on: 'picture' },
  { id: 'type', label: 'Text', on: 'text' },
  { id: 'path', label: 'Shape', on: 'shape' },
  { id: 'layer', label: 'Layer', on: 'layer' },
  { id: 'area', label: 'Selection', on: 'area' },
  { id: 'arrange', label: 'Arrange', on: 'several' },
  { id: 'photos', label: 'Several photos', on: 'photos' },
];

/**
 * A tool as a feature: a step on the photo, in its catalog category. One
 * that picks other photos (a collage, a PDF) needs several open.
 */
export function toolFeature(tool: AnyTool): Feature {
  const others = Object.keys(tool.fields).some(
    (key) => fieldSpec(tool, key).type === 'photos',
  );
  return {
    id: tool.id,
    name: tool.name,
    description: tool.description,
    icon: tool.icon,
    on: others ? 'photos' : 'photo',
    group: others ? 'photos' : tool.category,
    use: { kind: 'tool', toolId: tool.id },
  };
}

const feature = (
  id: FeatureEdit,
  kind: 'edit' | 'brush' | 'stage' | 'bar',
  on: FeatureTarget,
  group: string,
  name: string,
  description: string,
  icon: Feature['icon'],
): Feature => ({
  id,
  name,
  description,
  icon,
  on,
  group,
  use: { kind, edit: id },
});

/** The features that are not a tool: edits, brushes and stage tools. */
export const EDIT_FEATURES: readonly Feature[] = [
  feature(
    'clone',
    'brush',
    'photo',
    'retouch',
    'Clone stamp',
    'Paint over a spot with pixels copied from another part of the photo.',
    Stamp,
  ),
  feature(
    'heal',
    'brush',
    'photo',
    'retouch',
    'Healing brush',
    'Paint over a blemish; it takes on the texture and light around it.',
    Bandage,
  ),
  feature(
    'remove',
    'brush',
    'photo',
    'retouch',
    'Remove',
    'Paint over something and it is filled in with what is around it.',
    Eraser,
  ),
  feature(
    'dodge',
    'brush',
    'photo',
    'retouch',
    'Dodge and burn',
    'Lighten or darken by painting, or soften and boost color.',
    SunMoon,
  ),
  feature(
    'liquify',
    'brush',
    'photo',
    'retouch',
    'Liquify',
    'Push, bloat, pucker or twirl the photo with a brush.',
    Waves,
  ),
  feature(
    'face',
    'bar',
    'photo',
    'retouch',
    'Face',
    'Reshape a face and smooth its skin, keeping its texture.',
    ScanFace,
  ),
  feature(
    'trace',
    'bar',
    'photo',
    'convert',
    'Image trace',
    'Turn the picture into filled shapes you can edit.',
    Shapes,
  ),
  feature(
    'pen',
    'stage',
    'photo',
    'edit',
    'Pen',
    'Draw a path point by point, with curves.',
    PenTool,
  ),
  feature(
    'stamp',
    'edit',
    'photo',
    'edit',
    'Stamp visible',
    'Put everything you see on one new layer of pixels.',
    SquareStack,
  ),
  feature(
    'select-box',
    'stage',
    'photo',
    'select',
    'Select a box',
    'Drag a rectangle or an ellipse to select that part.',
    BoxSelect,
  ),
  feature(
    'select-lasso',
    'stage',
    'photo',
    'select',
    'Lasso',
    'Draw around the part to select.',
    Lasso,
  ),
  feature(
    'select-subject',
    'edit',
    'photo',
    'select',
    'Select subject',
    'Select the person or thing in front.',
    PersonStanding,
  ),
  feature(
    'select-color',
    'stage',
    'photo',
    'select',
    'Select a color',
    'Click a color to select it and what is like it.',
    WandSparkles,
  ),
  feature(
    'perspective',
    'stage',
    'picture',
    'reshape',
    'Perspective',
    'Move a corner of the picture on its own.',
    Frame,
  ),
  feature(
    'warp',
    'stage',
    'picture',
    'reshape',
    'Warp',
    'Bend the picture with a mesh, or a ready-made curve.',
    Spline,
  ),
  feature(
    'text-to-shapes',
    'edit',
    'text',
    'type',
    'Convert to shapes',
    'Turn the words into the font’s outlines, to edit point by point.',
    Type,
  ),
  feature(
    'to-path',
    'edit',
    'shape',
    'path',
    'Convert to path',
    'Turn the shape into a path with the same look.',
    Spline,
  ),
  feature(
    'edit-points',
    'stage',
    'shape',
    'path',
    'Edit points',
    'Move, add or remove the points and curves of a path.',
    PenTool,
  ),
  feature(
    'flip',
    'edit',
    'layer',
    'layer',
    'Flip',
    'Mirror the layer across or up and down.',
    FlipHorizontal2,
  ),
  feature(
    'skew',
    'stage',
    'layer',
    'layer',
    'Skew',
    'Slant the layer’s box.',
    SquareDashed,
  ),
  feature(
    'clip',
    'edit',
    'layer',
    'layer',
    'Clip to layer',
    'Show the layer only where another layer draws.',
    Scissors,
  ),
  feature(
    'merge-down',
    'edit',
    'layer',
    'layer',
    'Merge down',
    'Merge the layer into the one under it.',
    Merge,
  ),
  feature(
    'rasterize',
    'edit',
    'layer',
    'layer',
    'Rasterize',
    'Turn the layer into pixels.',
    SquareStack,
  ),
  feature(
    'fill-area',
    'edit',
    'area',
    'area',
    'Fill',
    'Fill the selection with a color.',
    PaintBucket,
  ),
  feature(
    'delete-area',
    'edit',
    'area',
    'area',
    'Delete',
    'Clear the selection from a layer of pixels.',
    Eraser,
  ),
  feature(
    'mask-from-area',
    'edit',
    'area',
    'area',
    'Mask',
    'Show a layer only inside the selection.',
    SquareDashed,
  ),
  feature(
    'copy-area',
    'edit',
    'area',
    'area',
    'Copy to a layer',
    'Put what is in the selection on a new layer.',
    Copy,
  ),
  feature(
    'feather-area',
    'bar',
    'area',
    'area',
    'Feather',
    'Soften the selection’s edge.',
    Feather,
  ),
  feature(
    'invert-area',
    'edit',
    'area',
    'area',
    'Invert',
    'Select everything else.',
    BoxSelect,
  ),
  feature(
    'align',
    'edit',
    'several',
    'arrange',
    'Align',
    'Line up the picked things with each other.',
    AlignCenter,
  ),
  feature(
    'arrange',
    'bar',
    'several',
    'arrange',
    'Arrange',
    'Lay the picked things out in a grid, a row or a circle.',
    LayoutGrid,
  ),
  feature(
    'combine',
    'edit',
    'several',
    'arrange',
    'Combine shapes',
    'Unite, subtract, intersect or exclude the picked shapes.',
    Combine,
  ),
  feature(
    'merge',
    'edit',
    'several',
    'arrange',
    'Merge',
    'Merge the picked layers into one layer of pixels.',
    Merge,
  ),
  feature(
    'copy-to-all',
    'edit',
    'photos',
    'photos',
    'Put on every photo',
    'Put the selected layers on every open photo.',
    Images,
  ),
  feature(
    'export-all',
    'edit',
    'photos',
    'photos',
    'Export all',
    'Save every open photo in one ZIP.',
    Download,
  ),
];
