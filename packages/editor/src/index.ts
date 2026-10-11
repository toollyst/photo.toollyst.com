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
  BOARD_TOOL,
  bakePhoto,
  canBake,
  commitFlow,
  duplicatePhoto,
  type FlowOutcome,
  freeWhereItWas,
  groupSpan,
  layerFrame,
  openProject,
  type Photo,
  type PhotoResults,
  photoPorts,
  projectFile,
  projectMaking,
  renderDocument,
  renderSteps,
  rowThumbUrl,
  type Selection,
  stepRows,
  usePhotoStore,
  zoneSpans,
} from './entities/photo';
// Samples: where they come from (the distribution registers a source).
export {
  cdnSampleSource,
  registerSampleSource,
  type Sample,
  type SampleSource,
  sampleSource,
} from './entities/sample';
// Works: what was done to each photo, kept without the photo (Home's Recent).
export {
  editedText,
  loadWorks,
  useWorksStore,
  type Work,
  whenText,
} from './entities/work';
// What several panels do with them.
export {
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
  groupBounds,
  useBrush,
} from './features/canvas-handles';
export {
  combineShapes,
  convertSelectedToPath,
  convertTextToShapes,
  editPath,
  joinPathLayers,
} from './features/combine-shapes';
export {
  ImageStage,
  useStageView,
  ZOOM_LEVELS,
  type ZoomTo,
  zoomStage,
} from './features/compare-view';
export {
  downloadAllPhotos,
  downloadSvg,
  exportedFile,
  fileFor,
  type ImageFormat,
  SAVE_FOR,
  type SaveFor,
} from './features/download-image';
export {
  bakeLayers,
  LAYER_KEYS,
  runLayerAction,
  useLayerShortcuts,
  usePicked,
} from './features/edit-steps';
export { tracePhoto } from './features/image-trace';
export {
  canMakeOne,
  handleMakeOne,
  makeOneWithMyPhoto,
  momentOf,
  noteAsked,
  pauseReplay,
  playReplay,
  putSampleOn,
  ReplayPicture,
  showMoment,
  startReplay,
  stopReplay,
  useReplayStore,
} from './features/making';
export {
  CANVAS_PRESETS,
  type CanvasBackground,
  canvasProblem,
  isPsdFile,
  MAX_CANVAS_SIDE,
  newCanvas,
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
} from './features/open-photo';
export {
  applyLook,
  isLook,
  quickGroupOf,
  recipeLink,
  removeLook,
  usePresetStore,
  useRecipeThumb,
} from './features/presets';
export { saveProject } from './features/project-file';
export {
  ProposalPreview,
  proposedDocument,
  useProposalCompare,
  useProposalStore,
} from './features/proposal';
export { reshapeFace } from './features/reshape-face';
export { openSample } from './features/samples';
export { FeedbackButton } from './features/send-feedback';
export {
  KnobForm,
  ToolForm,
} from './features/step-form';
export {
  forgetWork,
  noteEditedBy,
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
  type Locale,
  LocaleProvider,
  msg,
  rich,
  translate,
  useLocale,
  useLocalePath,
  useT,
} from './shared/i18n';
export { useExportRequest } from './shared/lib/export-request';
export {
  formatBytes,
  formatDimensions,
  shortenMiddle,
} from './shared/lib/format';
export { useIsPhone } from './shared/lib/hooks/use-phone';
export { isSupportedImage } from './shared/lib/image';
export {
  isModKey,
  isTypingTarget,
} from './shared/lib/keyboard';
export { holdingLeave } from './shared/lib/leave-holds';
export { cn } from './shared/lib/utils';
export {
  cancelModelDownload,
  downloadModel,
  type ModelDownload,
  type ModelState,
  modelStates,
  removeModel,
  updateModel,
  useModelDownloads,
} from './shared/models';
export {
  definePanel,
  type PanelDefinition,
  Place,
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
} from './shared/settings';
// The photo's stage: what is picked, dragged and shown for the selection.
export {
  type StageEdit,
  StageHandles,
  useNudgeKeys,
  useStageEdit,
} from './widgets/photo-stage';

// The panels still inside this package. Each leaves for a package of its own
// (packages/editor-*), and its line here goes with it.
