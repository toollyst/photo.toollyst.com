// The editor: the studio's shell, the photos' state and
// what the panels share. It knows no router, no platform and no panel: the
// distribution registers a host (links, images), a platform and the panels
// before it renders, and places the shell on its pages.
//
// This is the whole public API. The panels (packages/editor-*) build on it,
// the site's pages use a little of it (words, links), and nothing
// outside this package reaches inside. It is for client
// code: server components take the product's settings from `/config`.

// The LUTs the person keeps on this device.
export {
  groupKey,
  groupName,
  type KeptLut,
  keptLut,
  keptLuts,
  type LutSection,
  lutSections,
  smallLutOf,
  starLut,
  useLutLibrary,
} from './entities/lut';
// The photos: what is open, each photo's document and its results.
export {
  areaBytes,
  autoSync,
  type Bake,
  type BakeOutcome,
  BOARD_TOOL,
  bakePhoto,
  type CameraData,
  canBake,
  commitFlow,
  duplicatePhoto,
  type FlowOutcome,
  failureIn,
  failureSaid,
  follow,
  followingProgress,
  frameSettled,
  freeWhereItWas,
  groupSpan,
  isRawPhoto,
  isReference,
  isStepLocked,
  isStepOn,
  layerFrame,
  levelsOf,
  lookAtCameraData,
  type NotDrawn,
  notDrawnSaid,
  openedSmallerNote,
  openedSmallerOf,
  openProject,
  originalSize,
  ownPictureOf,
  type Photo,
  type PhotoResults,
  photoDocument,
  photoOrigin,
  photoPorts,
  photoThumbUrl,
  pictureAfter,
  pictureAspect,
  pictureWith,
  projectFile,
  type RenderTelling,
  readCameraDataAgain,
  renderDocument,
  renderSteps,
  retryNotDrawn,
  rowThumbs,
  rowThumbUrl,
  type Selection,
  setAutoSync,
  stepPictureSoon,
  stepRows,
  undrawnOf,
  useCameraData,
  useNotDrawn,
  useOriginalSize,
  useOwnPicture,
  usePhotoStore,
  useStepPicture,
  useStepPictureNow,
  zoneSpans,
} from './entities/photo';
// Works: what was done to each photo, kept without the photo (Home's Recent).
export {
  editedText,
  loadWorks,
  useWorksStore,
  type Work,
  whenText,
} from './entities/work';
export {
  actionFromHistory,
  changeAction,
  removeAction,
  savedAction,
  savedActions,
  startRecording,
  stopRecording,
} from './features/actions';
// What several panels do with them.
export {
  addInstance,
  addLayer,
  continuePath,
  drawPath,
  drawShape,
  fillWithPictureFile,
  paintStroke,
  patchPhotoArea,
  placePictureFile,
  placePictureFromPicker,
  placeText,
  removeArea,
  replaceContentsWithFile,
  retouchStroke,
  spraySymbols,
  symbolismStroke,
} from './features/add-layer';
// Illustrator's Appearance; no screen offers it yet.
export { changeAppearance } from './features/appearance';
// Area selections (drawn by hand, their mask, what they are used for) and
// clipping masks.
export {
  type AreaOutcome,
  type By,
  calculate,
  changePicked,
  clipLayers,
  copySelection,
  cropToSelection,
  deleteChannel,
  deleteInSelection,
  deselect,
  drawAgain,
  EdgeFinder,
  type EdgeLook,
  featherSelection,
  fillSelection,
  findAgain,
  findArea,
  getThing,
  type HeldMask,
  itemsOf,
  loadSelection,
  maskFromSelection,
  measureSelection,
  modifySelection,
  type PictureRead,
  PictureSays,
  passObject,
  pushBetween,
  pushSelection,
  type ReadThing,
  releaseClips,
  renameChannel,
  retakePicked,
  retouchSelection,
  type SelectionBox,
  saveSelection,
  selectAllHere,
  selectArea,
  selectByHand,
  selectionHolds,
  selectionMask,
  stopFinding,
  strokeSelection,
  THINGS,
  type Thing,
  transformSelection,
  type Undrawn,
  useFinding,
  useSelectionBox,
  useSelectionMask,
  useShownPicture,
  useUndrawnOf,
  withThing,
} from './features/area-selection';
export {
  BRUSH_KEYS,
  BRUSH_SIZE,
  BrushHandles,
  boundsOf,
  groupBounds,
  RectHandles,
  setBrush,
  useBrush,
} from './features/canvas-handles';
// Proof Colors and the gamut warning: a view's color table; no screen yet.
export { proofStep, setPrinterProfile } from './features/color-proof';
export {
  addAnchorPointsTo,
  averagePathPoints,
  bendWithEnvelope,
  blendShapes,
  buildShapes,
  changeEffects,
  cleanUpPhoto,
  combineShapes,
  convertTextToShapes,
  divideObjectsBelow,
  drawBlob,
  drawCurvature,
  drawMagneticPen,
  drawPencil,
  drawShaper,
  editPath,
  erasePathLayers,
  eraseShapes,
  expandShape,
  intertwineShapes,
  joinPathLayers,
  joinWithScrub,
  knifeShapes,
  liquifyPathLayers,
  liveBlend,
  offsetShape,
  outlineStroke,
  puppetWarpShapes,
  simplifyShape,
  smoothPathLayers,
  smoothShape,
  splitShapesIntoGrid,
} from './features/combine-shapes';
export {
  ImageStage,
  panStage,
  type StageView,
  useStageView,
  ZOOM_LEVELS,
  type ZoomTo,
  zoomStage,
} from './features/compare-view';
export { definePattern } from './features/define-pattern';
export {
  downloadAllPhotos,
  downloadGallery,
  downloadPhotos,
  downloadSlices,
  downloadSvg,
  type ExportedPhotoFile,
  exportedFile,
  exportPhotos,
  exportPreset,
  exportPresets,
  fileFor,
  galleryPhotos,
  type ImageFormat,
  lastExportSettings,
  removeExportPreset,
  SAVE_FOR,
  type SaveFor,
  type SliceFile,
  saveExportPreset,
  sliceFiles,
} from './features/download-image';
export {
  bakeLayers,
  LAYER_KEYS,
  pickSame,
  runLayerAction,
  selectOne,
  useLayerShortcuts,
  usePicked,
} from './features/edit-steps';
// Find and Replace, Check Spelling, Change Case, Smart Punctuation and
// Find Font through a photo's text. No screen yet.
export {
  changeTextCase,
  checkPhotoSpelling,
  dictionaryFor,
  findInPhoto,
  fontsInPhoto,
  forgetWord,
  learnedWords,
  learnWord,
  punctuateText,
  replaceFontIn,
  replaceInPhoto,
} from './features/find-text';
export { tracePhoto } from './features/image-trace';
export {
  applyLensProfile,
  type FoundProfile,
  findLensProfiles,
  type ProfileProblem,
  photoLensProfile,
  profileProblemText,
} from './features/lens-profile';
export {
  keepInSharedLibrary,
  type LibraryItems,
  removeFromSharedLibrary,
  saveToSharedLibrary,
  sharedLibrary,
  sharedLibraryItems,
  takeFromSharedLibrary,
} from './features/libraries';
export {
  CANVAS_PRESETS,
  type CanvasBackground,
  type CanvasSpec,
  canvasLayout,
  canvasProblem,
  isFontFile,
  isPdfFile,
  isPsdFile,
  MAX_CANVAS_SIDE,
  newCanvas,
  openAudio,
  openBeside,
  openFont,
  openNewCanvas,
  openPdfFiles,
  openPhotoFiles,
  openPhotosFromPicker,
  openPsd,
  openSvg,
  openVideo,
  openWork,
  PHOTO_EXTENSIONS,
  PickAgainDialog,
  type PsdOpened,
  pickPhotoFiles,
  pickPhotoFolder,
  putSvgOnPhoto,
  svgAssets,
  useNewCanvasStore,
} from './features/open-photo';
export {
  bookPhotos,
  downloadBook,
  downloadPrint,
  downloadSlideshow,
  printPhotos,
  slideshowPhotos,
} from './features/print-photos';
export { saveProject } from './features/project-file';
export {
  ProposalPreview,
  proposedDocument,
  useProposalCompare,
  useProposalDrawing,
  useProposalStore,
} from './features/proposal';
export { recolorLayers } from './features/recolor';
export { reshapeBody } from './features/reshape-body';
export { reshapeFace } from './features/reshape-face';
export { FeedbackButton } from './features/send-feedback';
export {
  historyBrush,
  keepPhotoSnapshots,
  photoSnapshots,
  removePhotoSnapshot,
  renamePhotoSnapshot,
  restorePhotoSnapshot,
  takePhotoSnapshot,
} from './features/snapshots';
export { photoSpots, spotView } from './features/spots';
export {
  CHANNEL_NAMES,
  CurveBox,
  CurveGraph,
  CurvePointFields,
  HexInput,
  type Points,
  pointOf,
  RESET_ROOM,
  ResetButton,
  resetSettings,
  Setting,
  SettingGroupSection,
  SettingRows,
  setGroupsOpen,
  ToolForm,
  tablesBefore,
  useOpenGroups,
  ValueRow,
  withChannel,
  withPointAt,
  withPointMoved,
} from './features/step-form';
export {
  deleteSwatch,
  editSwatch,
  newSwatch,
  swatchOnLayers,
  swatchOnLetters,
} from './features/swatches';
export {
  type AutoResult,
  autoPhotoSettings,
  type ExposureMatch,
  matchTotalExposures,
  pickWhiteBalance,
  syncPhotoSettings,
} from './features/sync-settings';
export {
  deleteTextStyle,
  installedFonts,
  putTextStyle,
  saveTextStyle,
  styleTextParagraphs,
  styleTextRange,
  typeInText,
  variableFontAxes,
} from './features/text-style';
// Undo and Redo as a person means them: what is still being done first.
export { redoHere, undoHere } from './features/undo-redo';
// Lightroom's library over the works: stars, flags, labels, keywords, a
// file's metadata, finding photos, collections, stacks, virtual copies,
// settings synced into works that aren't open, People view. No screen yet.
export {
  applyMetadataPreset,
  applyPresetTo,
  autoStackPhotos,
  broaderOf,
  changePhotoCollections,
  changePhotoInfo,
  changePhotoPeople,
  changePhotoStacks,
  collectionPhotos,
  collectPhotos,
  createCollection,
  cullLibraryPhotos,
  developPreset,
  developPresets,
  editCaptureTime,
  expandPhotoStack,
  findPeopleInPhotos,
  findPhotos,
  flagPhotos,
  forgetWork,
  geotagPhotos,
  keepDevelopPreset,
  keepMetadataPresets,
  keywordList,
  type LibraryPhoto,
  labelPhotos,
  libraryPhotos,
  metadataPreset,
  metadataPresets,
  moveToStackTop,
  noteEditedBy,
  peopleByPhoto,
  photoCollections,
  photoMetadata,
  photoPeople,
  photoStacks,
  ratePhotos,
  readForCulling,
  removeCollection,
  removeDevelopPreset,
  removeFromStack,
  removeLibraryKeyword,
  removeMetadataPreset,
  renameCollection,
  saveMetadataPreset,
  setLibraryKeyword,
  setSmartCollection,
  stackedPhotos,
  stackPhotos,
  syncWorkSettings,
  unstackPhotos,
  virtualCopy,
} from './features/works';
// The shell and its panels.
export {
  closePhoto,
  goHome,
  StudioShell,
  switchPhoto,
} from './pages/studio';
// Small things everyone uses.
export { appConfig } from './shared/config/app';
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
// The keymap: a panel lists its keys in its definition; every handler asks
// `keyCommand` for its commands, and labels follow the person's bindings.
export {
  AREA_KEYS,
  formatKey,
  type KeyCommand,
  type KeyGroup,
  type KeyRow,
  keyCommand,
  keyLabel,
  keyReleases,
  PHOTO_KEYS,
  useKeyLabels,
} from './shared/keymap';
export { isAudioFile } from './shared/lib/audio';
export { useExportRequest } from './shared/lib/export-request';
export { fileWithoutPlace } from './shared/lib/file-place';
export {
  formatBytes,
  formatDimensions,
  shortenMiddle,
} from './shared/lib/format';
export { useDelayed } from './shared/lib/hooks/use-delayed';
export { useLinger } from './shared/lib/hooks/use-linger';
export { useIsPhone } from './shared/lib/hooks/use-phone';
export { isRaw, isSupportedImage } from './shared/lib/image';
export {
  behindModal,
  isModKey,
  isTypingTarget,
} from './shared/lib/keyboard';
export { holdingLeave } from './shared/lib/leave-holds';
export { cn } from './shared/lib/utils';
export { isVideoFile } from './shared/lib/video-frames';
export {
  cancelModelDownload,
  deviceAbilities,
  downloadModel,
  getModels,
  type ModelDownload,
  type ModelState,
  type ModelsNeed,
  modelStates,
  modelsHere,
  removeModel,
  stopModels,
  updateModel,
  useModelDownloads,
  useModelsNeed,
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
  openSettings,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  type SettingsSection,
} from './shared/settings';
// The tools a hand uses on the photo: each registered once, one in hand.
export {
  addPiece,
  changePieces,
  dropPieces,
  type EscapeOf,
  finishPieces,
  type HeldTool,
  heldTool,
  keepBack,
  lendTool,
  type OnceTool,
  putDown,
  registerTools,
  SELECT,
  selectionChanged,
  type Tool,
  type ToolGroup,
  type ToolStageProps,
  takeTool,
  toggleTool,
  toolCommand,
  toolKeys,
  toolOf,
  toolOfCommand,
  tools,
  undoPiece,
  useEscape,
  useHasBack,
  useHeldTool,
  usePieces,
  useTools,
  useUndonePieces,
} from './shared/tools';
// A sheet from the bottom of a phone, for what floats on a larger screen.
export { PhoneSheet } from './shared/ui/phone-sheet';
// What the photo offers now (doc's featuresFor) and running one by id.
export {
  type FeatureId,
  type FeatureInput,
  type FeatureInputs,
  isRunnable,
  type LayerFeatureInput,
  playActionOn,
  pressFeature,
  runFeature,
  useFeatures,
} from './widgets/features';
export {
  type ImportOptions,
  type ImportResult,
  importFolder,
  importPhotos,
} from './widgets/import-photos';
export {
  addLutFiles,
  addLutFolder,
  findLutFile,
  LUT_BROWSER,
  type LutPlaceOf,
  loadLutLibrary,
  noteLutUsed,
  openLut,
  putLutOn,
  takeLutsOut,
} from './widgets/luts';
// The photo's stage: what is picked, dragged and shown for the selection.
export {
  type StageEdit,
  StageHandles,
  useNudgeKeys,
  useStageEdit,
} from './widgets/photo-stage';

// The panels still inside this package. Each leaves for a package of its own
// (packages/editor-*), and its line here goes with it.
