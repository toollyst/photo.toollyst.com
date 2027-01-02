export {
  addSamples,
  moveSample,
  removeSamples,
  SAMPLE_SIZES,
  samplesOf,
  setSampleSize,
} from './canvas/color-samples';
export {
  removeView,
  renameView,
  saveView,
  viewsOf,
} from './canvas/saved-views';
export { addScaleBar } from './canvas/scale-bar';
export {
  type AbrFile,
  type AbrLeft,
  type BrushGiven,
  brushesOfAbr,
  oldAbr,
  tipsOfAbr,
} from './files/abr';
export {
  cutToBytes,
  FILE_NAME_BYTES,
  fitFileName,
  fittedFileName,
  nameBytes,
} from './files/file-name';
export { photosSeen, sawTheSame, showTheSame } from './history/answer-seen';
export {
  answerKeys,
  answersAfter,
  answersIn,
  answersOn,
  answersUnsaid,
  type Drew,
  isAnswerKey,
  type ListedFor,
  layersDigest,
  listed,
  NO_ANSWERS,
  type PhotoAnswers,
  readAnswers,
  retargetAnswers,
  type StepAnswers,
} from './history/answers';
export {
  addFrame,
  animationOf,
  frameDocument,
  framePlan,
  frameStarts,
  moveFrame,
  opacityOf,
  removeFrame,
  setAnimation,
  setFrame,
  tweenFrames,
} from './motion/animation';
export { autoAlignFlow, autoBlendFlow } from './photo/auto-align';
export {
  findWordsFlow,
  type LineApart,
  lineApart,
  linesApart,
  settable,
  valuesInFont,
  wordsReadOf,
  wordsToText,
  wordsToTextFlow,
} from './photo/photo-words';
export {
  BLEMISH_SENSITIVITY,
  BLEMISHES,
  blemishStep,
  blemishStroke,
  findBlemishesFlow,
  healBlemishes,
  sortBlemishes,
} from './retouch/blemishes';
export {
  DUST,
  DUST_SENSITIVITY,
  dustFlow,
  dustStep,
  dustStroke,
  findDustFlow,
  healDust,
} from './retouch/dust';
export { healedBy, type Mark } from './retouch/marks';

// A photo's document (steps, groups, selection) and every way to read and
// edit it, as pure functions. The editor's store commits what these return;
// the AI's tools (director-tools) call the same ones. Nothing here knows
// about a store, React, the render worker or MCP.

export {
  type AreaChange,
  type AreaFill,
  type AreaMask,
  answerJob,
  areaAsKept,
  areaAsMade,
  areaFillFor,
  areaJob,
  areaLooks,
  areaMaskFor,
  areaPath,
  areaSeen,
  askNow,
  type Combine,
  clearArea,
  copyArea,
  copyPlan,
  eraseInArea,
  erasePlan,
  fillArea,
  invertArea,
  mapSelection,
  maskValues,
  maskWithArea,
  modifyArea,
  nudgeArea,
  type StrokeLocation,
  selectAgain,
  selectArea,
  shownEnd,
  simpleAreaMask,
  strokeBand,
  transformSelection,
} from './area/area';
export {
  areaBox,
  shownBox,
} from './area/area-box';
export { drawnArea } from './area/area-drawn';
export {
  autoEdgeOf,
  beforeEdge,
  changeEdge,
  clearEdge,
  dropHair,
  type EdgeNow,
  edgeGround,
  edgeKept,
  edgeNow,
  edgePicture,
  featherArea,
  findHair,
  hairNow,
  isEdgeRefined,
  isEdgeReshaped,
  paintEdge,
} from './area/area-edge';
export { drawPieces, piecesToDraw } from './area/area-keep';
export {
  asKept,
  covers,
  drawnOf,
  type KeptPicture,
  lacksPicture,
  underEdge,
} from './area/area-kept';
export { USUAL_MARGIN } from './area/area-margin';
export {
  askNoise,
  noiseJob,
  type PhotoSize,
  withNoise,
} from './area/area-noise';
export {
  CLEAN_ALL,
  maskedStepOf,
  maskIdOf,
} from './area/area-out';
export {
  type AreaAim,
  type AreaUse,
  type AreaUses,
  areaUses,
  type UseOn,
} from './area/area-uses';
export {
  type EraseBy,
  eraseSelectedFlow,
  type FillBy,
  fillAroundFlow,
  layHereFlow,
  layMasked,
  placeOfUse,
  removeBackgroundFlow,
} from './area/area-work';
export {
  type Brushed,
  brushArea,
  brushFlow,
  type SelectBrush,
  strokeGround,
} from './area/brushed-area';
export { channelView } from './area/channel-view';
export {
  addPixelChannels,
  type CalcSource,
  calculations,
  deleteChannel,
  loadChannel,
  renameChannel,
  saveChannel,
} from './area/channels';
export { cropToRect, cropToSelectionFlow } from './area/crop-selection';
export { decontaminateColors } from './area/decontaminate';
export { type FillMargin, marginOf, withMargin } from './area/fill-margin';
export {
  fillSteps,
  fillsAs,
  saidHoles,
} from './area/fills-seen';
export { sourceAsk, sourceAskOf } from './area/find-source';
export {
  type Hole,
  holesOf,
  holeValues,
  piecesTouch,
  stepHoles,
  strokePiece,
} from './area/holes';
export {
  MAGNETIC_SIDE,
  type MagneticLassoInput,
  type MagneticPenInput,
  magneticLassoFlow,
  magneticPenFlow,
} from './area/magnetic-lasso';
export { addMatting } from './area/matting';
export {
  changePick,
  lastPick,
  type PickMade,
  pickFlow,
  retakeFlow,
  thingsCalled,
} from './area/pick';
export { type PictureOn, pictureOn } from './area/picture-on';
export {
  brushMargin,
  strokeMargin,
  withStrokeMargin,
} from './area/stroke-margin';
export { hasBlankBottom, holdsPhotos, isOneColor } from './bottom';
export {
  type ArtboardSide,
  addArtboardBeside,
  copyArtboards,
  drawArtboard,
  heldArtboards,
  holdArtboards,
  layOutArtboards,
  moveArtboards,
  onArtboards,
  orderArtboard,
  removeArtboards,
  sizeArtboards,
  withArtScaled,
} from './canvas/artboard-moves';
export {
  ARTBOARD_GAP,
  ARTBOARDS_TOOL,
  addArtboard,
  artboardAt,
  artboardGrid,
  artboardIndex,
  artboardsOf,
  CANVAS_TOOL,
  type CanvasSize,
  canvasSize,
  editArtboard,
  removeArtboard,
  resizeCanvas,
  setArtboards,
} from './canvas/artboards';
export { canvasChange } from './canvas/canvas-change';
export { canvasMap } from './canvas/canvas-map';
export {
  type CropFrame,
  cropOf,
  cropShown,
  isFramed,
  setCrop,
  startCropOver,
  straightenTo,
  type TurnEdges,
  turnEdges,
} from './canvas/crop';
export {
  cropGround,
  sameDrawn,
} from './canvas/crop-ground';
export { type ExpandFill, expandCanvas } from './canvas/expand';
export { fitArtboard, revealAll } from './canvas/fit-canvas';
export {
  addGuides,
  addSlants,
  allGuides,
  type GuideLayout,
  guideAngle,
  guidePlace,
  guidesFromLayers,
  layerBounds,
  layoutGuides,
  moveGuide,
  removeGuides,
  setGrid,
  setGuide,
  setMeasure,
  setRulerZero,
  snapSceneOf,
} from './canvas/guides';
export {
  enlarged,
  type ImageSizePlan,
  type ImageSizing,
  imageSizePlan,
  imageSizing,
  insertBeforeSizing,
  RESIZE_TOOL,
  type SizeSet,
  setImageSize,
  UPSCALE_TOOL,
  withoutSizing,
} from './canvas/image-size';
export {
  drawnPlacement,
  type LayoutFinding,
  type LayoutItem,
  layoutFindings,
  type PictureAspect,
  type PlacedItem,
  placedItems,
  shownPlacement,
  showsThrough,
} from './canvas/layout';
export {
  addCountGroup,
  addCounts,
  changeCountGroup,
  clearCounts,
  measuredInUnits,
  measureLine,
  moveCount,
  removeCount,
  straightenAlong,
} from './canvas/measure';
export {
  addRecords,
  areaValues,
  countsMeasured,
  lineValues,
  type Measured,
  measureUnitOf,
  partValues,
  recordKeys,
  recordsCsv,
  removeRecords,
  renameRecord,
  setMeasureScale,
} from './canvas/measure-records';
export { type MoveNotice, moveNotice } from './canvas/move-notice';
export {
  attachToPlane,
  type PerspectiveChange,
  type PlanePlacement,
  releasePerspective,
  setPerspectiveGrid,
} from './canvas/perspective';
export {
  aspectText,
  type Corners,
  cornersProblem,
  perspectiveCropOf,
  removePerspectiveCrop,
  setPerspectiveCrop,
  shapeOfCorners,
  underPerspective,
  WHOLE_CORNERS,
} from './canvas/perspective-crop';
export {
  type PlaceNumbers,
  type PlacePoint,
  placeNumbers,
  setPlaceNumbers,
} from './canvas/place-numbers';
export {
  cropFrame,
  hasPlacedLayers,
  keepLayers,
  picturesNow,
  pixelMap,
  type Reframe,
  reframeArea,
  reframeStep,
  reframeSteps,
  reframeValue,
  settleOn,
} from './canvas/reframe';
export {
  assetRender,
  type LayerBox,
  layerPart,
  type SliceFile,
  sliceFilesOf,
  sliceLayer,
  sliceRender,
  sliceStepsOf,
} from './canvas/slice-files';
export {
  addAssets,
  addSlice,
  changeSlice,
  copySlices,
  divideSlices,
  moveSlices,
  removeSlices,
  type SliceInput,
  setSliceScales,
  sliceScalesOf,
  slicesFromGuides,
  slicesOf,
} from './canvas/slices';
export {
  createTrimMarks,
  type TrimMarks,
  trimMarksOf,
  trimMarksPath,
} from './canvas/trim-marks';
export {
  NOT_TURNED,
  onItsSide,
  seenPoint,
  type Turn,
  type TurnBy,
  takenPoint,
  turnedBy,
  turnOf,
} from './canvas/turn';
export { turnPhoto } from './canvas/turns';
export {
  type WholeUnder,
  wholeOf,
} from './canvas/whole';
export type {
  CountGroup,
  DataSet,
  DocumentLayout,
  DocumentLibrary,
  DocumentVariable,
  DocumentVariables,
  FontFile,
  LayerComp,
  LayerMark,
  MeasureKey,
  MeasureRecord,
  PhotoDocument,
  PlacedGuide,
  PlacedSlant,
  SavedChannel,
  SavedView,
  Selection,
  Slice,
  SliceScale,
  Step,
  StepGroup,
  Swatch,
  VariableKind,
} from './document';
export { HOLDS, type Hold, LAYER_MARKS } from './document';
export {
  allKept,
  chained,
  type Edit,
  KEPT,
  keptOf,
  mixValues,
  photoFields,
  replaceStep,
  sameArea,
  sameKept,
  sameSteps,
  settle,
  validSelection,
  withoutSteps,
} from './edit';
export {
  addBoard,
  cloneGroup,
  copySteps,
  duplicate,
  editStepProp,
  editStepProps,
  groupIntoBoard,
  insertStep,
  moveIntoBoard,
  removeGroup,
  removeStep,
  setPassThrough,
  setToolProp,
  toggleGroup,
  toggleLock,
  toggleStep,
  ungroup,
  updateStepValues,
} from './edits';
export {
  clippedIds,
  FEATURE_GROUPS,
  FEATURES,
  type Feature,
  type FeatureContext,
  type FeatureTarget,
  type FeatureTargets,
  featuresFor,
  featureTargets,
  getFeature,
  layerHolding,
  wholeLayerId,
} from './features';
export { bitsRender } from './files/bits-render';
export {
  BOOK_LAYOUTS,
  BOOK_SIZES,
  type BookPage,
  type BookSettings,
  type BookText,
  bookPages,
  DEFAULT_BOOK,
  isCutNear,
  normalizeBookSettings,
} from './files/book';
export {
  type CellProblem,
  linkColumn,
  nameRowsBy,
  putDataSheet,
  removeSheet,
  rowProblems,
  type SheetLayer,
  setSheetCell,
  sheetLayers,
} from './files/data-sheet';
export {
  type Anchor,
  DEFAULT_EXPORT,
  DEFAULT_WATERMARK,
  EXPORT_PRESETS,
  type ExportedShot,
  type ExportPreset,
  type ExportSettings,
  type ExportStep,
  exportColorSpace,
  exportExtension,
  exportedBoards,
  exportedInfo,
  exportedShot,
  exportFileName,
  exportSize,
  exportSizing,
  exportSteps,
  infoOfAll,
  type KeptLogo,
  LEAST_SCREEN_SCALE,
  MOST_SCREEN_SCALE,
  type NameFacts,
  normalizeExportSettings,
  SCREEN_SCALE_SETS,
  type ScreenScale,
  screenRuns,
  type Watermark,
  watermarkBox,
  withKeptLogo,
} from './files/export-settings';
export {
  type MetadataPreset,
  presetChange,
  readMetadataPreset,
  withMetadataPreset,
  withoutMetadataPreset,
} from './files/metadata-presets';
export {
  DEFAULT_PRINT,
  gridOfAll,
  LEAST_TRACKING,
  LEAST_TYPE_SIZE,
  MOST_TRACKING,
  normalizePrintSettings,
  onPaper,
  PAPERS,
  type PaperName,
  PRINT_TEMPLATES,
  type PrintPage,
  type PrintPhoto,
  type PrintSettings,
  type PrintSlot,
  type PrintUnit,
  placeInCell,
  printCells,
  printPageSize,
} from './files/print';
export {
  PAPER_NAMES,
  type PrintCheck,
  paperSize,
  printCheck,
} from './files/print-check';
export { printPages } from './files/print-pages';
export {
  blendFromPsd,
  blendToPsd,
  canvasBlendFromPsd,
  type PsdFile,
  type PsdLayer,
  type PsdLinkedFile,
  type PsdPixels,
  type PsdPlaced,
} from './files/psd';
export { psdInOwnColors } from './files/psd-colors';
export {
  type PsdExportLayer,
  type PsdExportSmart,
  patternPictures,
  psdExportPlan,
  smartCorners,
  smartCrop,
} from './files/psd-export';
export { smartFiltersToPsd } from './files/psd-filters';
export {
  deepLayerFloats,
  deepMaskFloats,
  eightBit,
  importPsdLayers,
  maskAlpha,
  type PsdPicture,
  pixelsBox,
  psdFont,
  psdLayers,
  psdLutBytes,
  psdPixelBits,
  psdPixels,
} from './files/psd-import';
export { hasBuiltPaths, withPlainPaths } from './files/psd-paths';
export { patternsToWrite } from './files/psd-pattern';
export { shapeToPsd } from './files/psd-shape';
export {
  type PsdSmart,
  smartPlacement,
} from './files/psd-smart';
export {
  blendIfFromPsd,
  blendIfToPsd,
  styleFromPsd,
  styleToPsd,
} from './files/psd-style';
export {
  DEFAULT_SLIDESHOW,
  fittedToMusic,
  MAX_SLIDE,
  MIN_SLIDE,
  normalizeSlideshowSettings,
  SLIDESHOW_TEMPLATES,
  type Slide,
  type SlideshowSettings,
  type SlideText,
  slideAt,
  slideshowLength,
  slideshowSlides,
  type TitleSlide,
} from './files/slideshow';
export {
  addDataSet,
  applyDataSet,
  changeDataSet,
  dataSetOf,
  defineVariable,
  importDataSets,
  removeDataSet,
  removeVariable,
  renameVariable,
} from './files/variables';
export {
  DEFAULT_WEB_GALLERY,
  type GalleryPhoto,
  normalizeWebGallerySettings,
  type WebGallerySettings,
  webGalleryExports,
  webGalleryPages,
} from './files/web-gallery';
export {
  type AreaRetouch,
  areaRetouchFlow,
  bakeFlow,
  cleanEdgeFlow,
  combineFlow,
  copyFlow,
  defineBrushFlow,
  eraseFlow,
  type Flow,
  type FlowProblem,
  fillFlow,
  isFlowProblem,
  maskedLayerFlow,
  maskFlow,
  type PhotoPorts,
  type PixelsAround,
  type Prepared,
  patternFlow,
  type SkyPicture,
  selectionPathFlow,
  strokeSelectionFlow,
  thenEdit,
  toPathFlow,
} from './flows';
export {
  type ActionChange,
  type ActionCommand,
  type ActionSummary,
  type AskedAgain,
  actionAssets,
  actionLooks,
  actionSetsLight,
  actionSummary,
  changeActionCommand,
  changedAction,
  commandValues,
  type FindPorts,
  lostCommands,
  moveActionCommand,
  type PhotoAction,
  type Played,
  type PlayOn,
  playAction,
  playFlow,
  type RecordedEdit,
  readActions,
  recordCommand,
  recordCommands,
  removeActionCommand,
  type SkippedCommand,
} from './history/actions';
export { foundBy } from './history/again';
export {
  type BeforeAfterPage,
  type BeforeAfterSettings,
  beforeAfterPage,
  DEFAULT_BEFORE_AFTER,
  normalizeBeforeAfter,
} from './history/before-after';
export {
  type DocumentDiff,
  diffDocuments,
} from './history/diff';
export {
  asBefore,
  broughtBack,
  goneTo,
  type History,
  type LeftEdits,
  leftOn,
  NO_HISTORY,
  putBack,
  wasThere,
  wayOf,
  wentTo,
  withEdit,
  withoutEdits,
} from './history/history';
export type { EditNote, HistoryEntry } from './history/history-entry';
export {
  type DrawnWith,
  HistoryLog,
  type KeptHistory,
} from './history/history-log';
export {
  changesBy,
  historyWords,
  labelWords,
  NAMED_LABELS,
  nameWords,
  type OwnWords,
} from './history/history-words';
export {
  makingAssets,
  readMaking,
  savedMaking,
} from './history/making';
export { rebaseDraft } from './history/rebase';
export { replayChange } from './history/replay';
export {
  keepOpened,
  mapSnapshotSteps,
  namedSnapshots,
  nextSnapshotName,
  openedAlone,
  openedLayers,
  pictureSnapshot,
  putBackSnapshot,
  readSnapshots,
  removeSnapshot,
  renameSnapshot,
  restoreSnapshot,
  type SavedSnapshot,
  type Snapshot,
  savedSnapshots,
  snapshotAssets,
  snapshotLayerCounts,
  snapshotLayers,
  snapshotNow,
  snapshotSteps,
  takeSnapshot,
} from './history/snapshot';
export {
  type HistoryState,
  type NoState,
  type StateUse,
  statePicture,
} from './history/state-picture';
export {
  DOCUMENT_VERSION,
  documentText,
  isOtherVersion,
  NEWER_VERSION,
  OLDER_VERSION,
  readDocument,
  type SavedDocument,
  savedDocument,
} from './history/version';
export {
  modelOver,
  pictureWithout,
  type Reset,
  resetEdit,
} from './history/without';
export {
  documentBetween,
  followedView,
  type ReplayMoment,
  type ReplayView,
  replayFrames,
  replayMoments,
} from './history/work-video';
export {
  aloneJobs,
  cutOrFilled,
  drawsVectors,
  jobOf,
  jobsOf,
  runsModel,
  samePicture,
  samePictureUpTo,
  stepRefs,
  stepsAreHeavy,
  waitsForModel,
} from './jobs';
export {
  type Alignment,
  type AlignOptions,
  alignSteps,
  placedBox,
  spacingOf,
  thingsOf,
} from './layers/align';
export {
  type Arrangement,
  type ArrangeOptions,
  arrangeSteps,
  readingOrder,
} from './layers/arrange';
export {
  blendProblem,
  blendSteps,
  blendValue,
  MAX_BLEND_STEPS,
} from './layers/blend';
export {
  EVEN,
  PACED,
  type Pace,
  type Paced,
  paceHandles,
  withPaceHandle,
} from './layers/blend-pace';
export {
  COLLAGE_LAYOUTS,
  COLLAGE_SHAPES,
  type CollageSettings,
  collagePages,
  collageRoom,
  DEFAULT_COLLAGE,
  normalizeCollage,
} from './layers/collage';
export {
  applyComp,
  type CompUses,
  changeComp,
  compMissing,
  compNow,
  moveComp,
  removeComp,
  saveComp,
} from './layers/comps';
export { artworkBox, originalBox } from './layers/copies';
export {
  isLift,
  isThing,
  takesFringe,
} from './layers/draws';
export {
  type Element,
  elementAlone,
  elementAssets,
  elementEdited,
  elementFile,
  elementOf,
  followElement,
  placeElement,
  readElement,
} from './layers/elements';
export {
  drawnJob,
  drawnOn,
  FIT_KINDS,
  type FitKind,
  fitLayerOf,
  fitsOf,
  fitToBackground,
  isFitted,
  layerToFit,
  setFit,
} from './layers/fit-background';
export {
  effectLayersFlow,
  type FlattenPart,
  flattened,
  flattenFlow,
  hasEffectLayers,
} from './layers/flatten-effects';
export {
  fillFrame,
  frameOf,
  makeFrame,
} from './layers/frames';
export {
  type GlobalLight,
  globalLightOf,
  setGlobalLight,
} from './layers/global-light';
export {
  applyGraphicStyle,
  changeGraphicStyle,
  defineGraphicStyle,
  graphicStylesOf,
  strayedFromStyle,
  unlinkGraphicStyle,
} from './layers/graphic-style';
export {
  addInstance,
  breakInstance,
  copyLinked,
  INSTANCE_TOOL,
  setNineSlice,
} from './layers/instance';
export { layerCanvas } from './layers/layer-canvas';
export {
  type CopiedEffects,
  changeLayerEffects,
  copyLayerEffects,
  EFFECT_ORDER,
  type EffectAt,
  hasEffects,
  type LayerEffect,
  type LayerEffectsChange,
  layerEffects,
  litEffects,
} from './layers/layer-effects';
export {
  duplicateLayers,
  holdLayers,
  holdsOf,
  isLayerLocked,
  type LayerMix,
  lockLayers,
  markLayers,
  markOf,
  mixLayers,
  mixOfLayer,
  mixOfNode,
  nameFor,
  nameLayer,
  removeLayers,
  showLayers,
  shownAs,
  shownNow,
  showOnly,
} from './layers/layer-list';
export {
  dropLayersOn,
  dropsOn,
  type LayerDrop,
  type LayerPlace,
  moveLayers,
  moveLayersBy,
} from './layers/layer-moves';
export { layerName } from './layers/layer-name';
export {
  type LayerNode,
  layerTree,
  nodePath,
  startsOpen,
  withFolds,
} from './layers/layer-tree';
export { addLayer, nextLayerName, placePicture } from './layers/layers';
export {
  type BlendSpacing,
  blendWay,
  changeLiveBlend,
  endLiveBlend,
  type LiveBlend,
  liveBlendOf,
  makeLiveBlend,
} from './layers/live-blend';
export { isHeld, type Kept as KeptBack, withinLocks } from './layers/locks';
export {
  type LayWhere,
  layFlow,
  layOn,
  MOCKUP_STRENGTH,
  type Mockup,
  type MockupBlend,
  type MockupChange,
  makeMockup,
  mockupOf,
  setLaid,
  setMockup,
  takeOffFace,
} from './layers/mockup';
export { onlyPicture } from './layers/only-picture';
export { pasteElement, pasteInAreaFlow, pasteOnPages } from './layers/paste';
export { placePath } from './layers/place';
export { readAnew } from './layers/read-anew';
export { replaceContents } from './layers/replace-contents';
export { SAME_BY, type SameBy, sameAs } from './layers/same';
export {
  instanceParts,
  overrideInstance,
  overridesOf,
  resetInstance,
} from './layers/symbol-overrides';
export {
  applySymbolism,
  type SprayInput,
  SYMBOLS_TOOL,
  type SymbolismInput,
  sprayLayerSymbols,
} from './layers/symbols';
export { isThingStep } from './layers/thing-step';
export { type Tidied, tidyLayers, type Untidy, untidy } from './layers/tidy';
export { isTied, tiedWith, tieLayers, untieLayers } from './layers/ties';
export {
  type GroupTransform,
  placedBounds,
  transformBox,
  transformSteps,
  turnedBounds,
  unionOf,
  withLinked,
} from './layers/transform';
export {
  type EachTransform,
  transformAgain,
  transformEach,
  transformOf,
  transformOne,
} from './layers/transform-each';
export { toWholePixels } from './layers/whole-pixels';
export {
  addCollection,
  type Collection,
  type CollectionRow,
  collectionItems,
  collectionRows,
  collectWorks,
  type HandCollection,
  inOwnOrder,
  isHand,
  isSet,
  isSmart,
  moveCollection,
  type NewCollection,
  orderWorks,
  readCollections,
  removeCollection,
  renameCollection,
  setSmartFilter,
  withoutWorks,
} from './library/collections';
export {
  type CullReason,
  type CullRules,
  type CullVerdict,
  cullPhotos,
  cullVerdict,
  faceReasons,
} from './library/culling';
export {
  duplicateGroups,
  type KeptPhoto,
  mayBeOne,
} from './library/duplicates';
// Lightroom's library: stars, flags, labels, keywords, a file's metadata,
// finding photos and collections; snapshots; syncing chosen settings.
export { type FileFocus, type FocusPlace, focusNow } from './library/focus';
export {
  CLOCKS,
  geotagItems,
  readTrack,
  TRACK_GAP,
  type TrackPoint,
  trackClock,
  trackPlace,
} from './library/geotag';
export {
  KEYWORD_SET_SIZE,
  type KeywordSet,
  keepKeywordSet,
  readKeywordSets,
} from './library/keyword-sets';
export {
  broaderKeywords,
  exportedKeywords,
  type KeywordChange,
  type KeywordEntry,
  keywordEntry,
  keywordPath,
  readKeywordFile,
  readKeywordList,
  removeKeyword,
  renameKeywordIn,
  setKeyword,
  writeKeywordFile,
} from './library/keywords';
export {
  type CaptureTimeChange,
  COLOR_LABELS,
  type ColorLabel,
  captureTimes,
  changeInfo,
  distanceKm,
  type FileMetadata,
  type Flag,
  filterItems,
  type GeoPoint,
  INFO_TEXTS,
  type InfoChange,
  type InfoText,
  isEmptyInfo,
  type LibraryItem,
  MAX_RATING,
  MAX_TEXT,
  matchesFilter,
  NO_INFO,
  type PhotoFilter,
  type PhotoInfo,
  placeOf,
  readFilter,
  readInfo,
  shownTaken,
  shownText,
  takenAt,
  takenOf,
  uniqueKeywords,
} from './library/library';
export {
  joinCollections,
  joinKeywords,
  joinPeople,
  joinStacks,
  type LibraryLists,
  listsOf,
} from './library/library-file';
export {
  type KeywordRow,
  keywordRows,
  keywordsLike,
  keywordsNearby,
  type SharedInfo,
  type SharedText,
  sharedInfo,
} from './library/library-info';
export {
  LIBRARY_SORTS,
  type LibraryFacet,
  type LibraryFacets,
  type LibraryOrder,
  type LibrarySort,
  libraryFacets,
  monthTaken,
  sortItems,
  startsDown,
} from './library/library-view';
export {
  fromMap,
  isOnMap,
  kmPerPixel,
  leastZoom,
  type MapSize,
  type MapView,
  mapOf,
  mapRound,
  onMap,
  placesUnder,
  pullMap,
  ringOnMap,
  scaleLength,
  settleView,
  worldOf,
  worldWidth,
  zoomMap,
} from './library/map';
export { readPlace } from './library/place-text';
export {
  changedSince,
  type PublishedFolder,
  type PublishedPhoto,
  readPublished,
  withPublished,
} from './library/published';
export { type RenamedPhoto, renamedPhotos } from './library/rename';
export { photoOfScan, scanBox, scanNames } from './library/scan';
export {
  followLibrary,
  freeName,
  LIBRARY_KINDS,
  type LibraryEntry,
  type LibraryFiles,
  type LibraryKind,
  type LibraryUpdate,
  leaveLibrary,
  libraryEntries,
  libraryMark,
  libraryPart,
  libraryUpdates,
  linkedToLibrary,
  mergeLibrary,
  ownCopyOf,
  readLibrary,
  removeFromLibrary,
  type SharedItems,
  saveToLibrary,
  takeFromLibrary,
} from './library/shared-library';
export {
  autoStack,
  expandStack,
  leaveStacks,
  MAX_STACK_GAP,
  moveToTop,
  type PhotoStack,
  readStacks,
  type StackedItem,
  stackedItems,
  stackWorks,
  unstack,
} from './library/stacks';
export {
  type ArrivingFile,
  arrivalsIn,
  readWatched,
  WATCH_SETTINGS,
  type WatchedFolder,
  type WatchSettings,
  WHOLE_MS,
} from './library/watched';
export {
  clippedBy,
  clippedLayers,
  clipSourceId,
  clipTo,
  maskStepOf,
  releaseClip,
  unitLayer,
} from './mask/clip';
export {
  type LeaningMask,
  leaningMask,
  placeLeaningMask,
} from './mask/leaning-mask';
export {
  changeMaskPart,
  liveMaskFromSelection,
  liveMaskOf,
  maskShape,
  modifyMask,
} from './mask/live-mask';
export {
  askedOfRow,
  askedOfShort,
  askedWith,
  askMask,
  changeMaskFlow,
  coverMaskFlow,
  cutoutName,
  cutoutStart,
  foundMaskFor,
  hasLooseEdge,
  isMaskShort,
  keepEdgesFlow,
  keptSelection,
  type LookIn,
  looksIn,
  maskAssets,
  maskJob,
  maskPartFlow,
  PART_LABELS,
  refindFlow,
  refineDoc,
  refineMask,
  refineMaskFlow,
  selectionPartFlow,
  selectMaskFlow,
  underMask,
} from './mask/mask-found';
export {
  changeMask,
  layerMaskId,
  type MaskStart,
  maskHost,
  maskTarget,
  selectMask,
  withoutMask,
} from './mask/mask-host';
export {
  linkMask,
  maskMoved,
  maskShapes,
  maskShapesBox,
  maskStays,
} from './mask/mask-moved';
export {
  emptied,
  type MaskNow,
  type MaskRow,
  type MaskStroke,
  maskArea,
  maskEdit,
  maskNow,
  maskRows,
  type RowChange,
  rowAt,
  strokesSince,
  withoutRow,
  withPart,
  withRow,
  withStroke,
} from './mask/mask-parts';
export { sentStep } from './mask/mask-sent';
export {
  type NotOnlyBelow,
  type OnlyBelow,
  type OnlyBelowHow,
  onlyBelow,
  setOnlyBelow,
} from './mask/only-below';
export { partInFront } from './mask/part-in-front';
export {
  clipSpan,
  easeKeys,
  type KeyRef,
  keyAt,
  keyMoments,
  moveClips,
  moveKeys,
  removeKeys,
  trimClip,
} from './motion/clips';
export {
  clipGaps,
  clipOf,
  closeGaps,
  detachSound,
  type MediaClip,
  mediaClips,
  removeClips,
  setClipSound,
  setClipSpeed,
  splitClips,
} from './motion/media-clips';
export {
  animateLayers,
  ENTRIES,
  type Entry,
  type Moves,
  STAYS,
  type Stay,
} from './motion/moves';
export {
  type FinePiece,
  finePieces,
  framePieces,
  type PieceState,
  type PlayFilm,
  type PlayPiece,
  pieceAt,
  pieceInFrame,
  playPieces,
} from './motion/playback';
export {
  AUDIO_TOOL,
  addMotion,
  audioMix,
  MOTIONS,
  type Motion,
  momentKey,
  placeAudio,
  placeVideo,
  setKey,
  setTimeline,
  setTrack,
  type Timeline,
  type TrackChange,
  timelineDocument,
  timelineOf,
  timelinePlan,
  VIDEO_TOOL,
  videoMoments,
} from './motion/timeline';
export {
  addTransition,
  TRANSITIONS,
  type Transition,
  type TransitionChange,
} from './motion/transitions';
export {
  AUTO_PARTS,
  type AutoPart,
  type AutoValues,
  autoHeld,
  autoSettingsFlow,
  setAutoValues,
} from './photo/auto-settings';
export {
  type Bending,
  type BendKind,
  bend,
  bendingLayer,
  type PlacedPin,
  pinStroke,
  placedPins,
  roundOfPin,
  withoutPicture,
  withoutStayingMask,
} from './photo/bending';
export {
  BODY_DEFAULTS,
  BODY_SETTINGS,
  BODY_TOOL,
  type BodySettings,
  bodyFlow,
  bodySettingsAfter,
  bodyShapeOf,
  bodyStepFor,
  changedBody,
  type FoundBody,
  headOf,
  orderBodies,
  reshapeBody,
} from './photo/body';
export { type ColorTablePlan, colorTablePlan } from './photo/color-table';
export {
  BLUR_TOOL,
  byDepth,
  depthBlurFlow,
  depthFocusFlow,
  depthFocusOf,
  depthFocusProps,
  depthJob,
  type FocusOn,
  isDepthBlur,
  isUnfocused,
} from './photo/depth-focus';
export {
  applyDevelopPreset,
  type DevelopPreset,
  type DevelopPresetEntry,
  developPresetAssets,
  developPresetOf,
  type KeptDevelopPreset,
  PRESET_PARTS,
  putSettings,
  readDevelopPreset,
} from './photo/develop-presets';
export {
  ADJUST_TOOL,
  type DevelopKey,
  type DevelopOn,
  developOn,
  heldFor,
  leftOvers,
  toolOfValue,
} from './photo/develop-values';
export {
  addLiquifyStrokes,
  bentBox,
  distortStep,
  type FlipAxis,
  flipSteps,
  isBendable,
  isLiquifyStep,
  isTurned,
  LIQUIFY_TOOL,
  resetTransform,
  skewSteps,
  warpStep,
} from './photo/distort';
export {
  type EdgesFound,
  type EdgesSaid,
  edgesKeep,
  findEdges,
  setEdges,
} from './photo/edge-stretch';
export {
  type ExposurePorts,
  exposureOf,
  type MatchedExposure,
  MEASURE_SIDE,
  matchExposureFlow,
  photoLight,
  setExposure,
} from './photo/exposure';
export {
  changedSettings,
  EYE_SETTINGS,
  FACE_DEFAULTS,
  FACE_SETTINGS,
  FACE_TOOL,
  type FaceSettings,
  type FoundFace,
  faceFlow,
  faceSettingsAfter,
  faceSettingsOf,
  faceShapeOf,
  faceStepFor,
  facesMove,
  orderFaces,
  RIGHT_EYE_SETTINGS,
  reshapeFace,
  SKIN_SETTINGS,
} from './photo/face';
export {
  type FlatAmounts,
  flatFieldOf,
  PAPER_WHITE_RAW,
  paperDocument,
  setFlatField,
} from './photo/flat-field';
export {
  CAMERA_RANGE,
  cameraBy,
  EYE_LEVEL,
  groundFlow,
  groundOf,
  metersOf,
  realSizeFlow,
  type Stands,
  setGround,
  sizeTo,
  TALL_RANGE,
} from './photo/ground';
export {
  type LensBy,
  levelByLens,
  type StandBy,
  type StandSaid,
  type Stood,
  standByGathered,
  stoodValues,
  uprightAsked,
} from './photo/lens-gathered';
export {
  keptLensOf,
  lensProfileOf,
  type ProfileAmounts,
  setLensProfile,
} from './photo/lens-profile';
export {
  canStand,
  type Guide,
  guidesOf,
  lensLevelDocument,
  levelBy,
  levelDocument,
  MOST_GUIDES,
  type Perspective,
  type PerspectiveSliders,
  seenSliders,
  setPerspective,
  standByGuides,
  takenSliders,
  wallsDocument,
} from './photo/lens-stand';
export { type LutPlace, lutPlace, putLut, takeLutOff } from './photo/lut';
export { MATCH_TOOL, setMatchReference } from './photo/match';
export {
  DEFAULT_MERGE,
  MERGE_KINDS,
  type Merged,
  type MergeKind,
  type MergeSettings,
  mergedName,
  mergeStep,
  normalizeMerge,
  readMerged,
  referenceOf,
  stopsOf,
} from './photo/merge';
export { noiseIsLate } from './photo/noise-first';
export {
  NUDGE_KEYS,
  type NudgeKey,
  type Nudges,
  nudged,
  nudgeSteps,
} from './photo/nudge';
export {
  type EyesFrom,
  type EyesOpened,
  type OpenEyesPorts,
  openEyesFlow,
  openedEyesStep,
} from './photo/open-eyes';
export {
  DEBLUR_TOOL,
  DENOISE_TOOL,
  GRADING_TOOL,
  GRAIN_TOOL,
  GRAY_TOOL,
  type HeldOwn,
  heldOwn,
  isGrayedOut,
  isOwnTool,
  isSwitched,
  LUT_TOOL,
  MIXER_TOOL,
  maskOf,
  measuredSettings,
  NOISE_TOOL,
  ownEnd,
  ownIndex,
  ownPlace,
  ownSettings,
  ownStep,
  ownSteps,
  ownStepsByTool,
  ownStepsOf,
  POINT_COLOR_TOOL,
  SHARPEN_TOOL,
} from './photo/own';
export {
  pickPointColor,
  switchGray,
  switchOwn,
  turnOffAll,
} from './photo/own-color';
export {
  type OwnValue,
  ownValue,
  releaseOwn,
  resetOwnValues,
  startOver,
} from './photo/own-values';
export {
  type FaceBox,
  type FaceGroup,
  type FaceRef,
  groupFaces,
  keepWorks,
  mergePeople,
  NO_PEOPLE,
  nameFaces,
  type PeopleIndex,
  type Person,
  peopleIn,
  peopleList,
  putFaces,
  readPeople,
  removeFaces,
  removePerson,
  renamePerson,
  suggestedPerson,
  type TaggedFace,
  unnamedGroups,
  unnameFaces,
} from './photo/people';
export {
  keptPerson,
  type PersonKept,
  personOf,
} from './photo/person';
export {
  type StraightenWay,
  straightenWarp,
} from './photo/perspective-warp';
export {
  ASSIGN_TOOL,
  CROP_TOOL,
  isPhotoSideTool,
  LENS_TOOL,
  PERSPECTIVE_CROP_TOOL,
  TURN_TOOL,
  WIDE_ANGLE_TOOL,
} from './photo/photo-side';
export {
  cameraRawFlow,
  developRawEdit,
  type RawSettings,
  rawStep,
} from './photo/raw';
export {
  type EyePlace,
  type EyeSettings,
  type EyesMarked,
  type EyesOf,
  eyesOf,
  RED_EYE_TOOL,
  type RedEyePorts,
  redEyeFlow,
  redEyeStep,
  unmarkEye,
} from './photo/red-eye';
export {
  ALL_SKY,
  changeSky,
  isSkyHeld,
  removeSky,
  SKY_LINES,
  type SkyChange,
  type SkyIn,
  type SkyValues,
  skyFlow,
  skyIn,
  skyOf,
  skyPicture,
  skyPlace,
  skyReach,
} from './photo/sky-in';
export {
  replaceSky,
  type SkyPixels,
  type SkyReplacement,
} from './photo/sky-replacement';
export {
  type AutoSync,
  carriedChanges,
  carryChanges,
  copyAll,
  type LeftBehind,
  leftBehind,
  SYNC_PARTS,
  type SyncPart,
  syncPartOf,
  syncPartsOf,
  syncSettings,
} from './photo/sync';
export {
  type PickedPoint,
  type PickedWhiteBalance,
  type WhiteBalancePorts,
  whiteBalanceFlow,
} from './photo/white-balance';
export {
  setWideLens,
  setWideLines,
  WIDE_WAYS,
  type WideLine,
  type WideWay,
  wideAngleStep,
  wideCurve,
  wideLines,
} from './photo/wide-lines';
export {
  photosRead,
  retargetAssets,
  retargetPhotos,
  retargetStep,
} from './photo-refs';
export {
  BOARD_TOOL,
  boardOf,
  correctionsOn,
  groupChain,
  groupDepth,
  groupSpan,
  groupSteps,
  groupWithin,
  inGroup,
  inZoneOrder,
  isStepLocked,
  isStepOn,
  keepIndex,
  listedAs,
  onlyThingOn,
  onlyThings,
  ownStepOf,
  RAW_TOOL,
  type StepRow,
  selectedThing,
  stepOf,
  stepRows,
  stepZone,
  zoneSpans,
} from './read';
export {
  BOX_STARTS,
  boxResets,
  type ChangedValue,
  changedValues,
  isResettable,
  KEPT_NAMES,
  KEPT_TYPES,
  ownValues,
  RESET_TEXTS,
  RESET_TYPES,
  resetStepValues,
} from './reset';
export {
  type Bake,
  type Baked,
  type BakedEffect,
  type BakePlan,
  BITMAP_TOOL,
  bakeLayers,
  bakePlan,
  brushAssets,
  canBake,
  documentAssets,
  libraryAssets,
  mergeReachesUnder,
  NotKept,
  stepAssets,
} from './retouch/bake';
export {
  type BrushArtKey,
  layBrushArt,
  layGraphDesign,
} from './retouch/brush-art';
export {
  type BrushPreset,
  brushesOf,
  brushPreset,
  brushTipRender,
  removeBrush,
  saveBrush,
} from './retouch/brushes';
export {
  eraseStrokes,
  holeKey,
  takeBackErased,
} from './retouch/erase';
export {
  type EraseStrokes,
  eraseInsteadFlow,
  eraseStrokesFlow,
  takeBackFlow,
} from './retouch/erase-flow';
export {
  historyBrushFlow,
  historyLayer,
  historyPicture,
  paintedKey,
} from './retouch/history-brush';
export {
  brushOnPhoto,
  paintedAllOver,
  paintedOn,
  paintShowsPlain,
  paintStroke,
  strokesOn,
  underPaint,
} from './retouch/paint';
export {
  isFound,
  layPatch,
  movePatch,
  type Patching,
  type PutDown,
  patchMarks,
  putDownAs,
  shapePatch,
} from './retouch/patching';
export {
  type PaintedPattern,
  type PatternStrokes,
  paintPattern,
  patternOn,
  patternPainted,
} from './retouch/pattern-brush';
export {
  addRetouch,
  addStrokes,
  contentAwareFill,
  FILL_FEATHER,
  isRetouchStep,
  NEW_FILL,
  type PatchMode,
  patchArea,
  RETOUCH_KINDS,
  type RetouchKind,
} from './retouch/retouch';
export { copiesElsewhere, strokeMarks } from './retouch/retouch-marks';
export {
  changeStroke,
  dropStroke,
  type FromPhoto,
  fromPhotoOf,
  markedLayers,
  moveSource,
  type PaintedOn,
  type PaintKind,
  paintedArea,
  paintedLayers,
  paintRetouch,
  planeOf,
  type StrokeKind,
  type StrokeSource,
  strokeGoesOn,
  strokesOf,
  takeBackPainted,
} from './retouch/retouch-paint';
export {
  placeFor,
  type RetouchAim,
  type RetouchOn,
  retouchOn,
  strokesPlace,
  thingsOver,
} from './retouch/retouch-place';
export {
  eraseShape,
  paintHoles,
  paintStrokesFlow,
} from './retouch/retouch-strokes';
export {
  mixedKeys,
  type Painting as PaintingOf,
  paintingKey,
  paintingOf,
  paintLayers,
  spreadOver,
} from './spread';
export { stepLayers } from './step-layers';
export {
  checkSpelling,
  type FindOptions,
  findText,
  type Misspelling,
  placesIn,
  replacePlaces,
  replaceText,
  type Speller,
  type SpellingOptions,
  type TextPlace,
  wordsOf,
} from './text/find-text';
export {
  addFontFile,
  fontFileOf,
  fontFilesOf,
  fontFileValue,
  installedFontValue,
  removeFontFile,
  setFontVariations,
  setInstalledFont,
} from './text/font-files';
export {
  fillWords,
  SAMPLE_WORDS,
  type SampleWords,
} from './text/sample-words';
export {
  type AreaTypeOptions,
  addTextBox,
  boxOnPhoto,
  putTextInShape,
  removeTextBox,
  setAreaTypeOptions,
  setTextBox,
  textBoxes,
  threadText,
  unthreadText,
} from './text/text-flow';
export {
  indentItem,
  listItemAt,
  makeList,
} from './text/text-lists';
export {
  setTextLook,
  TEXT_BOX_COLOR,
  TEXT_LOOKS,
  type TextLook,
  textLookOf,
} from './text/text-look';
export {
  convertTextToPath,
  putTextOnPath,
  takeTextOff,
  textStepProps,
} from './text/text-path';
export {
  applyTextStyle,
  atItsSize,
  defineTextStyle,
  editText,
  findInText,
  removeTextStyle,
  type StyleChange,
  setLetterSize,
  setTabStops,
  sizesIn,
  styleLetters,
  styleParagraphs,
  styleText,
  type TextStyleKind,
  touchType,
  typeText,
} from './text/text-style';
export {
  textStyleFrom,
  textStyleHere,
} from './text/text-style-here';
export {
  setTextWrap,
  withWraps,
} from './text/text-wrap';
export {
  changeCase,
  changeDigits,
  DIGITS,
  type Digits,
  fontsInText,
  hasDigits,
  replaceFont,
  type SmartPunctuation,
  type SomeLetters,
  smartPunctuation,
  type TextCase,
  type UsedFont,
} from './text/type-menu';
export {
  type AppearanceChange,
  appearanceOf,
  appearanceRows,
  editAppearance,
  moveAppearanceRow,
  takesAppearance,
} from './vector/appearance';
export {
  builtFlow,
  type ShapeParts,
  shapeBuilderFlow,
} from './vector/build-shapes';
export {
  canClipFile,
  clippingStepOf,
  openClippingPath,
  photoClippingPath,
  setClippingPath,
} from './vector/clipping-path';
export {
  type ColorChange,
  colorSettings,
  setColorSettings,
} from './vector/color';
export { colorsOf } from './vector/colors';
export {
  type CustomShapePreset,
  customShape,
  customShapesOf,
  defineCustomShape,
  type PlaceShapeInput,
  placeCustomShape,
  removeCustomShape,
} from './vector/custom-shapes';
export {
  type DrawnShape,
  drawShape,
  pointsOn,
  type ShapeInput,
  shapeLines,
} from './vector/draw-shape';
export {
  type BlobInput,
  blobBrushFlow,
  type CurvatureInput,
  curvatureFlow,
  type EraseInput,
  eraseDrawnFlow,
  eraseShapesFlow,
  type Freehand,
  type PencilInput,
  pencilFlow,
  type ShaperInput,
  shaperFlow,
} from './vector/freehand';
export {
  type GradientColor,
  type GradientIn,
  gradientBetween,
  gradientColors,
  setGradientColors,
  turnedGradient,
  withGradientColor,
  withoutGradientColor,
} from './vector/gradient-colors';
export {
  addMeshLines,
  changeMeshPoint,
  createGradientMesh,
  GRADIENT_MESH_TOOL,
  type MeshHighlight,
} from './vector/gradient-mesh';
export { cssOf } from './vector/layers-css';
export { drawLines, type LineToolInput, linesPath } from './vector/line-tools';
export {
  changedEffects,
  type EffectsChange,
  editEffects,
  envelopeDistort,
  expandAppearance,
  hasLiveOutline,
  isBrushed,
  makeWithTopObject,
  type PuppetPin,
  puppetWarp,
  takesEffects,
  takesEnvelope,
  takesPins,
} from './vector/live-effects';
export {
  expandLivePaint,
  isLivePaintStep,
  LIVE_PAINT_TOOL,
  livePaintLines,
  livePaintOf,
  losesInLivePaint,
  makeLivePaint,
  paintFace,
  releaseLivePaint,
  setLivePaintGap,
  strokeEdge,
} from './vector/live-paint';
export {
  fillWithPattern,
  makePattern,
  type PatternFill,
  patternSurround,
  patternsMade,
  showPattern,
} from './vector/make-pattern';
export {
  changeOnPath,
  lineAmong,
  type ObjectsOnPath,
  type OnPathOptions,
  objectsOnPathOf,
  putOnPath,
  releaseFromPath,
} from './vector/objects-on-path';
export {
  type LayerLines,
  type LoadedLines,
  layerLines,
  linesToLoad,
} from './vector/outlines';
export {
  type CleanUpParts,
  cleanUp,
  divideBelowFlow,
  type GridSplit,
  splitIntoGrid,
} from './vector/path-menu';
export {
  frameOutline,
  knifeFlow,
  type OffsetSettings,
  offsetFlow,
  outlineStrokeFlow,
  pathfinderFlow,
  type SimplifySettings,
  simplifyFlow,
  smoothFlow,
} from './vector/path-ops';
export {
  addAnchorPoints,
  averagePoints,
  editPathPoints,
  erasePaths,
  extendPath,
  joinAlong,
  joinPaths,
  type LiquifyDrag,
  lineOnPicture,
  liquifyPaths,
  type PathDrag,
  type PathPointAt,
  type PathPointEdit,
  pathOnPicture,
  pathStepOf,
  putPathOnPicture,
  smoothPaths,
} from './vector/path-points';
export {
  convertToPath,
  isCombinable,
  isShapeStep,
  makeCompoundPath,
  outlineOf,
  propsOf,
  releaseCompoundPath,
  replaceWithPath,
  shapeOutlines,
} from './vector/paths';
export {
  colorsUsed,
  type Recolor,
  recolor,
  recolorFrom,
  recolorSteps,
} from './vector/recolor';
export { REPEAT_TOOL, repeatLayer, repeatOn } from './vector/repeat';
export {
  addInkTint,
  type InkChange,
  inkColor,
  inksOf,
  isOverprinted,
  markInks,
  setOverprint,
  setSwatchInk,
  withoutBlack,
  withoutInks,
} from './vector/spot-inks';
export {
  pathStrokes,
  type StrokePathInput,
  strokePath,
} from './vector/stroke-path';
export {
  fontForFamily,
  importSvgLayers,
  svgPictures,
} from './vector/svg-import';
export {
  addHarmony,
  addSwatch,
  addSwatches,
  applySwatch,
  applySwatchToText,
  changeSwatch,
  removeSwatch,
} from './vector/swatches';
export {
  type ArtPlace,
  artworkFor,
  layArt,
  setThreeD,
  type ThreeDChange,
  takesThreeD,
} from './vector/three-d';
export {
  addTrace,
  TRACE_NAME,
  type Traced,
  type TraceRequest,
  tracedPoints,
  traceFlow,
  traceJob,
} from './vector/trace';
