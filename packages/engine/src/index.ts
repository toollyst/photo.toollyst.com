/*
 * The canvas engine: the public API for the main thread.
 *
 * - schema/   prop specs, the single description of every setting
 * - layers/   layer kinds (spec.ts for everyone, render.ts for the worker)
 * - render/   the render worker and its main-thread client
 * - tool/     the request-form contract tools are written against
 *
 * The engine knows nothing about React components, stores or the app. Import
 * it from anywhere, but never import the app (`@/src`) or `@photo/engine-tools` from here.
 */

export {
  CURVE_CHANNELS,
  curveFunction,
  isLinearCurve,
  LINEAR_CURVE,
  LINEAR_POINTS,
  MAX_CURVE_POINTS,
  MIN_CURVE_GAP,
  normalizeCurve,
} from './core/curve';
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
export {
  encodeLut,
  LUT_GRID,
  lutFromFunction,
  type ParsedLut,
  parseCube,
  resampleLut,
} from './core/lut';
export { readPath, splitPath } from './core/path';
export {
  addPoint,
  type Cubic,
  cubicAt,
  cutPath,
  deletePoint,
  extendSubpath,
  isStraight,
  joinEnds,
  nearestOnPath,
  openEnds,
  type PathEnd,
  type PathHit,
  reversePath,
  reverseSubpath,
  segmentCount,
  segmentOf,
  setSubpathClosed,
  splitCubic,
} from './core/path-edit';
export {
  combinePaths,
  type Outline,
  PATH_OPS,
  type Paper,
  type PathOp,
} from './core/path-ops';
export {
  fillText,
  plainText,
  type TextVars,
  type Translate,
} from './core/translate';
export type {
  Curve,
  CurveChannel,
  LayerData,
  Line,
  Lut,
  OutputSettings,
  Placement,
  Rect,
  Size,
  Stroke,
} from './core/types';
export {
  boxToImage,
  imageToBox,
  MAX_POINTS,
  MAX_SUBPATHS,
  normalizePath,
  type PathData,
  type PathPoint,
  type PathXY,
  pathExtent,
  pathInto,
  type Subpath,
  tracePath,
} from './core/vector-path';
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
export { NO_LUT } from './layers/lut/spec';
export { MASK_PROPS, MODEL_MASKS } from './layers/mask';
export { MIXER_BANDS } from './layers/mixer/spec';
export {
  ASPECT_OPTIONS,
  FIXED_ASPECT_OPTIONS,
  FORMAT_OPTIONS,
} from './layers/options';
export {
  assetRefs,
  hasHeavyLayer,
  isHeavyLayer,
  photoRefs,
} from './layers/refs';
export { REGION_PROPS } from './layers/region';
export { type ResizeProps, resizeTarget } from './layers/resize/spec';
export { shapePath } from './layers/shape/to-path';
export { atStrength, isLookOnly } from './layers/strength';
export { ensureFont, GOOGLE_FONTS } from './layers/text/fonts';
export { fontFamilyOf, wrappedTextFit } from './layers/text/layout';
export {
  isOutlinable,
  isOutlineProblem,
  type OutlineFace,
  type OutlineFont,
  type OutlineProblem,
  type TextOutline,
  textOutline,
} from './layers/text/outline';
export { outlineText } from './layers/text/outline-fonts';
export { planText, type TextPlan } from './layers/text/plan';
export { TEXT_FONTS, TEXT_POSITIONS } from './layers/text/spec';
export {
  editableSize,
  type RunHandlers,
  type RunResult,
  renderEngine,
} from './render/client';
export type {
  BakeReport,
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
  type AssetProp,
  type BooleanProp,
  type ColorProp,
  type CurveProp,
  defaultsOf,
  type LineProp,
  type LutProp,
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
  MAX_SVG_ITEMS,
  readSvg,
  type SvgBox,
  type SvgDrawing,
  type SvgGroup,
  type SvgItem,
  type SvgPaint,
} from './svg/import/read';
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
