// A photo's document (steps, groups, selection) and every way to read and
// edit it, as pure functions. The editor's store commits what these return;
// the AI's tools (director-providers) call the same ones. Nothing here knows
// about a store, React, the render worker or MCP.

export { type Alignment, alignSteps, placedBox } from './align';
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
export type { PhotoDocument, Selection, Step, StepGroup } from './document';
export {
  type Edit,
  photoFields,
  sameSteps,
  settle,
  validSelection,
} from './edit';
export {
  addBoard,
  appendTool,
  applySteps,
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
  removeGroup,
  removeStep,
  renameGroup,
  setGroupStrength,
  setStepKnobs,
  toggleGroup,
  toggleLock,
  toggleStep,
  ungroup,
  updateStepValues,
} from './edits';
export { drawsVectors, jobOf, jobsOf, stepRefs } from './jobs';
export { addLayer, nextLayerName } from './layers';
export {
  type LayoutFinding,
  type LayoutItem,
  layoutFindings,
  type PlacedItem,
  placedItems,
} from './layout';
export {
  convertToPath,
  isCombinable,
  isShapeStep,
  replaceWithPath,
  shapeOutlines,
} from './paths';
export {
  BOARD_TOOL,
  boardOf,
  boardsFirst,
  groupSpan,
  inGroup,
  insertionIndex,
  inZoneOrder,
  isStepLocked,
  isStepOn,
  layerCount,
  outerGroupId,
  recipeSteps,
  type StepRow,
  selectedBoard,
  stepRows,
  stepZone,
  zoneSpans,
} from './read';
export {
  addRetouch,
  addStrokes,
  areaMask,
  FILL_FEATHER,
  type FillArea,
  fillArea,
  isRetouchStep,
  RETOUCH_KINDS,
  type RetouchKind,
} from './retouch';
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
