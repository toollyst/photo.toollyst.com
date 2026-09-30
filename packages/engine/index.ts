/*
 * The canvas engine: the public API for the main thread.
 *
 * - schema/   prop specs, the single description of every setting
 * - layers/   layer kinds (spec.ts for everyone, render.ts for the worker)
 * - render/   the render worker and its main-thread client
 * - tool/     the request-form contract tools are written against
 *
 * The engine knows nothing about React components, stores or the app. Import
 * it from anywhere, but never import the app (`@/src`) or `@photo/tools` from here.
 */

export {
  clamp,
  clampPlacement,
  clampRect,
  FULL_RECT,
  fitAspect,
  parseAspect,
  pixelRect,
} from './core/geometry';
export { stableStringify } from './core/hash';
export { readPath, splitPath } from './core/path';
export type {
  LayerData,
  Line,
  OutputSettings,
  Placement,
  Rect,
  Size,
  Stroke,
} from './core/types';
export { getLayerSpec, type LayerKind, layerSpecs } from './layers';
export { LAYOUT_OPTIONS, LAYOUTS } from './layers/collage/spec';
export {
  BLEND_MODES,
  COMMON_PIXEL_PROPS,
  isMaskable,
  type LayerRole,
  type LayerSpec,
  layerSchema,
  type SplitSettings,
} from './layers/define';
export { FILTER_LOOKS } from './layers/filter/spec';
export { MASK_PROPS, MODEL_MASKS } from './layers/mask';
export { MIXER_BANDS } from './layers/mixer/spec';
export {
  ASPECT_OPTIONS,
  FIXED_ASPECT_OPTIONS,
  FORMAT_OPTIONS,
} from './layers/options';
export { hasHeavyLayer, isHeavyLayer, photoRefs } from './layers/refs';
export { REGION_PROPS } from './layers/region';
export { type ResizeProps, resizeTarget } from './layers/resize/spec';
export { atStrength, isLookOnly } from './layers/strength';
export { TEXT_FONTS, TEXT_POSITIONS } from './layers/text/spec';
export {
  editableSize,
  type RunHandlers,
  type RunResult,
  renderEngine,
} from './render/client';
export type {
  DocumentReport,
  FrameKey,
  OutputReport,
  PreviewReport,
  SourceInfo,
  StepJob,
  StepReport,
  TileReport,
} from './render/protocol';
export {
  type BooleanProp,
  type ColorProp,
  defaultsOf,
  type LineProp,
  type NumberProp,
  normalizeProps,
  normalizeValue,
  type Option,
  type PhotosProp,
  type PropSchema,
  type PropSpec,
  type PropsOf,
  prop,
  type RectProp,
  type SelectProp,
  type StrokesProp,
  type TextProp,
  type TransformProp,
} from './schema';
export {
  type AnyTool,
  type BoundField,
  type ComputedField,
  definePreset,
  defineTool,
  type FormValues,
  type Knob,
  type Knobs,
  type LayerTemplate,
  type PresetDefinition,
  type PresetStep,
  TOOL_CATEGORIES,
  type ToolCategory,
  type ToolDefinition,
  type ToolField,
  type ToolRequest,
} from './tool/define';
export { layerKindOf, layerTool, toolHandles } from './tool/layer-tool';
export {
  boundKey,
  defaultValues,
  editRequest,
  fieldSpec,
  isBound,
  isFieldVisible,
  materialize,
  propAt,
  valuesOf,
} from './tool/materialize';
