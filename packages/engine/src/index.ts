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
  grayShares,
  PHOTO_FILTERS,
} from './adjust/channels';
export { tintOffsets } from './adjust/color-grading';
export { clipRange, LEVELS_CHANNELS } from './adjust/levels';
export { type Profile, profileColor } from './adjust/profile';
export type {
  AreaMeasured,
  EyesMade,
  EyesRequest,
} from './answer-worker/questions';
export { MADE_TIPS } from './brush/made-tips';
export { encodeApng } from './codecs/apng';
export { avifHeadLength, avifSaying } from './codecs/avif-file';
export { withDensity } from './codecs/density';
export {
  type FloatPicture,
  floatsOfBytes,
} from './codecs/float-picture';
export {
  FLOAT_TIFF_TYPE,
  type InflateAtMost,
  isFloatTiff,
  readFloatTiff,
  writeFloatTiff,
} from './codecs/float-tiff';
export {
  embeddedIcc,
  spaceOfProfile,
} from './codecs/icc-in';
export {
  type Mp4Audio,
  type Mp4AudioCodec,
  type Mp4AudioFrame,
  type Mp4Codec,
  type Mp4Frame,
  writeMp4,
} from './codecs/mp4';
export { openedKindOf } from './codecs/opened-file';
export {
  type ClippingPath,
  clippedResources,
  clippingPathOf,
  tiffResources,
  withClippingPath,
} from './codecs/path-resource';
export { lockPdf, type PdfLock } from './codecs/pdf-lock';
export { pictureSize, pngBits } from './codecs/picture-size';
export {
  type PsdChannel,
  psdAlphaCount,
  readPsdPlanes,
  withPsdChannels,
} from './codecs/psd-channels';
export {
  psdColorReader,
  psdFacts,
} from './codecs/psd-colors';
export {
  type DeepPsdLayer,
  deepenPsd,
} from './codecs/psd-deep';
export { encodePsd, PSD_SIDE } from './codecs/psd-file';
export { readPsdProfile } from './codecs/psd-float';
export { isSmallRaw } from './codecs/small-raw';
export {
  readSwatchFile,
  type SwatchEntry,
  writeAse,
} from './codecs/swatches';
export {
  encodeCmykTiff,
  encodeTiff,
} from './codecs/tiff';
export { writtenColors } from './codecs/written-colors';
export {
  INTENTS,
  type Intent,
} from './color/icc';
export { readIcc, writeIcc } from './color/icc-file';
export {
  type BlackGeneration,
  CMYK_DEFAULT,
  type CmykSetup,
  cmykToLab,
  PAPERS,
  type PrintPaper,
} from './color/ink';
export {
  PLATES,
  type Plate,
  type PressReading,
} from './color/inks';
export { pdfxFor } from './color/pdfx';
export {
  isPressAsset,
  knowPress,
  knowsPress,
  PRESS_FILE_TYPE,
  type PressProfile,
  pressAsset,
} from './color/press';
export {
  RGB_SPACE_IDS,
  type RgbSpaceId,
  rgbProfile,
} from './color/profiles';
export {
  type ColorSettings,
  cmykOf,
  colorSettingsOf,
  GAMUT_LIMIT,
  gamutDistance,
  inkLimitOf,
  MAX_TRAP,
  pressRange,
  resolveColor,
} from './color/settings';
export type { SpotInks } from './color/spots';
export {
  type ColorShow,
  colorViewAsset,
} from './color/view';
export {
  AREA_CHANNELS,
  AREA_OPS,
  AREA_RESHAPES,
  type Area,
  type AreaChannel,
  type AreaEdge,
  type AreaHair,
  type AreaModify,
  type AreaOp,
  type AreaPart,
  type AreaShape,
  AS_OPENED,
  areaAssets,
  areaLayerIds,
  areaModelItems,
  areaName,
  changeLooks,
  EDGE_VALUES,
  type EdgeValue,
  edgeLimits,
  isAreaAlone,
  isAreaKept,
  isFindable,
  isOfPhoto,
  isOutlineArea,
  isOver,
  isOwnArea,
  isOwnMask,
  isVectorArea,
  type NamedBox,
  newAreaModify,
  newAreaShape,
  normalizeArea,
  normalizeAreaShape,
  OBJECT_TAKES,
  type ObjectTake,
  PERSON_PARTS,
  type PersonPart,
  RANGE_PRESETS,
  type RangePreset,
  type Sampled,
  shapeLooks,
  strokesLook,
} from './core/area/area';
export { areaHolds } from './core/area/area-holds';
export {
  type AreaTransform,
  areaMatrixPixels,
  areaMatrixShares,
  areaTransformMatrix,
  mapArea,
  reframeMatrix,
  transformArea,
} from './core/area/area-transform';
export { AUTO_MASK_TOLERANCE } from './core/area/auto-mask';
export { copiedBox } from './core/area/copy-box';
export {
  decodeTip,
  encodeTip,
  TIP_MOST,
  TIP_SIDE,
  type Tip,
  tipFromPixels,
  tipOfAsset,
} from './core/brush/brush-tip';
export { paintStrokes } from './core/brush/paint-strokes';
export {
  type PenPoint,
  penReading,
  penSamplesAlong,
} from './core/brush/pen-data';
export { pressedStroke } from './core/brush/pressed-stroke';
export { carriedAlong } from './core/carried';
export {
  AUTO_LIGHT,
  autoTone,
  autoWhiteBalance,
  type PictureStats,
  pictureStats,
} from './core/color/auto-settings';
export {
  BLEND_IF_CHANNELS,
  type BlendIf,
  type BlendIfRange,
  FULL_RANGE,
  isFullRange,
} from './core/color/blend-if';
export {
  type BlendMode,
  isCanvasBlend,
} from './core/color/blend-modes';
export {
  HARMONY_RULES,
  type HarmonyRule,
  harmonyColors,
} from './core/color/color-harmony';
export {
  hexOfRgb,
  hsbOf,
  labOf,
  oklabOf,
  rgbOfHex,
  rgbOfHsb,
  rgbOfLab,
} from './core/color/color-space';
export {
  CURVE_CHANNELS,
  curveFunction,
  curveTable,
  isFlatParametric,
  isLinearCurve,
  LINEAR_CURVE,
  LINEAR_POINTS,
  MAX_CURVE_POINTS,
  MIN_CURVE_GAP,
  normalizeCurve,
  type ParametricCurve,
  parametricSamples,
  parametricTable,
} from './core/color/curve';
export {
  type ExposureTry,
  lightKey,
  MATCHED_STOPS,
  nextExposure,
} from './core/color/exposure';
export {
  type ClipView,
  countLevels,
  type LevelCounts,
  lumaOf,
  type MeanColor,
  meanColor,
  pickedPixels,
  squareAt,
} from './core/color/histogram';
export {
  applyLut,
  isLutAsset,
  LUT_FILE_TYPE,
  lutAsset,
  lutFileBytes,
  MAX_LUT_3D,
  parseCube,
  readLutFile,
} from './core/color/lut';
export { colorPicture } from './core/color/lut-fit';
export {
  readSmallLut,
  type SmallLut,
  tableOfSmallLut,
} from './core/color/lut-small';
export {
  type Pixels,
  palette,
} from './core/color/palette';
export {
  developRaw,
  highlightKnee,
  packRawPixels,
  type RawDevelop,
  type RawPixels,
  rawGain,
  unpackRawPixels,
  whiteBalanceGains,
} from './core/color/raw-develop';
export {
  fromSkin,
  onVectorscope,
  SCOPE_REACH,
  type ScopeAsk,
  type ScopeKind,
  SKIN_ANGLE,
  SKIN_ASIDE,
  type Within,
} from './core/color/scopes';
export {
  findSpots,
  type Spot,
  spotMap,
} from './core/color/spots';
export { normalizeTable, type TableColor } from './core/color/table';
export {
  type FlatField,
  type FlatProblem,
  measureFlatField,
  turnedField,
} from './core/flat-field';
export {
  type AnimationFrame,
  type FrameChange,
  MAX_DELAY,
  MIN_DELAY,
} from './core/frames';
export { DIMENSION_UNITS } from './core/graph/dimension';
export {
  colorsText,
  GRAPH_PALETTE,
  type GraphSheet,
  graphColors,
  graphSheetOf,
  graphSheetText,
  isWholeSheet,
  parseGraphData,
  parseTable,
  type SheetPlace,
  sheetCell,
  turnedSheet,
  withCells,
  withoutRow,
  withoutSeries,
  withRow,
  withRowAt,
  withSeries,
  withSeriesAt,
} from './core/graph/graph-data';
export { COLUMN_GRAPHS, designsOf } from './core/graph/graph-design';
export { type GraphType, graphLayout } from './core/graph/graph-layout';
export {
  type AreaMeasure,
  type AreaPartMeasure,
  type LineMeasure,
  levelTurn,
  lineMeasure,
  type MeasurePoint,
} from './core/graph/measure';
export {
  rulerStep,
  rulerTicks,
} from './core/graph/ruler';
export {
  DEFAULT_PPI,
  fromPixels,
  isUnit,
  parseLength,
  toPixels,
  UNITS,
  type Unit,
} from './core/graph/units';
export { hashString, sameData, stableStringify } from './core/hash';
export { importCode, workerCode } from './core/import-code';
export {
  type InstanceOverride,
  normalizeInstanceOverrides,
} from './core/instance-overrides';
export {
  cropOf,
  type FoundLens,
  findCamera,
  findLens,
  joinLensDatabases,
  type LensDatabase,
  lensName,
  lensProfileFor,
} from './core/lens-database';
export {
  type AtRadii,
  everyRadius,
  fitLens,
  type LensMeasured,
  measuredOn,
} from './core/lens-fit';
export { readLcp } from './core/lens-lcp';
export {
  LENS_DOINGS,
  type LensDoing,
  type LensProfile,
  lensOn,
} from './core/lens-profile';
export {
  type FreeformPoint,
  freeformAt,
  freeformReach,
  freeformSources,
  freeformSpread,
} from './core/paint/freeform-gradient';
export {
  addMeshLine,
  type ColorMesh,
  flatColorMesh,
  MIN_MESH_LINES,
  meshLines,
  meshPlaceAt,
  normalizeColorMesh,
} from './core/paint/gradient-mesh';
export type { NoiseGradient } from './core/paint/noise-gradient';
export { noiseGradientValues } from './core/paint/noise-gradient';
export {
  type Between,
  type ColorStop,
  colorAt,
  type GradientStop,
  gradientLine,
  gradientStops,
  lineToEdge,
} from './core/paint/paint-geometry';
export { PATTERNS, type PatternName, patternTile } from './core/paint/pattern';
export {
  LEAST_CELL,
  patternTilingOf,
  tilingRepeat,
} from './core/paint/pattern-tiling';
export { readPath } from './core/path';
export {
  APPEARANCE_DASHES,
  APPEARANCE_PAINTS,
  APPEARANCE_TYPES,
  type AppearanceEntry,
  type AppearanceType,
  MAX_APPEARANCE_DASHES,
  MAX_APPEARANCE_LENGTH,
  normalizeAppearance,
  resolveEntry,
  type StoredEntry,
  scaleAppearance,
  storedEntry,
} from './core/path/appearance';
export { type CurvaturePoint, curvaturePath } from './core/path/curvature';
export {
  type ArcOptions,
  arcPath,
  type GridOptions,
  gridPath,
  type PolarGridOptions,
  polarGridPath,
  type SpiralOptions,
  spiralPath,
} from './core/path/line-tools';
export {
  edgeAt,
  faceAt,
  faceMarks,
  LIVE_PAINT_GAPS,
  type LivePaintGap,
  type LivePaintMark,
  MAX_LIVE_PAINT_GAP,
  normalizeLivePaints,
  paintedFaces,
  pathHolds,
  strokedEdges,
} from './core/path/live-paint';
export {
  ART_BRUSHES,
  isAutoCorner,
} from './core/path/path-brushes';
export {
  addMidpoints,
  addPoint,
  bendSegment,
  cutPath,
  cutPoints,
  deletePoint,
  deletePoints,
  extendSubpath,
  isSmooth,
  isStraight,
  joinEnds,
  joinPoints,
  movePoints,
  nearestOnPath,
  openEnds,
  type PathEnd,
  type PathPlaceAt,
  reversePath,
  reverseSubpath,
  segmentCount,
  segmentOf,
  setPointSmooth,
  setSubpathClosed,
  shiftPoints,
  withHandle,
} from './core/path/path-edit';
export { matchPaths } from './core/path/path-match';
export {
  cleanOutline,
  combinePaths,
  knife,
  type OffsetJoin,
  type Outline,
  offsetPath,
  outlineStroke,
  PATH_OPS,
  PATHFINDER_OPS,
  type Paper,
  type PathfinderOp,
  type PathOp,
  pathfinder,
  simplifyPath,
  smoothPath,
} from './core/path/path-ops';
export { erasePathAlong, smoothPathAlong } from './core/path/path-tools';
export {
  type Touch,
  type Touchable,
  touchables,
  touchNear,
} from './core/path/path-touch';
export {
  nearestAlong,
  type PathWalk,
  type Polyline,
  polylineOf,
  walkLine,
} from './core/path/path-walk';
export type { RepeatMode } from './core/path/repeat';
export {
  atOnce,
  type BuiltShapes,
  buildShapes,
  type RegionWork,
  regionsOnLines,
  type ShapeRegion,
  shapeRegions,
} from './core/path/shape-regions';
export { recognizeShape } from './core/path/shaper';
export {
  BRUSH_BLENDS,
  BRUSH_TEXTURES,
  DUAL_BLENDS,
  LIQUIFY_MODES,
  normalizeBrush,
  normalizeStroke,
  RUB_MODES,
  STROKE_SIZE,
  TEXTURE_MODES,
} from './core/path/stroke';
export {
  LINE_CAPS,
  LINE_JOINS,
  STROKE_ALIGNS,
} from './core/path/stroke-style';
export {
  normalizeSymbols,
  SYMBOLISM_TOOLS,
  type SymbolInstance,
  type SymbolismTool,
  spraySymbols,
  symbolism,
} from './core/path/symbols';
export {
  MAX_SEGMENTS,
  MIN_SEGMENTS,
  normalizeSymmetry,
  SYMMETRY_KINDS,
  type Symmetry,
  type SymmetryKind,
  symmetryLines,
  tiledStrokes,
} from './core/path/symmetry';
export {
  isVariableWidth,
  MAX_WIDTH_SHARE,
  sidesOf,
  WIDTH_PROFILES,
  type WidthPoint,
  type WidthProfile,
  widthShare,
} from './core/path/variable-stroke';
export {
  EFFECT_FIELDS,
  type EffectField,
  givenEffect,
  normalizeEffects,
  scaleEffects,
  VECTOR_EFFECT_TYPES,
  type VectorEffect,
  type VectorEffectType,
} from './core/path/vector-effects';
export {
  liquifyPathAlong,
  VECTOR_LIQUIFY_TOOLS,
  type VectorLiquifyOptions,
  type VectorLiquifyTool,
} from './core/path/vector-liquify';
export {
  boxToImage,
  imageToBox,
  mapPath,
  mapPoint,
  normalizePath,
  type PathData,
  type PathPoint,
  type PathXY,
  pathExtent,
  pathInto,
  type Subpath,
} from './core/path/vector-path';
export {
  edgePlaces,
  goesRound,
  linesOf,
  nearestOnLines,
  type OnLine,
  placeOnLine,
  pointsOfProfile,
  widthEdges,
  withWidthAt,
  withWidthPoint,
} from './core/path/width-edit';
export {
  gridPieces,
  type Piece,
} from './core/pixels/pieces';
export {
  type Affine,
  affinePoint,
  applyAffine,
  invertAffine,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  translateAffine,
} from './core/place/affine';
export {
  cornersMap,
  type Envelope,
  meshCorners,
  outlineMap,
} from './core/place/envelope';
export {
  clamp,
  clampPlacement,
  FULL_RECT,
  fitAspect,
  MAX_CANVAS,
  MAX_OUTLINE_WIDTH,
  MIN_PLACEMENT,
  parseAspect,
  pixelRect,
  placementBox,
} from './core/place/geometry';
export type { PuppetMode } from './core/place/mls';
export { NINE_SLICE_GUIDES } from './core/place/nine-slice';
export {
  gridByCorner,
  gridWithCell,
  PERSPECTIVE_PLANES,
  type PerspectiveGrid,
  type PerspectivePlane,
  type PlaneRect,
  perspectiveGridOf,
  perspectivePreset,
  planeFace,
  planeLines,
  planeMap,
  planePoint,
  planeQuad,
  reachOf,
  rectOnPlane,
  WALL_CORNERS,
  type WallCorner,
  wallCorners,
} from './core/place/perspective-grid';
export type { FieldPin } from './core/place/pins';
export {
  applyHomography,
  cornersOnImage,
  FULL_PLACEMENT,
  flipPlacement,
  type Homography,
  identityWarp,
  invertHomography,
  isDistorted,
  MAX_SKEW,
  moveCorner,
  movesPicture,
  normalizeWarp,
  pictureMap,
  placementAffine,
  placementBounds,
  placementCss,
  placementExtras,
  placementFromAffine,
  placementHits,
  placementLinear,
  placementOutline,
  refitPlacement,
  SQUARE_CORNERS,
  squareToQuad,
  unwarped,
  WARP_STYLES,
  type WarpStyle,
  warpCells,
  warpPoint,
  warpStyle,
  withCorners,
  withWarp,
} from './core/place/placement';
export {
  type Guide,
  gridLines,
  ontoSlant,
  type Slant,
  type SnapGap,
  type SnapGrid,
  type SnapLetters,
  type SnapLine,
  type Snapped,
  type SnapRect,
  type SnapScene,
  slantAcross,
  snapPoint,
  snapRect,
} from './core/place/snap';
export {
  nearestPlace,
  pulledWarp,
  putWarpPoint,
  regridWarp,
  warpOf,
  warpPlace,
} from './core/place/warp-mesh';
export { cubeSeen, type Turn, turnedBy } from './core/solid/turn';
export {
  type FontMix,
  fontMixText,
  MIX_KINDS,
  type MixKind,
  type MixPart,
  mixFonts,
  parseFontMix,
  replaceInMix,
} from './core/text/font-mix';
export {
  changeVariations,
  type FontAxes,
  parseVariations,
  variationsText,
} from './core/text/font-variations';
export {
  isHangul,
  LINE_BREAKS,
  LINE_SEPARATOR,
  meetsLatin,
} from './core/text/line-breaks';
export {
  BULLETS,
  DEEPEST_LIST,
  LISTS,
  type ListKind,
  type ListStyle,
  NUMBERS,
} from './core/text/lists';
export {
  DIRECTIONS,
  isComplex,
  isCursive,
  readsFromRight,
} from './core/text/scripts';
export {
  parseTabStops,
  TAB_ALIGNS,
  type TabAlign,
  type TabStop,
  tabStopsText,
} from './core/text/tab-stops';
export {
  CHARACTER_KEYS,
  type CharacterStyle,
  LATIN_GAP,
  LINK_KEYS,
  LIST_KEYS,
  MAX_ALTERNATE,
  normalizeRuns,
  PARAGRAPH_KEYS,
  PARAGRAPH_RANGES,
  type ParagraphStyle,
  type RunLinks,
  type RunStyle,
  runStyle,
  spliceRuns,
  styleAt,
  styleRuns,
  TEXT_ALIGNS,
  TEXT_ALTERNATES,
  TEXT_COMPOSERS,
  TEXT_FIGURES,
  TEXT_LIGATURES,
  type TextAlign,
  type TextRun,
} from './core/text/text-runs';
export { blankOf, WIDE_MARKS } from './core/text/wide-marks';
export {
  clipToRect,
  pivotOf,
} from './core/three-d';
export {
  frameCount,
  type KeyEase,
  MAX_DURATION,
  type TimeKey,
  type TimelineTrack,
  TRACK_CHANNELS,
  type TrackChannel,
  trackAt,
  VIEW_TRACK,
  viewAt,
} from './core/timeline';
export {
  fillText,
  plainText,
  type Translate,
} from './core/translate';
export type {
  Artboard,
  Brush,
  BrushBlend,
  CloneTransform,
  Curve,
  CurveChannel,
  DualBlend,
  LayerData,
  Line,
  LiquifyMode,
  Lut,
  Placement,
  Rect,
  RubMode,
  Size,
  Stroke,
  TextureMode,
  ToneMode,
  ToneRange,
  WarpMade,
  WarpMesh,
} from './core/types';
export {
  cssRule,
  layerCss,
} from './css/layer-css';
export type { DxfUnit } from './dxf/read';
export type { Glance, GlanceBox } from './file-worker/glance';
export type {
  FilePicture,
  PictureBox,
  PictureWanted,
} from './file-worker/picture';
export type { Gathered, Straightening } from './filters/gather';
export { KEYSTONE, type LensSettings, NO_LENS } from './filters/lens';
export {
  keptOf,
  lensPlaces,
  type Standing,
  type StandLine,
  standLike,
  standUp,
  turnedApart,
} from './filters/lens-lines';
export {
  type Quad,
  type QuadShape,
  quadProblem,
  shapeOfQuad,
} from './filters/perspective';
export {
  halfOf,
  type ProjectionKeeps,
  projectionFor,
  projectionPlan,
  stretchAt,
  stretchOfLens,
} from './filters/projection';
export { puppetSource } from './filters/puppet';
export type { ScannedPhoto } from './filters/scan-photos';
export {
  applySvgFilter,
  readSvgFilter,
} from './filters/svg-filter';
export { tracedLine, type WideAngleSettings } from './filters/wide-angle';
export {
  getLayerSpec,
  type KindWith,
  kindsWith,
  layerIs,
  layerSize,
  layerSpecs,
  readsUnder,
} from './layers';
export { type AdjustSliders, adjustNumbers } from './layers/adjust/sliders';
export { MAX_ARTBOARDS } from './layers/artboards/spec';
export {
  type BodyShape,
  bodyGoes,
  bodyMoves,
} from './layers/body/field';
export { bodyHandles } from './layers/body/handles';
export { BODY_POINT_COUNT, bodyBox, JOINTS } from './layers/body/points';
export {
  BRUSH_KEYS,
  brushOf,
  threeDArtId,
  threeDSideArtId,
} from './layers/brushes';
export {
  canvasMapOf,
  isOnlySize,
  mapThrough,
  SAME_PLACE,
} from './layers/canvas-map';
export { collagePlan } from './layers/collage/plan';
export { LAYOUT_OPTIONS, LAYOUTS } from './layers/collage/spec';
export {
  BLEND_MODES,
  CANVAS_BLEND_MODES,
  COMMON_PIXEL_PROPS,
  isMaskable,
  isWrapping,
  type LayerSpec,
  layerSchema,
  type RoundedCorner,
  type StagePlace,
} from './layers/define';
export { dimensionAmount, dimensionOf } from './layers/dimension/vector';
export {
  DEFAULT_OUTPUT,
  mostBitsOf,
  outputBitsOf,
  outputTypeOf,
  PSD,
} from './layers/encode/spec';
export {
  type BlemishFace,
  type FaceBlemish,
  facesBlemishesAt,
} from './layers/face/blemishes';
export {
  CULL_SIDE,
  type CullReading,
  EYES_CLOSED,
  type FaceReading,
  OUT_OF_FOCUS,
} from './layers/face/culling';
export { type FaceChange, faceChange } from './layers/face/field';
export {
  type FacePart,
  faceHandles,
} from './layers/face/handles';
export {
  faceSimilarity,
  SAME_PERSON,
  unitVector,
} from './layers/face/identity';
export {
  type FaceMeasures,
  type FaceShape,
  mapFace,
} from './layers/face/map';
export {
  boxOfEyes,
  EYE_SIDES,
  type EyeSide,
  type EyesAmiss,
  type EyesLaid,
  eyesFit,
  eyesShut,
  type FaceIn,
  layEyes,
  type PartOf,
  sideLight,
  sourceOfEyes,
} from './layers/face/open-eyes';
export {
  CHIN,
  faceBox,
  faceParts,
} from './layers/face/points';
export { FILTER_LOOKS } from './layers/filter/spec';
export {
  fillHandles,
  fillHandleValues,
  type GradientHandles,
  layerHandles,
  layerHandleValues,
} from './layers/gradient-handles';
export {
  apartOnScreen,
  draggedTo,
  type ShapeHandle,
} from './layers/handles';
export { SEARCH } from './layers/heal/reach';
export { modelLooks, textureLooks } from './layers/inpaint/looks';
export {
  keepLensFiles,
  LENS_BYTES,
  LENS_FILES,
  LENS_FOLDER,
  lensFilePath,
  lensFilesFor,
  loadLensDatabase,
} from './layers/lens-correction/database';
export {
  bentStrokeBoxOutline,
  hasLiveEffects,
  liveBoxOutline,
} from './layers/live-effects';
export {
  EDGE_REACH,
  hasLivePaintGraph,
  type LivePaintLayout,
  livePaintDrawing,
  livePaintLayout,
} from './layers/live-paint/graph';
export { faceFillOf } from './layers/live-paint/spec';
export { NO_LUT } from './layers/lut/spec';
export { MASK_PROPS } from './layers/mask';
export {
  type BandShare,
  bandShares,
  colorIn,
} from './layers/mixer/bands';
export { MIXER_BANDS } from './layers/mixer/spec';
export { NOISE_FILL_KEYS } from './layers/noise-gradient';
export {
  ANCHOR_OPTIONS,
  ASPECT_OPTIONS,
  anchorShare,
  FIXED_ASPECT_OPTIONS,
  FORMAT_OPTIONS,
} from './layers/options';
export {
  sheetOf,
  wholeValues,
} from './layers/patch/whole';
export { PATTERN_FILL_KEYS } from './layers/pattern-fill';
export { gradedFill, RADIAL_FILL_KEYS, turnedFill } from './layers/radial-fill';
export {
  assetRefs,
  fillsByModel,
  hasHeavyLayer,
  jobRunsAgain,
  layerReads,
  photoPropsOf,
  photoRefs,
  runsAgain,
} from './layers/refs';
export { REGION_PROPS } from './layers/region';
export { resizeTarget } from './layers/resize/spec';
export { shapePath } from './layers/shape/to-path';
export { DASH_KEYS, strokeGradientOf } from './layers/stroke';
export {
  blendIfOf,
  effectProps,
  GLOBAL_LIGHT,
  GLOBAL_LIGHT_VALUES,
  type GlowStyle,
  type GradientStyle,
  isMoreEffect,
  isStyled,
  knockoutOf,
  type LayerStyle,
  layerStyle,
  listedStyle,
  type MoreEffect,
  type OverlayStyle,
  type PatternLook,
  type ShadowStyle,
  STYLE_PROPS,
  STYLE_SWITCHES,
  type StrokeStyle,
  type StyleEffect,
  styleValues,
} from './layers/style';
export {
  boxKeepingSize,
  flowedTextFit,
  pathTextFit,
  textBlock,
  textLetters,
  wrappedTextFit,
} from './layers/text/boxes';
export type { FontFamily, FontKind } from './layers/text/font-directory';
export { fontLetters, letterForms } from './layers/text/font-letters';
export {
  ensureFont,
  FILE_FONT,
  fileFontAsset,
  fontEpoch,
  GOOGLE_FONT,
  GOOGLE_FONTS,
  googleFamilies,
  hasItalics,
  knowFont,
  LOCAL_FONT,
  localFontName,
  onFonts,
  readFontFilesWith,
  weightsOf,
} from './layers/text/fonts';
export { fontFamilyOf, letterHeight } from './layers/text/layout';
export type { TextLetters } from './layers/text/letters';
export {
  isOutlinable,
  isOutlineProblem,
  type OutlineProblem,
  snapLettersOf,
  type TextOutline,
} from './layers/text/outline';
export {
  fontAxes,
  outlineText,
  readFontFile,
} from './layers/text/outline-fonts';
export { planText } from './layers/text/plan';
export {
  TEXT_FONTS,
  TEXT_POSITIONS,
} from './layers/text/spec';
export {
  extrudedSides,
  FACE_SEAM,
  isThreeD,
  THREE_D_KEYS,
  threeDBoxFaces,
  threeDPicture,
} from './layers/three-d';
export { straightenedSize, turnedSize } from './layers/transform/spec';
export { wideAngleSettings } from './layers/wide-angle/spec';
export { WRAP_PROPS } from './layers/wrap-props';
export { closeness, closest, LOOK_NUMBERS, lookSizes } from './looks/closeness';
export {
  alikeHashes,
  isSamePicture,
  SAME_SIDE,
  type SmallLook,
} from './looks/same';
export type { ReadLut } from './lut-worker/protocol';
export { MIX_RATE } from './media/mix';
export { PEAKS } from './media/peaks';
export type { FoundFace, ModelFiles } from './model-worker/protocol';
export {
  canRun,
  currentModel,
  deviceAbilities,
  joinParts,
  MODEL_ITEMS,
  type ModelAbilities,
  type ModelEntry,
  type ModelItem,
  modelBytes,
  modelFile,
  modelFolder,
  modelItem,
  modelPath,
} from './models';
export type { FontMatch } from './reading/match';
export type { WordLine, Words } from './reading/words';
export { scaledCopy } from './render/canvas';
export {
  type EngineMachine,
  editableSize,
  type RunHandlers,
  renderEngine,
} from './render/client';
export type { TableAsk } from './render/color-table';
export {
  PDF_MAX_PAGE_SIDE,
  photoPageScale,
  writeCmykPdf,
  writePdf,
} from './render/export/pdf-file';
export { isLutStopped, type ReadLutOptions } from './render/lut-reader';
export type {
  EdgePart,
  KeptAnswer,
  KeptEdge,
  PaintSurface,
  SelectionMask,
  SelectionSurface,
} from './render/mask/selections';
export {
  MediaCodecError,
  type MediaFile,
  type MediaLane,
  type MediaMix,
} from './render/media';
export { MEMORY_PERCENT } from './render/memory-budget';
export {
  type AnswerLook,
  type KnownAnswers,
  MODEL_NOT_ASKED,
  type ModelAnswer,
  type StepAnswer,
  slotOf,
} from './render/models/kept-answer';
export type { SpotsView } from './render/models/spots-view';
export type {
  AreaDraw,
  AreaExtent,
  AreaJob,
  AreaModifyJob,
  AreaReport,
  AreaShapeJob,
  BakeReport,
  BenchEngine,
  BenchResult,
  CountAsk,
  CountReport,
  DocumentReport,
  EdgesView,
  FrameKey,
  HowFar,
  MadeAs,
  MarkedView,
  MaskBytes,
  NoiseJob,
  OnPress,
  OutputReport,
  Painted,
  PaintedEdge,
  ParityResult,
  PartPicture,
  PartReport,
  ReachView,
  SampledJob,
  SourceAsk,
  SourceFound,
  StepFailure,
  StepJob,
  StepProgress,
  TraceJob,
} from './render/protocol';
export { seededRandom } from './render/random';
export {
  photoLies,
  photoSideOf,
} from './render/scene';
export {
  fitSide,
  PREVIEW_SIDE,
  previewScaleOf,
} from './render/screen/copy-sizes';
export type { DrawnOn } from './render/screen/drawn';
export { byColor, partReaches } from './render/screen/part-rules';
export { soFarName } from './render/screen/so-far';
export { readTipFile, tipAssets, tipFile } from './render/strokes/brush-tips';
export type { PaintedStroke } from './render/strokes/live-brush';
export type { LiveBending } from './render/strokes/live-warp';
export {
  isTraceStopped,
  type StopSignal,
  TraceStoppedError,
} from './render/tracer';
export {
  copiedThrough,
  copiesFrom,
  type Lay,
  landsFrom,
  laySaid,
} from './retouch/copied-through';
export {
  type DustSpeck,
  dustAt,
} from './retouch/dust';
export {
  type Circle,
  EYE_MOST,
  eyeCircle,
  eyeMark,
  pupilAt,
} from './retouch/eyes';
export {
  type BoxesOnScreen,
  type Cover,
  type Lifted,
  OnScreen,
  type OtherOnScreen,
  type SceneOnScreen,
  type StrokeLook,
  type StrokeOnScreen,
} from './retouch/on-screen';
export { landingOf } from './retouch/patch-area';
export type { PixelBox } from './retouch/pixels';
export {
  FLAT_PLANE,
  isFlatPlane,
  type PlaneEdges,
  planeFromCorners,
} from './retouch/plane';
export { MOST_PARTS, nearGroups } from './retouch/regions';
export { strokeBounds } from './retouch/strokes';
export {
  type ColorProp,
  type CurveProp,
  defaultsOf,
  givenProps,
  givenValue,
  type Heading,
  type LutProp,
  MAX_ARTBOARD_SIDE,
  type NumberProp,
  normalizeProps,
  normalizeValue,
  type Option,
  type PhotosProp,
  type PropSchema,
  type PropSet,
  type PropSpec,
  prop,
  type SelectProp,
  type SetsProp,
  type TextProp,
  type WrapObject,
} from './schema';
export type {
  AnswerJob,
  AnswerTo,
  AreaAnswer,
  AreaAsk,
  Paint,
} from './selection/answers';
export { CALC_BLENDS, type CalcBlend } from './selection/calculations';
export type { DepthMap } from './selection/depth';
export {
  type DepthFocus,
  type DepthSpan,
  depthNear,
  focusAt,
  focusIn,
  spanOf,
} from './selection/depth-focus';
export {
  type EdgeView,
  HALVINGS,
  halved,
  onScreen,
} from './selection/edge';
export { autoEdge } from './selection/edging/auto';
export {
  EDGE_BRUSHES,
  type EdgeBrush,
  type EdgeStroke,
} from './selection/edging/brushes';
export { clothAt } from './selection/edging/fringe';
export {
  type EdgeLook,
  edgeInPixels,
  featherInPixels,
  pictureFor,
  pictureWillDo,
  type SeenAt,
  seenAt,
  seenOver,
} from './selection/edging/seen-at';
export { EDGE_PAINTS, type EdgePaint } from './selection/edging/views';
export { horizonOf } from './selection/horizon';
export { thinLine } from './selection/line';
export { type FindWay, Magnet } from './selection/magnet';
export {
  type MagneticOptions,
  magneticPath,
} from './selection/magnetic';
export { type NamedThing, overlap } from './selection/named/found';
export {
  answerOf,
  strokeAsk,
} from './selection/objects';
export {
  PEOPLE_SIDE,
  type Person,
  personIn,
  splitPeople,
} from './selection/people';
export type { EdgePaintJob, EdgeShown } from './selection-worker/edging';
export {
  SPELLING_LANGUAGES,
  type SpellingLanguage,
  spellingLanguage,
  spellingLanguageOf,
} from './spell-worker/dictionaries';
export { alignAffine } from './stack/align';
export {
  type AutoBlendMethod,
  autoBlendMasks,
} from './stack/auto-blend';
export type { ShotsKind, ShotsRead } from './stack/kind';
export type { BevelKind } from './style/bevel';
export {
  CONTOURS,
  contourCurve,
} from './style/contour';
export type { EffectPart } from './style/effects';
export {
  type FoundSurface,
  faceOutline,
  findSurface,
  firstLaid,
  isFace,
  LAID_SIZE,
  type Laid,
  laidPlacement,
  normalizeLaid,
  type OnFace,
  offSurface,
  onLaid,
  onSurface,
  type Surface,
  type SurfaceXY,
  surfaceAspect,
  surfaceNumbers,
  surfaceOf,
} from './surface';
export {
  recolorMarkup,
  type SvgFilter,
} from './svg/import/filter';
export {
  paintColor,
  readSvg,
  type SvgDrawing,
  type SvgItem,
  type SvgMask,
  type SvgPaint,
  type SvgPart,
  type SvgPattern,
} from './svg/import/read';
export type {
  AnyTool,
  FormValues,
  ToolDefinition,
  ToolRequest,
} from './tool/define';
export {
  layerKindOf,
  layerTool,
  toolHandles,
  toolPlaces,
} from './tool/layer-tool';
export {
  boundKey,
  defaultValues,
  editRequest,
  fieldSpec,
  isBound,
  isFieldVisible,
  layersMade,
  materialize,
  propAt,
  startValues,
  valuesOf,
} from './tool/materialize';
export {
  MIN_TRACE_COLORS,
  speckOf,
  TRACE_COLORS,
  TRACE_DETAIL,
  TRACE_PRESETS,
  type TracePreset,
  type TraceSettings,
} from './trace/settings';
export type { TracedPicture } from './trace/trace';
export type {
  InstalledFace,
  LineSet,
  TypeRequest,
} from './type-worker/protocol';
export { markPath, placedPath, vectorArt } from './vector/drawing';
export {
  type BrushPiece,
  layerBrushPieces,
  layerMappedArt,
  layerStrokeOutline,
} from './vector/outline-stroke';
export type { LiveBend, LiveView, Told } from './warp/live';
export type { WarpWorkerMessage } from './warp-worker/protocol';
