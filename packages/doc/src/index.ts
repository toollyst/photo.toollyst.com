// A photo's document (steps, groups, selection) and every way to read and
// edit it, as pure functions. The editor's store commits what these return;
// the AI's tools (director-tools) call the same ones. Nothing here knows
// about a store, React, the render worker or MCP.

export { type Alignment, alignSteps, placedBox } from './align';
export {
  type AreaChange,
  type AreaMask,
  areaFillFor,
  areaJob,
  areaMaskFor,
  areaPath,
  type Combine,
  clearArea,
  copyArea,
  copyPlan,
  eraseInArea,
  erasePlan,
  featherArea,
  fillArea,
  invertArea,
  maskValues,
  maskWithArea,
  modifyArea,
  selectArea,
  simpleAreaMask,
} from './area';
export {
  type Arrangement,
  type ArrangeOptions,
  arrangeSteps,
} from './arrange';
export {
  ARTBOARD_GAP,
  ARTBOARDS_TOOL,
  addArtboard,
  artboardAt,
  artboardGrid,
  artboardIndex,
  artboardsOf,
  CANVAS_TOOL,
  type CanvasAnchor,
  canvasSize,
  editArtboard,
  freeArtboardName,
  growCanvas,
  removeArtboard,
  resizeCanvas,
  setArtboards,
} from './artboards';
export {
  type Bake,
  type Baked,
  type BakePlan,
  BITMAP_TOOL,
  bakeLayers,
  bakePlan,
  canBake,
  stepAssets,
} from './bake';
export {
  deleteChannel,
  loadChannel,
  MAX_CHANNELS,
  renameChannel,
  saveChannel,
} from './channels';
export {
  clippedBy,
  clippedLayers,
  clipSourceId,
  clipTo,
  maskStepOf,
  releaseClip,
} from './clip';
export {
  type DocumentDiff,
  diffDocuments,
  type EditedStep,
} from './diff';
export {
  addLiquifyStrokes,
  distortStep,
  type FlipAxis,
  flipSteps,
  isBendable,
  isLiquifyStep,
  LIQUIFY_TOOL,
  skewSteps,
  warpStep,
} from './distort';
export type {
  PhotoDocument,
  SavedChannel,
  Selection,
  Step,
  StepGroup,
} from './document';
export {
  chained,
  type Edit,
  mixValues,
  photoFields,
  replaceStep,
  sameArea,
  sameChannels,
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
  moveGroup,
  moveGroupTo,
  moveStep,
  ownStep,
  removeGroup,
  removeStep,
  removeTools,
  renameGroup,
  setToolProp,
  toggleGroup,
  toggleLock,
  toggleStep,
  ungroup,
  updateStepValues,
} from './edits';
export {
  changedSettings,
  FACE_DEFAULTS,
  FACE_SETTINGS,
  FACE_TOOL,
  type FacePorts,
  type FaceSettings,
  type FaceSkin,
  type FoundFace,
  faceFlow,
  faceShapeOf,
  faceStepFor,
  isFaceStep,
  orderFaces,
  reshapeFace,
  SKIN_SETTINGS,
} from './face';
export {
  FEATURE_GROUPS,
  FEATURES,
  type Feature,
  type FeatureTarget,
  type FeatureTargets,
  type FeatureUse,
  featuresFor,
  featureTargets,
  getFeature,
} from './features';
export {
  bakeFlow,
  combineFlow,
  copyFlow,
  eraseFlow,
  type Flow,
  type FlowProblem,
  fillFlow,
  isFlowProblem,
  maskFlow,
  type PhotoPorts,
  type Prepared,
  toPathFlow,
} from './flows';
export {
  aloneJobs,
  drawsVectors,
  isHeavyJob,
  jobOf,
  jobsOf,
  stepRefs,
  stepsAreHeavy,
} from './jobs';
export { addLayer, nextLayerName, placePicture } from './layers';
export {
  drawnAspect,
  drawnPlacement,
  type LayoutFinding,
  type LayoutItem,
  layoutFindings,
  type PictureAspect,
  type PlacedItem,
  placedItems,
} from './layout';
export {
  type Making,
  type MakingStep,
  makingAssets,
  readMaking,
  type SavedMaking,
  savedMaking,
} from './making';
export {
  isStrokedStep,
  type MadePiece,
  type OffsetSettings,
  offsetEdit,
  offsetFlow,
  outlineStrokeEdit,
  outlineStrokeFlow,
  pathfinderFlow,
  replaceWithPieces,
  reshapedPath,
  type SimplifySettings,
  simplifyFlow,
  smoothFlow,
} from './path-ops';
export {
  editPathPoints,
  extendPath,
  joinPaths,
  type PathPointEdit,
  pathStepOf,
} from './path-points';
export {
  convertToPath,
  isCombinable,
  isShapeStep,
  replaceWithPath,
  shapeOutlines,
} from './paths';
export { placePath, turnedPlacement } from './place';
export {
  blendFromPsd,
  blendToPsd,
  type PsdEffects,
  type PsdFile,
  type PsdLayer,
  type PsdMask,
  type PsdPixels,
} from './psd';
export {
  type PsdExportLayer,
  type PsdExportPlan,
  psdExportPlan,
} from './psd-export';
export {
  eightBit,
  importPsdLayers,
  maskAlpha,
  type PsdBox,
  type PsdLayers,
  type PsdPicture,
  pixelsBox,
  psdFont,
  psdLayers,
  psdPixels,
} from './psd-import';
export {
  blendIfFromPsd,
  blendIfToPsd,
  styleFromPsd,
  styleToPsd,
} from './psd-style';
export {
  BOARD_TOOL,
  boardOf,
  boardsFirst,
  groupSpan,
  insertionIndex,
  inZoneOrder,
  isStepLocked,
  isStepOn,
  layerCount,
  type StepRow,
  selectedBoard,
  stepRows,
  stepZone,
  zoneSpans,
} from './read';
export {
  type Reframe,
  reframeArea,
  reframeStep,
  reframeSteps,
  reframeValue,
} from './reframe';
export {
  addRetouch,
  addStrokes,
  contentAwareFill,
  FILL_FEATHER,
  isRetouchStep,
  RETOUCH_KINDS,
  type RetouchKind,
} from './retouch';
export {
  fontForFamily,
  importSvgLayers,
  type PointText,
  pointTextValues,
} from './svg-import';
export {
  setTextLook,
  TEXT_BOX_COLOR,
  TEXT_LOOKS,
  type TextLook,
  textLookOf,
} from './text-look';
export { convertTextToPath, pathFits, textStepProps } from './text-path';
export {
  addTrace,
  drawingPoints,
  joinColors,
  MAX_TRACE_POINTS,
  TRACE_ITEMS,
  TRACE_NAME,
  type Traced,
  type TraceRequest,
  traceFlow,
  traceJob,
} from './trace';
export {
  type GroupTransform,
  placedBounds,
  transformBox,
  transformSteps,
  turnedBounds,
  unionOf,
} from './transform';
export {
  DOCUMENT_VERSION,
  MIGRATIONS,
  type Migration,
  readDocument,
  type SavedDocument,
  savedDocument,
} from './version';
