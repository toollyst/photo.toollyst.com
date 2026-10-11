// The editor: the workspace's shell (Quick and Pro), the photos' state and
// what the panels share. It knows no router, no platform and no panel: the
// distribution registers a host (links, images), a platform and the panels
// before it renders, and places the shell on its pages.
//
// This is the whole public API. The panels (packages/editor-*) build on it,
// the site's pages use a little of it (open a photo, see samples, take the
// tour), and nothing outside this package reaches inside. It is for client
// code: server components take the product's settings from `/config`.

// The photos: what is open, each photo's document and its results.
export {
  type Bake,
  type BakeOutcome,
  BITMAP_TOOL,
  BOARD_TOOL,
  bakePhoto,
  bakePixels,
  boardOf,
  canBake,
  commitFlow,
  createPhoto,
  drawsVectors,
  duplicatePhoto,
  type EditNote,
  type FlowOutcome,
  type Frame,
  freeWhereItWas,
  groupSpan,
  inGroup,
  inputAt,
  insertionIndex,
  isProjectFile,
  isStepLocked,
  isStepOn,
  layerCount,
  layerFrame,
  nodeOf,
  openProject,
  outputOf,
  type Photo,
  type PhotoResults,
  PROJECT_EXTENSION,
  photoPorts,
  projectFile,
  projectMaking,
  renderDocument,
  renderSteps,
  rowThumbUrl,
  type Selection,
  type Step,
  type StepRow,
  sourceFrame,
  stepHandles,
  stepRows,
  stepsAreHeavy,
  stepZone,
  usePhotoStore,
  useRenderedDocument,
  zoneSpans,
} from './entities/photo';
// Samples: where they come from (the distribution registers a source).
export {
  cdnSampleSource,
  emptySampleSource,
  loadSampleCatalog,
  registerSampleSource,
  type Sample,
  type SampleEntry,
  type SampleSource,
  sampleSource,
} from './entities/sample';
// Works: what was done to each photo, kept without the photo (Home's Recent).
export {
  editedText,
  loadWorks,
  useWorksStore,
  type Work,
  type WorkSource,
  whenText,
  worksKept,
} from './entities/work';
// What several panels do with them.
export {
  AddLayerMenu,
  addLayer,
  addLayerPreset,
  continuePath,
  drawPath,
  drawShape,
  paintStroke,
  placePictureFile,
  placePictureFromPicker,
  placeText,
  removeArea,
  retouchStroke,
} from './features/add-layer';
// Area selections and clipping masks; no screen offers them yet.
export {
  type AreaOutcome,
  clipLayers,
  copySelection,
  deleteInSelection,
  deselect,
  featherSelection,
  fillSelection,
  invertSelection,
  maskFromSelection,
  releaseClips,
  selectArea,
  selectionMask,
} from './features/area-selection';
export {
  BRUSH_SIZE,
  BrushHandles,
  boundsOf,
  CanvasPicker,
  drawnPlacement,
  type GroupChange,
  GroupHandles,
  groupBounds,
  LineHandles,
  lastInFrame,
  MaskTint,
  maskHandles,
  maskOverlayShown,
  PathHandles,
  placedItems,
  RectHandles,
  TransformHandles,
  useBrush,
  useMaskOverlay,
} from './features/canvas-handles';
export {
  COMBINE_OPS,
  combinableCount,
  combineShapes,
  convertSelectedToPath,
  convertTextToShapes,
  editPath,
  joinPathLayers,
  outlineProblemText,
  selectedShape,
  selectedText,
} from './features/combine-shapes';
export {
  ImageStage,
  type StageHand,
  type StageImage,
  type StageView,
  stageOf,
  useStageView,
  ZOOM_LEVELS,
  type ZoomTo,
  zoomStage,
} from './features/compare-view';
export {
  DownloadAllButton,
  DownloadButton,
  downloadAllPhotos,
  downloadOutput,
  downloadOutputTiles,
  downloadSvg,
  exportedFile,
  fileFor,
  type ImageFormat,
  outputFile,
  SAVE_FOR,
  type SaveFor,
  TileDownloads,
} from './features/download-image';
export {
  bakeLayers,
  CopyStepsButton,
  currentStepDrag,
  endStepDrag,
  GroupActions,
  LAYER_KEYS,
  type LayerAction,
  RowActions,
  runLayerAction,
  StepActions,
  startStepDrag,
  useLayerShortcuts,
  usePicked,
} from './features/edit-steps';
export { tracePhoto } from './features/image-trace';
export {
  canMakeOne,
  handleMakeOne,
  makeOneWithMyPhoto,
  makingOf,
  momentOf,
  noteAsked,
  pauseReplay,
  playReplay,
  putSampleOn,
  ReplayPicture,
  sampleFile,
  showMoment,
  startReplay,
  stopReplay,
  useReplayPicture,
  useReplayStore,
} from './features/making';
export {
  CANVAS_PRESETS,
  CANVAS_SIZES,
  type CanvasBackground,
  type CanvasSpec,
  canvasProblem,
  isPsdFile,
  MAX_CANVAS_SIDE,
  NewCanvasButton,
  newCanvas,
  OpenPhotoButton,
  openNewCanvas,
  openPhotoFiles,
  openPhotosFromPicker,
  openPsd,
  openSvg,
  openWork,
  PhotoDropzone,
  PickAgainDialog,
  type PsdOpened,
  pickPhotoFiles,
  putSvgOnPhoto,
  svgAssets,
  useNewCanvasStore,
  type WorkOpening,
} from './features/open-photo';
export {
  applyLook,
  applyPreset,
  applyQuickRecipe,
  combinesPhotos,
  copyRecipeLink,
  editQuickStep,
  isLook,
  PresetList,
  quickGroupOf,
  quickRecipeChanged,
  quickStepsOf,
  type RecipeThumb,
  recipeLink,
  removeLook,
  removeQuickRecipe,
  SavePresetButton,
  SavePresetDialog,
  setQuickStrength,
  type ThumbRecipe,
  toolOfRecipe,
  toolRecipe,
  type UserPreset,
  usePresetStore,
  useRecipeThumb,
} from './features/presets';
export { saveProject } from './features/project-file';
export {
  type Proposal,
  ProposalPreview,
  proposedDocument,
  useProposalCompare,
  useProposalStore,
} from './features/proposal';
export { reshapeFace } from './features/reshape-face';
export { openSample, openSampleById } from './features/samples';
export { FeedbackButton, useFeedbackStore } from './features/send-feedback';
export {
  CurveBackdrop,
  copyToolSnippet,
  KnobEnds,
  KnobForm,
  LayerInspector,
  PropControl,
  ToolForm,
} from './features/step-form';
export { UndoRedoButtons } from './features/undo-redo';
export {
  forgetWork,
  migratePhotoHistory,
  noteEditedBy,
  setWorksKept,
  useWorkSaveState,
  useWorkSaveText,
  type WorkSaveState,
} from './features/works';
// The shell and its panels.
export {
  goHome,
  StudioShell,
  showShelf,
  useHomeShelf,
} from './pages/studio';
// Small things everyone uses.
export { appConfig } from './shared/config/app';
export {
  type Host,
  type HostImageProps,
  type HostLinkProps,
  registerHost,
} from './shared/host';
export {
  type Locale,
  LocaleProvider,
  msg,
  rich,
  type Translate,
  translate,
  useLocale,
  useLocalePath,
  useT,
} from './shared/i18n';
export { requestExport, useExportRequest } from './shared/lib/export-request';
export {
  formatBytes,
  formatDimensions,
  formatImageType,
  percentChange,
  shortenMiddle,
  stripExtension,
} from './shared/lib/format';
export { useDelayed } from './shared/lib/hooks/use-delayed';
export {
  canvasToBlob,
  isSupportedImage,
  SUPPORTED_IMAGE_TYPES,
} from './shared/lib/image';
export { isModKey, isTypingTarget } from './shared/lib/keyboard';
export { useLabMode } from './shared/lib/lab';
export { holdingLeave, type LeaveHold } from './shared/lib/leave-holds';
export { COMPACT_QUERY, matchesQuery } from './shared/lib/use-media-query';
export { cn } from './shared/lib/utils';
export {
  cancelModelDownload,
  downloadModel,
  type ModelDownload,
  type ModelState,
  modelStates,
  modelsUsage,
  removeModel,
  updateModel,
  useModelDownloads,
} from './shared/models';
export {
  definePanel,
  type PanelDefinition,
  Place,
  type PlaceName,
  type PlaceProps,
  placeFilled,
  registerPanels,
} from './shared/panels';
// Settings: one dialog; a panel adds its sections and keys in its definition.
export {
  closeSettings,
  type KeyGroup,
  type KeyRow,
  openSettings,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  type SettingsSection,
  showSettingsSection,
  useSettings,
} from './shared/settings';
export { Panel, scrollAreaClass } from './shared/ui/panel';
// The photo's stage: what is picked, dragged and shown for the selection.
export {
  type StageEdit,
  type StageEditOptions,
  StageHandles,
  useNudgeKeys,
  useStageEdit,
} from './widgets/photo-stage';

// The panels still inside this package. Each leaves for a package of its own
// (packages/editor-*), and its line here goes with it.
