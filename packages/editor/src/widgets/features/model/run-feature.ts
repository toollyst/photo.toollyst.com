import {
  type ActionChange,
  type Alignment,
  type AlignOptions,
  type AppearanceChange,
  type AreaChange,
  type AreaFill,
  type AreaMask,
  type AreaRetouch,
  type AreaTypeOptions,
  type Arrangement,
  type ArrangeOptions,
  type AutoPart,
  addArtboard,
  addCountGroup,
  addCounts,
  addDataSet,
  addGuides,
  addHarmony,
  addLiquifyStrokes,
  addMatting,
  addMotion,
  addSamples,
  addScaleBar,
  addSlice,
  addTransition,
  alignSteps,
  applyComp,
  applyDataSet,
  applyGraphicStyle,
  arrangeSteps,
  attachToPlane,
  BLEMISH_SENSITIVITY,
  type BlobInput,
  blemishStroke,
  blendProblem,
  breakInstance,
  brushArea,
  type CanvasSize,
  type CaptureTimeChange,
  type CleanUpParts,
  type ColorChange,
  type CompUses,
  type CurvatureInput,
  canvasSize,
  chained,
  changeComp,
  changeCountGroup,
  changeDataSet,
  changedAction,
  changeMaskPart,
  changeSlice,
  clearCounts,
  clippedIds,
  closeGaps,
  convertToPath,
  copyLinked,
  createGradientMesh,
  createTrimMarks,
  decontaminateColors,
  defineCustomShape,
  defineGraphicStyle,
  defineVariable,
  detachSound,
  distortStep,
  drawLines,
  dustFlow,
  type EachTransform,
  type EffectsChange,
  type EraseInput,
  type ExpandFill,
  editArtboard,
  expandCanvas,
  expandLivePaint,
  type FaceRef,
  type FaceSettings,
  type FeatureTargets,
  type FindOptions,
  type FlipAxis,
  type FocusOn,
  type Freehand,
  featureTargets,
  fillFrame,
  fillWithPattern,
  findBlemishesFlow,
  findWordsFlow,
  fitArtboard,
  fitLayerOf,
  fitToBackground,
  flipSteps,
  frameOf,
  type GridSplit,
  type GuideLayout,
  getFeature,
  guidesFromLayers,
  hasBlankBottom,
  healBlemishes,
  type InfoChange,
  importDataSets,
  isLiquifyStep,
  type KeywordChange,
  LENS_TOOL,
  type LensBy,
  LIQUIFY_TOOL,
  type LibraryKind,
  type LineToolInput,
  type LiquifyDrag,
  addLayer as layerEdit,
  layerHolding,
  layoutGuides,
  lineAmong,
  linesApart,
  liveMaskFromSelection,
  type MagneticLassoInput,
  type MagneticPenInput,
  type MeshHighlight,
  type Motion,
  makeCompoundPath,
  makeFrame,
  makeLivePaint,
  makeMockup,
  makePattern,
  makeWithTopObject,
  maskIdOf,
  maskShape,
  mediaClips,
  modifyArea,
  modifyMask,
  moveGuide,
  normalizeBeforeAfter,
  normalizeBookSettings,
  normalizeExportSettings,
  normalizePrintSettings,
  normalizeSlideshowSettings,
  normalizeWebGallerySettings,
  type OffsetSettings,
  type OnPathOptions,
  onlyThings,
  orderFaces,
  overrideInstance,
  type PatchMode,
  type PathDrag,
  type PathPointAt,
  type PathPointEdit,
  type PatternFill,
  type PatternStrokes,
  type PencilInput,
  type PerspectiveChange,
  type PhotoDocument,
  type PickedPoint,
  type PlaceShapeInput,
  type PlanePlacement,
  PRINT_TEMPLATES,
  type PuppetPin,
  paintFace,
  paintPattern,
  partInFront,
  placeCustomShape,
  putOnPath,
  putTextInShape,
  putTextOnPath,
  type RawSettings,
  type Recolor,
  realSizeFlow,
  releaseCompoundPath,
  releaseFromPath,
  releaseLivePaint,
  releasePerspective,
  removeArtboard,
  removeComp,
  removeCount,
  removeCustomShape,
  removeDataSet,
  removeFontFile,
  removeGuides,
  removeSamples,
  removeSlices,
  removeVariable,
  renameVariable,
  repeatLayer,
  resetInstance,
  resizeCanvas,
  revealAll,
  type SameBy,
  type ScreenScale,
  type ShaperInput,
  type SimplifySettings,
  type SkyReplacement,
  SLIDESHOW_TEMPLATES,
  type SliceInput,
  type SmartPunctuation,
  type SprayInput,
  type StraightenWay,
  type StrokeLocation,
  type StrokePathInput,
  type SymbolismInput,
  type SyncPart,
  saveComp,
  setAreaTypeOptions,
  setClipSound,
  setClipSpeed,
  setColorSettings,
  setFontVariations,
  setGlobalLight,
  setGrid,
  setInstalledFont,
  setKey,
  setLivePaintGap,
  setMeasure,
  setNineSlice,
  setPassThrough,
  setPerspectiveGrid,
  setSampleSize,
  setSliceScales,
  setTabStops,
  setTextWrap,
  setThreeD,
  setTrack,
  settle,
  skewSteps,
  slicesFromGuides,
  sortBlemishes,
  splitClips,
  stoodValues,
  straightenAlong,
  straightenWarp,
  strokeEdge,
  strokePath,
  type TextCase,
  type ThreeDChange,
  type TraceRequest,
  type TrackChange,
  type TransitionChange,
  type TrimMarks,
  threadText,
  touchType,
  transformEach,
  unlinkGraphicStyle,
  unthreadText,
  uprightAsked,
  type VariableKind,
  warpStep,
  wholeLayerId,
  wordsToTextFlow,
} from '@photo/doc';
import {
  type AreaModify,
  type AreaOp,
  type AreaShape,
  type AreaTransform,
  type Artboard,
  type AutoBlendMethod,
  type BodyShape,
  type Brush,
  type Envelope,
  type FormValues,
  type Guide,
  type HarmonyRule,
  type KeyEase,
  type LivePaintGap,
  layerKindOf,
  normalizeAreaShape,
  type PathfinderOp,
  type PathOp,
  type PathPoint,
  type PathXY,
  type PersonPart,
  type PuppetMode,
  type Rect,
  type RepeatMode,
  type SnapGrid,
  type SpellingLanguage,
  type Stroke,
  type SymbolismTool,
  type TabStop,
  type TrackChannel,
  type Unit,
  VIEW_TRACK,
  type WarpMesh,
  type WarpStyle,
  warpStyle,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { changeAction, removeAction } from '../../../entities/action';
import {
  commitFlow,
  layerFrame,
  openFont,
  type Photo,
  photoPorts,
  pictureAspect,
  setAutoSync,
  usePhotoStore,
} from '../../../entities/photo';
import {
  actionFromHistory,
  startRecording,
  stopRecording,
} from '../../../features/actions';
import {
  addLayer,
  drawPath,
  patchPhotoArea,
  removeArea,
  replaceContentsWithFile,
  retouchStroke,
  spraySymbols,
  symbolismStroke,
} from '../../../features/add-layer';
import { changeAppearance } from '../../../features/appearance';
import {
  clipLayers,
  copySelection,
  cropToSelection,
  deleteChannel,
  deselect,
  eraseSelected,
  featherSelection,
  fillSelection,
  findArea,
  findGround,
  focusByHand,
  invertByHand,
  loadSelection,
  magneticLasso,
  maskFromSelection,
  putSky,
  recordSelection,
  releaseClips,
  renameChannel,
  retouchSelection,
  saveSelection,
  selectArea,
  selectEverything,
  selectionToPath,
  strokeSelection,
  transformSelection,
} from '../../../features/area-selection';
import { autoAlignLayers, autoBlendLayers } from '../../../features/auto-align';
import {
  defineBrush,
  deleteBrushPreset,
  saveBrushPreset,
} from '../../../features/brush-presets';
import {
  addAnchorPointsTo,
  averagePathPoints,
  bendWithEnvelope,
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
  joinWithScrub,
  knifeShapes,
  type LiveBlendInput,
  liquifyPathLayers,
  liveBlend,
  offsetShape,
  outlineStroke,
  puppetWarpShapes,
  simplifyShape,
  smoothPathLayers,
  smoothShape,
  splitShapesIntoGrid,
} from '../../../features/combine-shapes';
import {
  dataSetPicture,
  downloadAllPhotos,
  downloadGallery,
  downloadPhotos,
  downloadSlices,
  exportPreset,
  lastExportSettings,
  type SaveFor,
} from '../../../features/download-image';
import { bakeLayers, pickSame, usePicked } from '../../../features/edit-steps';
import {
  changeTextCase,
  checkPhotoSpelling,
  fontsInPhoto,
  forgetWord,
  learnWord,
  punctuateText,
  replaceFontIn,
  replaceInPhoto,
} from '../../../features/find-text';
import { tracePhoto } from '../../../features/image-trace';
import {
  applyLensProfile,
  applyWhitePaper,
} from '../../../features/lens-profile';
import {
  removeFromSharedLibrary,
  saveToSharedLibrary,
  takeFromSharedLibrary,
} from '../../../features/libraries';
import { developRawPhoto } from '../../../features/open-photo';
import {
  downloadBeforeAfter,
  downloadBook,
  downloadPrint,
  downloadSlideshow,
} from '../../../features/print-photos';
import { recolorLayers } from '../../../features/recolor';
import { reshapeBody } from '../../../features/reshape-body';
import { reshapeFace } from '../../../features/reshape-face';
import { historyBrush } from '../../../features/snapshots';
import { photoSpots } from '../../../features/spots';
import { findPerspective, straightWords } from '../../../features/straighten';
import {
  deleteSwatch,
  editSwatch,
  newSwatch,
} from '../../../features/swatches';
import {
  autoPhotoSettings,
  matchTotalExposures,
  pickWhiteBalance,
  syncPhotoSettings,
} from '../../../features/sync-settings';
import { transformAgain } from '../../../features/transform-again';
import {
  DEFAULT_WORK_VIDEO,
  saveWorkVideo,
  type WorkVideoSettings,
} from '../../../features/work-video';
import {
  applyMetadataPreset,
  cullLibraryPhotos,
  type EyesFound,
  editCaptureTime,
  findOpenEyes,
  findPeopleInPhotos,
  forgetPerson,
  linkOf,
  mergePeoplePersons,
  nameFacesAs,
  openEyesFrom,
  removeDevelopPreset,
  removeLibraryKeyword,
  removeMetadataPreset,
  removePeopleFaces,
  renamePeoplePerson,
  saveDevelopPreset,
  saveMetadataPreset,
  setLibraryKeyword,
  unnamePeopleFaces,
} from '../../../features/works';

import { msg, translate } from '../../../shared/i18n';
import { canvasSmaller } from '../../../shared/lib/smaller';
import { canBeClear } from './can-be-clear';

/*
 * Runs a feature by its id (doc's FEATURES): the one way a screen, a key or
 * a menu does what the feature does, on what is selected. Each one is an
 * edit the editor already has; a feature that needs more than the
 * selection (a stroke, a box, a color) takes it as its input. A screen asks
 * `featuresFor` (or `useFeatures`) which ones apply first.
 */

/** A rectangle of the photo, 0–1. */
type Box = { x: number; y: number; width: number; height: number };

/** What each feature takes besides what is selected. */
export type FeatureInputs = {
  stamp: undefined;
  trace: TraceRequest;
  /** The picture selected alone (`from`: its step). */
  'trace-picture': TraceRequest;
  pen: { points: PathPoint[]; closed: boolean; color: string };
  /**
   * The canvas's size in pixels, the picture at `anchor` (the middle when
   * left out: an `ANCHOR_OPTIONS` value), `color` in the new space, or the
   * new space filled from the picture (`fill`: Content-Aware Crop, or by
   * the erase model as Generative Expand).
   */
  'canvas-size': {
    width: number;
    height: number;
    anchor?: string;
    color?: string;
    fill?: ExpandFill;
  };
  /** Its name, size (the last page's) and room from the others. */
  'add-artboard':
    | {
        name?: string;
        width?: number;
        height?: number;
        gap?: number;
        background?: string;
      }
    | undefined;
  /** Which page, by name or place from 0, and what changes. */
  'change-artboard': { which: string | number; change: Partial<Artboard> };
  'remove-artboard': { which: string | number };
  /** The new space's color (clear when left out). */
  'reveal-all': { color?: string } | undefined;
  /** Which page, by name or place from 0; round these layers (Fit to Selected Art) when given. */
  'fit-artboard': { which: string | number; ids?: string[] };
  /**
   * Guides added (canvas pixels), laid out as columns and rows, put at
   * layers' edges, one dragged, or some (all, when null) taken away.
   */
  guides:
    | { add: Guide[] }
    | { layout: GuideLayout }
    | { fromLayers: string[] }
    | { move: { id: string; at: number } }
    | { remove: string[] | null };
  /** The grid, shown or not; null takes it away. */
  grid: (SnapGrid & { visible?: boolean }) | null;
  /** A line (0–1 of the picture as it shows) the canvas turns to make level or upright. */
  straighten: { from: { x: number; y: number }; to: { x: number; y: number } };
  /** Places (canvas pixels) pinned for their color to be read, taken away (all with none said), or read from so large a square. */
  'color-samples':
    | { add: { x: number; y: number }[] }
    | { remove?: string[] }
    | { size: number };
  /**
   * Counts added (canvas pixels) to a group (by id or name; the last, or a
   * new one), one taken away by its number, a group's (or all) cleared, a
   * group made, or one changed or taken away.
   */
  count:
    | { add: { points: { x: number; y: number }[]; group?: string } }
    | { remove: { group: string; number: number } }
    | { clear: string | null }
    | { group: { name?: string; color?: string } }
    | {
        change: {
          group: string;
          name?: string;
          color?: string;
          visible?: boolean;
          marker?: number;
          label?: number;
          remove?: boolean;
        };
      };
  /**
   * A slice added (a box in canvas pixels, or a layer's drawing, alone
   * for an asset), one changed or taken away (by id or name; all when
   * null), the box slices made from the guides, the sizes they save at
   * (null: once as PNG), or (some, else all) saved.
   */
  slices:
    | { add: SliceInput }
    | { change: SliceInput & { id: string } }
    | { remove: string[] | null }
    | { fromGuides: true }
    | { scales: ScreenScale[] | null }
    | { save: string[] | null };
  /**
   * The library on this device: the photo's swatches and styles (these
   * ids, of these kinds; all when null) saved into it, its items (these;
   * all when null) copied into the photo, or items taken out of it.
   */
  /**
   * Actions on this device: recording the photo's edits started under a
   * name, or stopped (kept); the last undo steps kept as one; one played
   * here, or on many photos (`on`: open ones or works in Recent, Batch);
   * renamed, a command turned on or off or given values; or forgotten.
   */
  actions:
    | { record: string }
    | { stop: true }
    | { fromHistory: { count: number; name: string } }
    | ({ change: string } & ActionChange)
    | { remove: string };
  /**
   * People view: faces looked for in photos (`ids`, all with none; again
   * with `again`), faces named or unnamed or taken out, a person renamed,
   * people merged into one, or one forgotten.
   */
  /** Photos (all with none) culled: closed eyes, soft focus (as `eyes`, `focus` say); rejects flagged with `flag`. */
  'assisted-culling':
    | { ids?: string[]; eyes?: boolean; focus?: boolean; flag?: boolean }
    | undefined;
  people:
    | { find: { ids?: string[]; again?: boolean } }
    | { name: { faces: FaceRef[]; name: string } }
    | { unname: FaceRef[] }
    | { remove: FaceRef[] }
    | { rename: { person: string; name: string } }
    | { merge: { from: string[]; into: string } }
    | { forget: string };
  /** Lightroom's metadata presets: what is often said kept by name, taken away, or said of photos (this one with none). */
  'metadata-presets':
    | { save: { name: string; change: InfoChange } }
    | { remove: string }
    | { apply: { name: string; ids?: string[] } };
  /** Lightroom's Keyword List: a keyword put under another, given synonyms, kept private or renamed; or taken out. */
  'keyword-list':
    | { set: { name: string; change: KeywordChange } }
    | { remove: string };
  /** Lightroom's Edit Capture Time on photos (this one with none), in order. */
  'capture-time': { ids?: string[]; change: CaptureTimeChange };
  /** Camera RAW's settings; what is left out stays. */
  'camera-raw': RawSettings;
  /** A font file to hold, or the id of one to let go (not while text uses it). */
  'font-files': { file: File } | { remove: string };
  /** A swatch kept (`add`), changed (`change`), or taken away. */
  swatches:
    | { add: { color: string; name?: string; global?: boolean } }
    | {
        change: {
          id: string;
          name?: string;
          color?: string;
          global?: boolean;
          group?: string;
        };
      }
    | { remove: string };
  /** The colors of layers `ids` (every one when none) into others, or all shifted. */
  recolor: Recolor & { ids?: string[] };
  /** A color group from `base` by `rule`, named `name` or for them. */
  'color-guide': { base: string; rule: HarmonyRule; name?: string };
  /** Define Brush Preset (`define`), a brush kept or changed (`save`), or one deleted. */
  'brush-presets':
    | { define: { from?: string; name?: string; brush?: Brush } }
    | { save: { id?: string; name?: string; brush: Brush } }
    | { remove: string };
  /** Define Custom Shape from shapes and paths (`define`), one drawn as a path (`place`), or one deleted. */
  'custom-shapes':
    | { define: { ids: string[]; name?: string; id?: string } }
    | { place: PlaceShapeInput }
    | { remove: string };
  libraries:
    | { save: { ids?: string[] | null; kinds?: LibraryKind[] | null } }
    | { use: string[] | null }
    | { remove: string[] };
  /** The perspective grid: a ready one (`points`) or its parts changed; null takes it away. */
  'perspective-grid': PerspectiveChange | null;
  /** Snapping, units and resolution; what is left out stays. */
  'document-settings': {
    snap?: boolean;
    units?: Unit;
    ppi?: number;
    bleed?: number;
  };
  'color-settings': ColorChange;
  face: {
    face: number;
    set?: Partial<FaceSettings>;
    by?: Partial<FaceSettings>;
  };
  body: {
    body: number;
    set?: Partial<BodyShape>;
    by?: Partial<BodyShape>;
  };
  'select-rect': { rect: Box; change?: AreaChange };
  'select-ellipse': { rect: Box; change?: AreaChange };
  'select-lasso': {
    path: Extract<AreaShape, { kind: 'lasso' }>['path'];
    change?: AreaChange;
  };
  'magnetic-lasso': MagneticLassoInput;
  /** Strokes (0–1) on what is selected already, those that erase taking from it. */
  'quick-selection': { strokes: Stroke[]; from?: string; change?: AreaChange };
  'select-subject': { from?: string; change?: AreaChange };
  'select-sky': { from?: string; change?: AreaChange } | undefined;
  /** One person (0 the leftmost) or everyone, whole or the parts given. */
  'select-people': {
    person?: number | null;
    parts?: PersonPart[];
    from?: string;
    change?: AreaChange;
  };
  /** The thing in a box (0–1), and under strokes brushed over it. */
  'select-object': {
    rect?: Box;
    strokes?: Stroke[];
    from?: string;
    change?: AreaChange;
  };
  /** Things by what they are called; `none` when there are none. */
  'select-named': { words: string; change?: AreaChange };
  /** Depths 0 (the nearest) to 100 (the farthest), fading out over `feather`. */
  'depth-range': {
    near: number;
    far: number;
    feather?: number;
    from?: string;
    change?: AreaChange;
  };
  /** What is sharp: `range` 0–100, more takes in softer detail. */
  'select-focus':
    | { range?: number; from?: string; change?: AreaChange }
    | undefined;
  'select-color': {
    x: number;
    y: number;
    tolerance?: number;
    contiguous?: boolean;
    from?: string;
    change?: AreaChange;
  };
  'select-all': undefined;
  /** Four corners, 0–1 of the photo (x, y each, clockwise from top left); null clears. */
  perspective: { corners: number[] | null; aspect?: number };
  /** A mesh, or a style and how far it bends (−100–100); null clears. */
  warp:
    | { mesh: WarpMesh | null; aspect?: number }
    | { style: WarpStyle; bend: number; aspect?: number };
  'text-to-shapes': undefined;
  /** The path or shape the text runs along (its step); it is taken in. */
  'text-on-path': { path: string };
  'area-type': { shape: string };
  'area-type-options': AreaTypeOptions;
  'thread-text': { into: string } | { release: true };
  'to-path': undefined;
  'edit-points': { edit: PathPointEdit };
  'outline-stroke': undefined;
  'offset-path': OffsetSettings;
  'add-anchor-points': undefined;
  /** Points of the picked paths, and where they go together. */
  'average-points': {
    points: PathPointAt[];
    axis: 'horizontal' | 'vertical' | 'both';
  };
  'split-into-grid': GridSplit;
  'divide-objects-below': undefined;
  /** What it takes away (all when left out). */
  'clean-up': CleanUpParts | undefined;
  'simplify-path': SimplifySettings;
  'smooth-path': undefined;
  /** What changes in the selected shape's or path's live effects. */
  'live-effects': EffectsChange;
  'text-effects': EffectsChange;
  /** A font installed on this device, by its PostScript name (`installedFonts`). */
  'installed-fonts': { font: string };
  /** Axes to set (a number) or take off (null), on the layer or `ranges` of its letters. */
  'variable-font': {
    axes: Record<string, number | null>;
    ranges?: { start: number; end: number }[];
  };
  /** Tab stops (none takes them off), on the text or `paragraphs` of it (by number, from 0). */
  'tab-stops': { stops: TabStop[]; paragraphs?: number[] };
  /** One letter (from 0) moved (% of its size, along and up), scaled (%) and turned (° counterclockwise). */
  'touch-type': {
    letter: number;
    move?: { x: number; y: number };
    scale?: number;
    rotate?: number;
  };
  'expand-appearance': undefined;
  /** Points across and down (4 by default), and a white highlight to the middle or the edges. */
  'create-gradient-mesh':
    | { columns?: number; rows?: number; highlight?: MeshHighlight }
    | undefined;
  'merge-down': undefined;
  /** A comp made, brought back, changed (or updated from now) or taken away. */
  'layer-comps':
    | { save: { name?: string; comment?: string; uses?: Partial<CompUses> } }
    | { apply: string }
    | {
        change: {
          id: string;
          name?: string;
          comment?: string;
          uses?: Partial<CompUses>;
          update?: boolean;
        };
      }
    | { remove: string };
  /** A variable put on a layer (`visibility`, `text` or `picture`), renamed or taken away. */
  variables:
    | { define: { layer: string; kind: VariableKind; name?: string } }
    | { rename: { id: string; name: string } }
    | { remove: string };
  /**
   * A data set added or changed (values by variable id or name), taken
   * away, brought in from a sheet's text (replacing the sets, or added),
   * or applied to the layers.
   */
  'data-sets':
    | { add: { name?: string; values?: Record<string, unknown> } }
    | {
        change: {
          id: string;
          name?: string;
          values?: Record<string, unknown>;
        };
      }
    | { remove: string }
    | { import: { text: string; replace?: boolean } }
    | { apply: string };
  /**
   * In the selected instance alone, values of the look of `part` (a step of
   * its original; left out when that is one step), null following it again;
   * or `reset` back to the original (a part of it, or all).
   */
  'symbol-overrides':
    | { part?: string; values: Record<string, unknown> }
    | { reset: true; part?: string };
  'linked-copy': undefined;
  /** Around a circle when left out. */
  'repeat-layer': { mode: RepeatMode } | undefined;
  'break-instance': undefined;
  /** The selected instance's 9-slice guides (0–1 of what it draws; left out: the last ones), or null to turn them off. */
  'nine-slice': { guides?: Rect | null };
  /** The selected smart object or Pixels shows this picture file instead. */
  'replace-contents': { file: Blob; name?: string };
  /** The selected perspective warp's near upright, near level, or both kinds of edges made so. */
  'straighten-warp': StraightenWay;
  /** Text wrap made (`on`) or released, with its offset (% of the shorter side) and whether text goes inside. */
  'text-wrap': { on: boolean; offset?: number; invert?: boolean };
  /**
   * Where the bucket is clicked (0–1 of the photo): the face there filled
   * with `fill` (null empties it), a gradient or a pattern from it with
   * `more` (a shape's fill values), or with `stroke` the edge nearest it
   * stroked (a width of 0 hides it).
   */
  'live-paint-bucket': {
    at: PathXY;
    fill?: string | null;
    more?: Record<string, unknown> | null;
    stroke?: { color?: string; width?: number };
  };
  /** A size, or % of the photo's shorter side. */
  'live-paint-gaps': { gap: LivePaintGap | number };
  'expand-live-paint': undefined;
  'release-live-paint': undefined;
  'release-compound-path': undefined;
  rasterize: undefined;
  'fit-background': undefined;
  /** As tall (meters) as this; null finds the ground alone. */
  'real-size': number | null;
  /** A warp style or a mesh (text: a style) that bends the selected thing; null takes it off. */
  'envelope-distort': Envelope | null;
  /**
   * Puppet Warp on the selected shapes and paths (or `ids`): pins on the
   * picture, 0–1; null takes it off.
   */
  'vector-puppet-warp': {
    pins: PuppetPin[] | null;
    mode?: PuppetMode;
    ids?: string[];
  };
  /** The selected shape's or path's 3D; null takes it off. */
  'three-d': ThreeDChange | null;
  /** The layer's clip on the video timeline; null takes it off. */
  'video-clip': TrackChange | null;
  /** A fade or cross fade at one end of the layer's clip. */
  transition: TransitionChange;
  /** The video clip's speed, %. */
  'clip-speed': { speed: number };
  /** How loud, % of as recorded, and as high as it was at a speed. */
  'clip-sound': { volume?: number; keepsPitch?: boolean };
  'detach-sound': undefined;
  /** At `at` seconds: the clips named, or all videos on then. */
  'split-clip': { at: number; ids?: readonly string[] };
  'close-gaps': undefined;
  /** A key on the layer's track at `t` seconds; a null value takes the one there away. */
  keyframe: {
    channel: TrackChannel;
    t: number;
    value: number | null;
    ease?: KeyEase;
  };
  motion: { motion: Motion; amount?: number };
  /** The view's fades and keys, and a motion over the whole video. */
  'pan-and-zoom': TrackChange & { motion?: Motion; amount?: number };
  /** What changes in the selected shape's, path's or text's appearance. */
  appearance: AppearanceChange;
  /** The layer it shows through (a step, or a layer's group id). */
  clip: { by: string; hide?: boolean };
  'opacity-mask': { by: string; hide?: boolean };
  /** The open photo that fills the frame, or goes in in place of what does. */
  frame: { photoId?: string };
  /** What makes them alike, as Illustrator's Select › Same names it. */
  'select-same': { by: SameBy };
  'pass-through': { on: boolean };
  /** Onto four corners (0–1 of the picture, top left first, clockwise), its folds `strength` (0–100) strong. */
  mockup: { corners: number[]; strength?: number };
  /** 0–100 along the chosen layer's mask edge. */
  decontaminate: { amount: number };
  'release-clip': undefined;
  flip: { axis: FlipAxis };
  skew: { x?: number; y?: number };
  /** Onto a plane of the perspective grid at a spot (in its cells), or off it. */
  'attach-to-perspective': Omit<PlanePlacement, 'id'> | { release: true };
  /** Its look kept by name (or a kept one redefined from it), a kept look put on, merged, or no longer followed. */
  /** A swatch of the chosen artwork, or a swatch (`art`) put on the chosen shapes and paths. */
  'make-pattern':
    | undefined
    | { name?: string }
    | ({ art: string } & PatternFill)
    | ({ picture: string } & PatternFill);
  /** Where the document's light comes from; what is left out stays. */
  'global-light': { angle?: number; altitude?: number };
  'graphic-style':
    | { define: true; id?: string; name?: string }
    | { apply: string; merge?: boolean }
    | { unlink: true };
  curvature: CurvatureInput;
  /** `find` replaced by `replace` everywhere (or in `stepIds`); how many come back. */
  'find-replace': FindOptions & {
    find: string;
    replace: string;
    stepIds?: string[];
  };
  /** The words spelled wrong in `language` ("en-us" when none) come back; `learn` teaches some first. */
  'check-spelling':
    | { language?: SpellingLanguage; learn?: string[]; forget?: string[] }
    | undefined;
  /** The case the letters go to (or only in `stepIds`); how many layers change. */
  'change-case': { to: TextCase; stepIds?: string[] };
  /** What it changes (all when left out); how many layers change. */
  'smart-punctuation': (SmartPunctuation & { stepIds?: string[] }) | undefined;
  /** The fonts used come back; with `from` and `to`, one changed for the other. */
  'find-font': { from: string; to: string; stepIds?: string[] } | undefined;
  'magnetic-pen': MagneticPenInput;
  'line-tools': LineToolInput;
  /** Around the layers `ids`, or everything drawn when none. */
  'trim-marks': TrimMarks & { ids?: string[] };
  /** The brush along the chosen shapes' outlines; `ids` when given, else those chosen. */
  'stroke-path': Omit<StrokePathInput, 'ids'> & { ids?: string[] };
  pencil: PencilInput;
  'path-eraser': PathDrag & { ids?: string[] };
  'smooth-tool': PathDrag & { smooth?: number; ids?: string[] };
  'join-tool': PathDrag;
  'liquify-tools': LiquifyDrag;
  shaper: ShaperInput;
  /** Into the set `setId`, or a new one. */
  'spray-symbols': SprayInput & { setId?: string };
  symbolism: SymbolismInput & { tool: SymbolismTool };
  'blob-brush': BlobInput;
  'erase-shapes': EraseInput;
  /** Cuts the shapes `ids` (all shown ones when none) along the line. */
  knife: Freehand & { ids?: string[] };
  /** Where two of the shapes `ids` (all shown ones when none) cross at `at`. */
  'shape-builder': { merge?: PathXY[][]; erase?: PathXY[]; ids?: string[] };
  /** Where, 0–1 of the photo. */
  'part-in-front': { around: PathXY[] };
  /** A color, or a pattern (a pattern fill's values), with its mode and opacity. */
  'fill-area': AreaFill;
  /** A band `width` pixels wide along the selection's edge (Edit › Stroke). */
  'stroke-area': { width: number; color: string; location?: StrokeLocation };
  /** A path along the selection's edge, off it by no more than `within` pixels, drawn so wide (% of the shorter side). */
  'path-from-area': { within?: number; width: number; color: string };
  'retouch-area': AreaRetouch;
  /** Another open photo's sky in place of this one's, as Photoshop's dialog sets it. */
  'sky-replacement': SkyReplacement;
  'delete-area': undefined;
  'mask-from-area': undefined;
  /** A part put in the selected layer's live mask, a part changed or taken out (null), or the selection as it. */
  'live-mask': /** `sampleAll`: what shows under the layer, not what it draws (Photoshop's Sample All Layers). */
    | { shape: AreaShape; change?: AreaChange; sampleAll?: boolean }
    | { part: number; change: { op?: AreaOp; shape?: AreaShape } | null }
    /** Changed as a whole (refined, expanded …), `within` a box if it says. */
    | { modify: AreaModify }
    | { fromSelection: true };
  'copy-area': { from?: string } | undefined;
  'feather-area': { feather: number };
  /** Moved, scaled, turned or slanted, in the picture's pixels. */
  'transform-selection': AreaTransform;
  /** A band along its edge, or grown to the colors like it. */
  'modify-selection': Extract<
    AreaModify,
    { kind: 'border' | 'grow' | 'similar' }
  >;
  'save-selection': { name?: string } | undefined;
  /** One that is kept, selected (`change`: added to what is, taken from it, crossed with it), renamed or taken away. */
  'saved-selections':
    | { load: string; change?: AreaChange }
    | { rename: string; name: string }
    | { delete: string };
  'invert-area': undefined;
  'crop-to-selection': undefined;
  'history-brush': { snapshotId?: string; strokes: Stroke[] };
  'pattern-brush': PatternStrokes;
  /** The pimples and sores of every face healed, at a sensitivity 0–100 (65); `own`: moles and freckles too. */
  'heal-blemishes': { sensitivity?: number; own?: boolean } | undefined;
  'heal-dust': { sensitivity?: number } | undefined;
  /** The open eyes of a face (1 the leftmost) from another photo of the same person, a library photo's id. */
  'open-eyes': { face: number; from: string };
  /** The lines of text in the photo (from the top, 0 the first; all unless said) as texts to edit. */
  'photo-text':
    | { lines?: readonly number[]; fill?: 'model' | 'texture' }
    | undefined;
  /** Lightroom's Visualize Spots: the specks in even parts, at a sensitivity 0–100 (50). */
  'visualize-spots': { sensitivity?: number; most?: number } | undefined;
  deselect: undefined;
  'record-measurements': undefined;
  /** Of a length in that scale; a round one when none is given. */
  'scale-bar': { length?: number } | undefined;
  align: { how: Alignment; options?: AlignOptions };
  'transform-each': EachTransform;
  'transform-again': { copy?: boolean } | undefined;
  'auto-align-layers': { reference?: string } | undefined;
  'auto-blend-layers': { method?: AutoBlendMethod } | undefined;
  arrange: { how: Arrangement; options?: ArrangeOptions };
  /** On the path `path` (the others chosen go on it); `release` frees them. */
  /** On the longest line of what is picked, unless it says which. */
  'objects-on-path':
    | undefined
    | ({ path: string } & OnPathOptions)
    | { release: true };
  combine: { op: PathOp | PathfinderOp };
  'make-live-paint': undefined;
  'compound-path': undefined;
  'live-blend': LiveBlendInput | undefined;
  'make-with-top-object': undefined;
  merge: undefined;
  'copy-to-all': undefined;
  'sync-settings': { parts: SyncPart[]; to?: string[] };
  /** A preset kept from this photo (`save`), or one forgotten: they go on photos with `pasteEdits`. */
  'develop-presets':
    | { save: { name: string; parts?: SyncPart[]; group?: string } }
    | { remove: string };
  /** The photos to match to this one; every other open photo when left out. */
  'match-exposure': { to?: string[] } | undefined;
  /** Lightroom's Auto: this photo, or each of `photos`; `parts` both when none. */
  'auto-settings': { photos?: string[]; parts?: AutoPart[] } | undefined;
  /** The place (0–1 of the picture) that should be gray. */
  'pick-white-balance': PickedPoint;
  /** The place pressed (`widen`: with what is in focus already) or a box, 0–1 of the picture; none: what is nearest toward the middle. */
  'focus-blur': FocusOn | undefined;
  /** The lens its file names, or `lens`; `off` takes it off. Amounts 0–200 %. */
  'lens-profile':
    | { lens?: string; distortion?: number; vignetting?: number; off?: boolean }
    | undefined;
  /** Evened by `paper`, an open photo of it (none: no more), this photo or `to`. Amounts 0–100 %. */
  'white-paper':
    | { paper?: string; to?: string[]; light?: number; color?: number }
    | undefined;
  /** On from this photo (to the photos and parts given), or off. */
  'auto-sync': { on: boolean; to?: string[]; parts?: SyncPart[] };
  'export-all': { saveFor?: SaveFor } | undefined;
  /**
   * The photos (every open one when left out) exported with a preset's
   * settings (the last export's when none), changed by `settings`.
   */
  'export-photos':
    | { photos?: string[]; preset?: string; settings?: unknown }
    | undefined;
  print:
    | { photos?: string[]; template?: string; settings?: unknown }
    | undefined;
  /** `music`: a sound file the video plays (and Fit to Music fits). */
  slideshow:
    | {
        photos?: string[];
        template?: string;
        settings?: unknown;
        music?: Blob;
      }
    | undefined;
  book: { photos?: string[]; settings?: unknown } | undefined;
  'web-gallery': { photos?: string[]; settings?: unknown } | undefined;
  'before-after': { photos?: string[]; settings?: unknown } | undefined;
  /** Left out: as they start. */
  'work-video': Partial<WorkVideoSettings> | undefined;
};

/**
 * A layer feature (`layer:<kind>`): its values to start with; a brush's
 * stroke (clone, heal, dodge, liquify); what to fill (inpaint).
 */
export type LayerFeatureInput =
  | {
      values?: FormValues;
      stroke?: Stroke;
      area?: AreaMask;
      fill?: 'model' | 'texture';
      /** The patch: what it does and how far, % of the shorter side. */
      patch?: {
        mode: PatchMode;
        by: { x: number; y: number };
        adapt?: 'heal' | 'copy';
      };
    }
  | undefined;

export type FeatureId = keyof FeatureInputs | `layer:${string}`;

export type FeatureInput<Id extends FeatureId> = Id extends keyof FeatureInputs
  ? FeatureInputs[Id]
  : LayerFeatureInput;

type Context = { photo: Photo; targets: FeatureTargets };

/** Why a feature can't run now, in words for the person: what it needs first. */
export class FeatureNeeds extends Error {}

const edit = (
  photoId: string,
  make: Parameters<ReturnType<typeof usePhotoStore.getState>['edit']>[1],
) => usePhotoStore.getState().edit(photoId, make);

/** A canvas's new size, the person told when it is less than asked (past a canvas's largest). */
function toldCanvas(made: CanvasSize | undefined) {
  if (made?.asked) {
    toast.add({
      type: 'info',
      title: translate('Canvas size'),
      description: canvasSmaller(made.asked, made).said,
      timeout: 8000,
    });
  }
  return made;
}

/** The selected layer's id an edit takes, said when there is none. */
function layerOf({ targets }: Context): string {
  if (!targets.layer) throw new FeatureNeeds(msg('Select a layer first.'));
  return targets.layer.id;
}

/** What the selected layer's mask is on: the thing, or the layer it is alone on. */
function maskOnOf(context: Context): string {
  const { photo, targets } = context;
  return (targets.layer && maskIdOf(photo, targets.layer)) ?? layerOf(context);
}

/** The selected layer whole: a thing alone on one stands for it. */
function wholeLayerOf({ targets }: Context): string {
  if (!targets.layer) throw new FeatureNeeds(msg('Select a layer first.'));
  return wholeLayerId(targets);
}

/** What is picked together, or the one layer selected. */
function placedOf({ targets }: Context): string[] {
  if (targets.several) return [...targets.several];
  if (targets.layer) return [targets.layer.id];
  throw new FeatureNeeds(msg('Select something first.'));
}

function severalOf({ targets }: Context): string[] {
  if (!targets.several) {
    throw new FeatureNeeds(msg('Pick two or more things first.'));
  }
  return [...targets.several];
}

/** The things picked together, those alone on their layer as themselves. */
const thingsIn = (context: Context) =>
  onlyThings(context.photo, severalOf(context));

const NEEDS_ONE = {
  picture: msg('Select a picture first.'),
  text: msg('Select a text first.'),
  shape: msg('Select a shape first.'),
};

function stepOf(
  { targets }: Context,
  on: 'picture' | 'text' | 'shape',
): string {
  const id = targets[on];
  if (!id) throw new FeatureNeeds(NEEDS_ONE[on]);
  return id;
}

/** The selected Live Paint's step, said when it is none. */
function livePaintStepOf({ targets }: Context): string {
  const step = targets.layer?.stepId;
  if (!step) throw new FeatureNeeds(msg('Select a live paint first.'));
  return step;
}

type Runners = {
  [Id in keyof FeatureInputs]: (
    context: Context,
    input: FeatureInputs[Id],
  ) => unknown;
};

const RUNNERS: Runners = {
  stamp: ({ photo }) => bakeLayers(photo.id, { kind: 'stamp' }),
  trace: ({ photo }, request) => tracePhoto(photo.id, request),
  'trace-picture': ({ photo, targets }, request) =>
    tracePhoto(photo.id, { from: targets.picture, ...request }),
  pen: ({ photo }, { points, closed, color }) =>
    drawPath(photo, points, closed, color),
  face: ({ photo }, change) => reshapeFace(photo.id, change),
  body: ({ photo }, change) => reshapeBody(photo.id, change),
  'canvas-size': ({ photo }, { fill, ...size }) =>
    toldCanvas(
      usePhotoStore
        .getState()
        .edit(photo.id, (now, others) =>
          fill
            ? expandCanvas(now, layerFrame(now), { ...size, fill }, others)
            : resizeCanvas(now, layerFrame(now), size),
        ),
    ),
  'add-artboard': ({ photo }, input) =>
    edit(photo.id, (now) => addArtboard(now, layerFrame(now), input)),
  'change-artboard': ({ photo }, { which, change }) =>
    edit(photo.id, (now) => editArtboard(now, which, change)),
  'remove-artboard': ({ photo }, { which }) =>
    edit(photo.id, (now) => removeArtboard(now, which)),
  'reveal-all': ({ photo }, input) =>
    toldCanvas(
      usePhotoStore
        .getState()
        .edit(photo.id, (now) => revealAll(now, layerFrame(now), input?.color)),
    ),
  'fit-artboard': ({ photo }, { which, ids }) =>
    edit(photo.id, (now) => fitArtboard(now, layerFrame(now), which, ids)),
  straighten: ({ photo }, { from, to }) =>
    edit(photo.id, (now, others) =>
      straightenAlong(now, from, to, layerFrame(now), others),
    ),
  'color-samples': ({ photo }, input) =>
    edit(photo.id, (now) => {
      if ('add' in input) return addSamples(now, input.add);
      if ('size' in input) return setSampleSize(now, input.size);
      return removeSamples(now, input.remove);
    }),
  count: ({ photo }, input) =>
    edit(photo.id, (now) => {
      if ('add' in input) {
        return addCounts(now, input.add.points, input.add.group);
      }
      if ('remove' in input) {
        return removeCount(now, input.remove.group, input.remove.number);
      }
      if ('clear' in input) return clearCounts(now, input.clear ?? undefined);
      if ('group' in input) return addCountGroup(now, input.group);
      const { group, ...change } = input.change;
      return changeCountGroup(now, group, change);
    }),
  slices: ({ photo }, input) => {
    if ('save' in input) {
      return downloadSlices(photo.id, input.save ?? undefined);
    }
    return edit(photo.id, (now) => {
      if ('add' in input) return addSlice(now, input.add);
      if ('change' in input) {
        const { id, ...change } = input.change;
        return changeSlice(now, id, change);
      }
      if ('remove' in input) {
        return removeSlices(now, input.remove ?? undefined);
      }
      if ('fromGuides' in input) {
        return slicesFromGuides(now, canvasSize(now, layerFrame(now)));
      }
      return setSliceScales(now, input.scales);
    });
  },
  actions: async ({ photo }, input) => {
    if ('record' in input) return startRecording(photo.id, input.record);
    if ('stop' in input) return stopRecording(linkOf);
    if ('fromHistory' in input) {
      const { count, name } = input.fromHistory;
      return actionFromHistory(photo.id, { last: count }, name, linkOf);
    }
    if ('change' in input) {
      const { change, ...rest } = input;
      return changeAction(change, (action) => changedAction(action, rest));
    }
    return removeAction(input.remove);
  },
  'assisted-culling': (_target, input) =>
    cullLibraryPhotos({
      ids: input?.ids,
      rules: { eyes: input?.eyes, focus: input?.focus },
      flag: input?.flag,
    }),
  people: (_target, input) => {
    if ('find' in input) return findPeopleInPhotos(input.find);
    if ('name' in input) return nameFacesAs(input.name.faces, input.name.name);
    if ('unname' in input) return unnamePeopleFaces(input.unname);
    if ('remove' in input) return removePeopleFaces(input.remove);
    if ('rename' in input) {
      return renamePeoplePerson(input.rename.person, input.rename.name);
    }
    if ('merge' in input) {
      return mergePeoplePersons(input.merge.from, input.merge.into);
    }
    return forgetPerson(input.forget);
  },
  'metadata-presets': ({ photo }, input) => {
    if ('save' in input) {
      return saveMetadataPreset(input.save.name, input.save.change);
    }
    if ('remove' in input) return removeMetadataPreset(input.remove);
    return applyMetadataPreset(input.apply.name, input.apply.ids ?? [photo.id]);
  },
  'keyword-list': (_target, input) =>
    'set' in input
      ? setLibraryKeyword(input.set.name, input.set.change)
      : removeLibraryKeyword(input.remove),
  'capture-time': ({ photo }, { ids, change }) =>
    editCaptureTime(ids ?? [photo.id], change),
  'camera-raw': ({ photo }, input) => developRawPhoto(photo.id, input),
  'font-files': ({ photo }, input) =>
    'file' in input
      ? openFont(input.file, input.file.name, photo.id)
      : edit(photo.id, (now) => removeFontFile(now, input.remove)),
  swatches: ({ photo }, input) => {
    if ('add' in input) {
      const { color, name = '', global } = input.add;
      return newSwatch(photo.id, { color, name, global });
    }
    if ('change' in input) {
      const { id, ...change } = input.change;
      return editSwatch(photo.id, id, change);
    }
    return deleteSwatch(photo.id, input.remove);
  },
  recolor: ({ photo }, { ids = [], ...change }) =>
    recolorLayers(photo.id, ids, change),
  'color-guide': ({ photo }, input) =>
    edit(photo.id, (now) =>
      addHarmony(now, input.base, input.rule, input.name ?? null),
    ),
  'brush-presets': ({ photo }, input) => {
    if ('define' in input) return defineBrush(photo.id, input.define);
    if ('save' in input) return saveBrushPreset(photo.id, input.save);
    return deleteBrushPreset(photo.id, input.remove);
  },
  'custom-shapes': ({ photo }, input) => {
    if ('define' in input) {
      return edit(photo.id, (now) =>
        defineCustomShape(now, input.define, layerFrame(now)),
      );
    }
    if ('place' in input) {
      return edit(photo.id, (now, others) =>
        placeCustomShape(now, input.place, layerFrame(now), others),
      );
    }
    return edit(photo.id, (now) => removeCustomShape(now, input.remove));
  },
  libraries: ({ photo }, input) => {
    if ('save' in input) {
      return saveToSharedLibrary(
        photo.id,
        input.save.ids ?? null,
        input.save.kinds ?? null,
      );
    }
    if ('use' in input) return takeFromSharedLibrary(photo.id, input.use);
    return removeFromSharedLibrary(input.remove);
  },
  guides: ({ photo }, input) =>
    edit(photo.id, (now) => {
      if ('add' in input) return addGuides(now, input.add);
      if ('layout' in input) {
        return layoutGuides(
          now,
          canvasSize(now, layerFrame(now)),
          input.layout,
        );
      }
      if ('fromLayers' in input) {
        return guidesFromLayers(
          now,
          canvasSize(now, layerFrame(now)),
          input.fromLayers,
        );
      }
      if ('move' in input) return moveGuide(now, input.move.id, input.move.at);
      return removeGuides(now, input.remove);
    }),
  grid: ({ photo }, grid) => edit(photo.id, (now) => setGrid(now, grid)),
  'document-settings': ({ photo }, change) =>
    edit(photo.id, (now) => setMeasure(now, change)),
  'global-light': ({ photo }, change) =>
    edit(photo.id, (now) => setGlobalLight(now, change)),
  'color-settings': ({ photo }, change) =>
    edit(photo.id, (now) => setColorSettings(now, change)),
  'perspective-grid': ({ photo }, change) =>
    edit(photo.id, (now) =>
      setPerspectiveGrid(now, change, canvasSize(now, layerFrame(now))),
    ),
  'select-rect': ({ photo }, { rect, change }) =>
    selectArea(photo.id, { kind: 'rect', rect }, change),
  'select-ellipse': ({ photo }, { rect, change }) =>
    selectArea(photo.id, { kind: 'ellipse', rect }, change),
  'select-lasso': ({ photo }, { path, change }) =>
    selectArea(photo.id, { kind: 'lasso', path }, change),
  'magnetic-lasso': ({ photo }, input) => magneticLasso(photo.id, input),
  'quick-selection': ({ photo }, input) =>
    edit(photo.id, (now) => brushArea(now, { brush: 'quick', ...input })),
  'select-subject': ({ photo }, { from, change }) =>
    selectArea(photo.id, { kind: 'subject', from }, change),
  'select-sky': ({ photo }, input) =>
    selectArea(photo.id, { kind: 'sky', from: input?.from }, input?.change),
  'select-people': ({ photo }, { person = null, parts = [], from, change }) =>
    selectArea(photo.id, { kind: 'people', person, parts, from }, change),
  'select-object': ({ photo }, { change, ...shape }) => {
    const object = normalizeAreaShape({ kind: 'object', ...shape });
    if (!object)
      throw new Error('Draw a box round the thing, or brush over it.');
    return selectArea(photo.id, object, change);
  },
  'select-named': ({ photo }, { words, change = 'replace' }) =>
    findArea(photo.id, 'named', { kind: 'named', words, boxes: [] }, change),
  'depth-range': ({ photo }, { near, far, feather = 10, from, change }) =>
    selectArea(photo.id, { kind: 'depth', near, far, feather, from }, change),
  'select-focus': ({ photo }, input) =>
    selectArea(
      photo.id,
      { kind: 'focus', range: input?.range ?? 50, from: input?.from },
      input?.change,
    ),
  'select-color': (
    { photo },
    { change, tolerance = 32, contiguous = true, ...at },
  ) =>
    selectArea(
      photo.id,
      { kind: 'color', tolerance, contiguous, ...at },
      change,
    ),
  'select-all': ({ photo }) => selectEverything(photo.id),
  perspective: (context, { corners, aspect }) => {
    const id = stepOf(context, 'picture');
    return edit(context.photo.id, (now) =>
      distortStep(now, id, corners, layerFrame(now), aspect),
    );
  },
  warp: (context, input) => {
    const id = stepOf(context, 'picture');
    const mesh =
      'style' in input ? warpStyle(input.style, input.bend) : input.mesh;
    return edit(context.photo.id, (now) =>
      warpStep(now, id, mesh, layerFrame(now), input.aspect),
    );
  },
  'text-to-shapes': (context) =>
    convertTextToShapes(context.photo.id, stepOf(context, 'text')),
  'area-type': (context, { shape }) => {
    const id = stepOf(context, 'text');
    return edit(context.photo.id, (now) =>
      putTextInShape(now, id, shape, layerFrame(now)),
    );
  },
  'area-type-options': (context, options) =>
    edit(context.photo.id, (now) =>
      setAreaTypeOptions(now, stepOf(context, 'text'), options),
    ),
  'thread-text': (context, input) => {
    const id = stepOf(context, 'text');
    return edit(context.photo.id, (now) =>
      'into' in input ? threadText(now, id, input.into) : unthreadText(now, id),
    );
  },
  'text-on-path': (context, { path }) => {
    const id = stepOf(context, 'text');
    return edit(context.photo.id, (now) =>
      putTextOnPath(now, id, path, layerFrame(now)),
    );
  },
  'to-path': (context) => {
    const shape = stepOf(context, 'shape');
    return edit(context.photo.id, (now) =>
      convertToPath(now, shape, layerFrame(now)),
    );
  },
  'edit-points': (context, { edit: change }) =>
    editPath(context.photo.id, stepOf(context, 'shape'), change),
  'outline-stroke': (context) =>
    outlineStroke(context.photo.id, stepOf(context, 'shape')),
  'offset-path': (context, settings) =>
    offsetShape(context.photo.id, settings, stepOf(context, 'shape')),
  'simplify-path': (context, settings) =>
    simplifyShape(context.photo.id, settings, stepOf(context, 'shape')),
  'smooth-path': (context) =>
    smoothShape(context.photo.id, stepOf(context, 'shape')),
  'add-anchor-points': (context) =>
    addAnchorPointsTo(context.photo.id, placedOf(context)),
  'average-points': (context, { points, axis }) =>
    averagePathPoints(context.photo.id, points, axis),
  'split-into-grid': (context, split) =>
    splitShapesIntoGrid(context.photo.id, placedOf(context), split),
  'divide-objects-below': (context) =>
    divideObjectsBelow(context.photo.id, stepOf(context, 'shape')),
  'clean-up': ({ photo }, parts) => cleanUpPhoto(photo.id, parts),
  'text-wrap': (context, wrap) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) => setTextWrap(now, ids, wrap));
  },
  'straighten-warp': (context, way) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select a perspective warp first.');
    return edit(context.photo.id, (now) => {
      const frame = layerFrame(now);
      return straightenWarp(now, step, way, frame.width / frame.height);
    });
  },
  'symbol-overrides': (context, input) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select an instance first.');
    return edit(context.photo.id, (now) =>
      'reset' in input
        ? resetInstance(now, step, input.part)
        : overrideInstance(now, { stepId: step, ...input }),
    );
  },
  'replace-contents': (context, { file, name }) =>
    replaceContentsWithFile(
      context.photo,
      wholeLayerOf(context),
      file,
      name ?? (file instanceof File ? file.name : 'Picture'),
    ),
  'linked-copy': (context) => {
    const { layer } = context.targets;
    const of = layer?.groupId ?? layer?.stepId;
    if (!of) throw new Error('Select a layer first.');
    return edit(context.photo.id, (now) =>
      copyLinked(now, of, layerFrame(now)),
    );
  },
  'repeat-layer': (context, input) => {
    const { layer } = context.targets;
    if (!layer) throw new Error('Select a layer first.');
    return edit(context.photo.id, (now) =>
      repeatLayer(now, layer.stepId, input?.mode ?? 'radial', layerFrame(now)),
    );
  },
  'break-instance': (context) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select an instance first.');
    return edit(context.photo.id, (now) =>
      breakInstance(now, step, layerFrame(now)),
    );
  },
  'nine-slice': (context, { guides }) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select an instance first.');
    return edit(context.photo.id, (now) => setNineSlice(now, step, guides));
  },
  'live-paint-bucket': (context, { at, fill, more, stroke }) => {
    const step = livePaintStepOf(context);
    return edit(context.photo.id, (now) =>
      stroke
        ? strokeEdge(now, step, { at, ...stroke }, layerFrame(now))
        : paintFace(
            now,
            step,
            { at, color: fill ?? null, fill: more },
            layerFrame(now),
          ),
    );
  },
  'live-paint-gaps': (context, { gap }) => {
    const step = livePaintStepOf(context);
    return edit(context.photo.id, (now) => setLivePaintGap(now, step, gap));
  },
  'expand-live-paint': (context) => {
    const step = livePaintStepOf(context);
    return edit(context.photo.id, (now) =>
      expandLivePaint(now, step, layerFrame(now)),
    );
  },
  'release-compound-path': (context) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new FeatureNeeds(msg('Select a compound path first.'));
    return edit(context.photo.id, (now) =>
      releaseCompoundPath(now, step, layerFrame(now)),
    );
  },
  'release-live-paint': (context) => {
    const step = livePaintStepOf(context);
    return edit(context.photo.id, (now) =>
      releaseLivePaint(now, step, layerFrame(now)),
    );
  },
  'live-effects': (context, change) =>
    changeEffects(context.photo.id, stepOf(context, 'shape'), change),
  'installed-fonts': (context, { font }) =>
    edit(context.photo.id, (now) =>
      setInstalledFont(now, stepOf(context, 'text'), font),
    ),
  'variable-font': (context, { axes, ranges }) =>
    edit(context.photo.id, (now) =>
      setFontVariations(now, stepOf(context, 'text'), axes, ranges),
    ),
  'tab-stops': (context, { stops, paragraphs }) =>
    edit(context.photo.id, (now) =>
      setTabStops(now, stepOf(context, 'text'), stops, paragraphs),
    ),
  'touch-type': (context, { letter, ...touch }) =>
    edit(context.photo.id, (now) =>
      touchType(now, stepOf(context, 'text'), letter, touch),
    ),
  'text-effects': (context, change) =>
    changeEffects(context.photo.id, stepOf(context, 'text'), change),
  'expand-appearance': (context) =>
    expandShape(context.photo.id, stepOf(context, 'shape')),
  'create-gradient-mesh': (context, settings) => {
    const shape = stepOf(context, 'shape');
    return edit(context.photo.id, (now) =>
      createGradientMesh(now, shape, settings ?? {}),
    );
  },
  'layer-comps': ({ photo }, input) =>
    edit(photo.id, (now) => {
      if ('save' in input) return saveComp(now, input.save);
      if ('apply' in input) return applyComp(now, input.apply);
      if ('change' in input) {
        const { id, ...change } = input.change;
        return changeComp(now, id, change);
      }
      return removeComp(now, input.remove);
    }),
  variables: ({ photo }, input) =>
    edit(photo.id, (now) => {
      if ('define' in input) return defineVariable(now, input.define);
      if ('rename' in input) {
        return renameVariable(now, input.rename.id, input.rename.name);
      }
      return removeVariable(now, input.remove);
    }),
  'data-sets': ({ photo }, input) =>
    edit(photo.id, (now) => {
      if ('add' in input) return addDataSet(now, input.add);
      if ('change' in input) {
        const { id, ...change } = input.change;
        return changeDataSet(now, id, change);
      }
      if ('import' in input) {
        return importDataSets(now, input.import.text, {
          replace: input.import.replace,
        });
      }
      if ('apply' in input) {
        return applyDataSet(now, input.apply, (word) =>
          dataSetPicture(photo.id, word),
        );
      }
      return removeDataSet(now, input.remove);
    }),
  'merge-down': (context) =>
    bakeLayers(context.photo.id, {
      kind: 'merge',
      ids: [wholeLayerOf(context)],
    }),
  'fit-background': ({ photo, targets }) => {
    const layer = targets.layer;
    const id = layer && fitLayerOf(photo, layer.groupId ?? layer.id);
    if (!id) throw new FeatureNeeds(msg('Select a picture first.'));
    return edit(photo.id, (now) => fitToBackground(now, id));
  },
  'real-size': async ({ photo, targets }, meters) => {
    const layer = targets.layer;
    const id = layer && fitLayerOf(photo, layer.groupId ?? layer.id);
    if (!id) throw new FeatureNeeds(msg('Select a picture first.'));
    if (meters === null) return findGround(photo.id, id);
    const flow = await realSizeFlow(
      photo,
      id,
      { meters },
      photoPorts(photo.id),
    );
    return commitFlow(photo.id, flow);
  },
  rasterize: (context) =>
    bakeLayers(context.photo.id, { kind: 'rasterize', id: layerOf(context) }),
  'three-d': (context, change) => {
    const step = stepOf(context, 'shape');
    return edit(context.photo.id, (now) => setThreeD(now, step, change));
  },
  'vector-puppet-warp': (context, { pins, mode, ids }) => {
    const bent = ids ?? context.targets.several ?? [stepOf(context, 'shape')];
    return puppetWarpShapes(context.photo.id, [...bent], pins, mode);
  },
  'envelope-distort': (context, envelope) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select a shape, path or text first.');
    return bendWithEnvelope(context.photo.id, step, envelope);
  },
  appearance: (context, change) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select a shape or text first.');
    return changeAppearance(context.photo.id, step, change);
  },
  clip: (context, { by, hide }) =>
    clipLayers(context.photo.id, [layerOf(context)], by, hide),
  'opacity-mask': (context, { by, hide }) =>
    clipLayers(context.photo.id, [layerOf(context)], by, hide, true),
  'select-same': (context, { by }) => {
    const step = context.targets.layer?.stepId;
    if (!step) throw new Error('Select a layer first.');
    return pickSame(context.photo.id, step, by);
  },
  frame: (context, { photoId }) =>
    edit(context.photo.id, (now) => {
      const id = layerOf(context);
      if (!frameOf(now, id)) {
        const stepId = context.targets.layer?.stepId ?? id;
        return makeFrame(now, { stepId, photoId });
      }
      if (!photoId) throw new Error('Pick the photo to put in the frame.');
      return fillFrame(now, id, photoId);
    }),
  'video-clip': (context, change) =>
    edit(context.photo.id, (now) => setTrack(now, layerOf(context), change)),
  transition: (context, change) =>
    edit(context.photo.id, (now) =>
      addTransition(now, layerOf(context), change),
    ),
  'clip-speed': (context, { speed }) =>
    edit(context.photo.id, (now) => setClipSpeed(now, layerOf(context), speed)),
  'clip-sound': (context, sound) =>
    edit(context.photo.id, (now) => setClipSound(now, layerOf(context), sound)),
  'detach-sound': (context) =>
    edit(context.photo.id, (now) => detachSound(now, layerOf(context))),
  'split-clip': (context, { at, ids }) =>
    edit(context.photo.id, (now) =>
      splitClips(
        now,
        ids ??
          mediaClips(now).flatMap(({ id, kind }) =>
            kind === 'video' ? [id] : [],
          ),
        at,
      ),
    ),
  'close-gaps': (context) => edit(context.photo.id, closeGaps),
  keyframe: (context, { channel, ...key }) =>
    edit(context.photo.id, (now) =>
      setKey(now, layerOf(context), channel, key),
    ),
  motion: (context, { motion, amount }) =>
    edit(context.photo.id, (now) =>
      addMotion(now, layerOf(context), motion, amount),
    ),
  'pan-and-zoom': (context, { motion, amount, ...change }) =>
    edit(context.photo.id, (now) =>
      chained(now, [
        (at) => setTrack(at, VIEW_TRACK, change),
        (at) => (motion ? addMotion(at, VIEW_TRACK, motion, amount) : null),
      ]),
    ),
  decontaminate: (context, { amount }) =>
    edit(context.photo.id, (now) =>
      decontaminateColors(now, maskOnOf(context), amount),
    ),
  'pass-through': (context, { on }) =>
    edit(context.photo.id, (now) =>
      setPassThrough(now, wholeLayerOf(context), on),
    ),
  mockup: (context, { corners, strength }) =>
    edit(context.photo.id, (now) =>
      makeMockup(
        now,
        wholeLayerOf(context),
        corners,
        layerFrame(now),
        strength,
      ),
    ),
  'release-clip': (context) =>
    releaseClips(context.photo.id, clippedIds(context.photo, context.targets)),
  flip: (context, { axis }) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) =>
      flipSteps(now, ids, axis, layerFrame(now)),
    );
  },
  skew: (context, skew) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) =>
      skewSteps(now, ids, skew, layerFrame(now)),
    );
  },
  'attach-to-perspective': (context, input) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) =>
      'release' in input
        ? releasePerspective(now, ids, layerFrame(now))
        : attachToPlane(
            now,
            ids.map((id) => ({ ...input, id })),
            layerFrame(now),
          ),
    );
  },
  'make-pattern': (context, input) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) =>
      input && 'art' in input
        ? fillWithPattern(now, ids, input.art, input)
        : input && 'picture' in input
          ? fillWithPattern(now, ids, { picture: input.picture }, input)
          : makePattern(now, ids, { name: input?.name ?? null }),
    );
  },
  'graphic-style': (context, input) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) =>
      'define' in input
        ? defineGraphicStyle(now, {
            from: ids[0],
            id: input.id ?? null,
            name: input.name ?? null,
          })
        : 'apply' in input
          ? applyGraphicStyle(now, ids, input.apply, { merge: input.merge })
          : unlinkGraphicStyle(now, ids),
    );
  },
  curvature: ({ photo }, input) => drawCurvature(photo.id, input),
  'find-replace': ({ photo }, { find, replace, ...options }) =>
    replaceInPhoto(photo.id, find, replace, options),
  'check-spelling': ({ photo }, input) => {
    for (const word of input?.learn ?? []) learnWord(word);
    for (const word of input?.forget ?? []) forgetWord(word);
    return checkPhotoSpelling(
      photo.id,
      input?.language ? { language: input.language } : {},
    );
  },
  'change-case': ({ photo }, { to, stepIds }) =>
    changeTextCase(photo.id, to, stepIds),
  'smart-punctuation': ({ photo }, input) => {
    const { stepIds, ...options } = input ?? {};
    return punctuateText(photo.id, options, stepIds);
  },
  'find-font': ({ photo }, input) =>
    input
      ? replaceFontIn(photo.id, input.from, input.to, input.stepIds)
      : fontsInPhoto(photo.id),
  'magnetic-pen': ({ photo }, input) => drawMagneticPen(photo.id, input),
  'stroke-path': (context, { ids, ...input }) => {
    const named = ids ?? placedOf(context);
    return edit(context.photo.id, (now, others) =>
      strokePath(now, { ...input, ids: named }, layerFrame(now), others),
    );
  },
  'trim-marks': ({ photo }, { ids, ...marks }) =>
    edit(photo.id, (now, others) =>
      createTrimMarks(now, layerFrame(now), ids, marks, others),
    ),
  'line-tools': ({ photo }, input) =>
    edit(photo.id, (now, others) =>
      drawLines(now, input, layerFrame(now), others),
    ),
  pencil: ({ photo }, input) => drawPencil(photo.id, input),
  'path-eraser': ({ photo }, input) => erasePathLayers(photo.id, input),
  'smooth-tool': ({ photo }, input) => smoothPathLayers(photo.id, input),
  'join-tool': ({ photo }, input) => joinWithScrub(photo.id, input),
  'liquify-tools': ({ photo }, input) => liquifyPathLayers(photo.id, input),
  shaper: ({ photo }, input) => drawShaper(photo.id, input),
  'spray-symbols': ({ photo }, { setId, ...input }) =>
    spraySymbols(photo.id, input, setId),
  symbolism: (context, { tool, ...input }) =>
    symbolismStroke(context.photo.id, layerOf(context), tool, input),
  'blob-brush': ({ photo }, input) => drawBlob(photo.id, input),
  'erase-shapes': ({ photo }, input) => eraseShapes(photo.id, input),
  knife: async ({ photo }, input) => !!(await knifeShapes(photo.id, input)),
  'shape-builder': ({ photo }, { ids, ...strokes }) =>
    buildShapes(photo.id, ids ?? photo.steps.map(({ id }) => id), strokes),
  'part-in-front': (context, { around }) =>
    edit(context.photo.id, (now) => partInFront(now, layerOf(context), around)),
  'fill-area': ({ photo }, input) => fillSelection(photo.id, input),
  'stroke-area': ({ photo }, input) => strokeSelection(photo.id, input),
  'path-from-area': ({ photo }, input) => selectionToPath(photo.id, input),
  'retouch-area': ({ photo }, input) => retouchSelection(photo.id, input),
  'sky-replacement': ({ photo }, input) => putSky(photo.id, input),
  // As the Erase button does it, told by itself what it is on.
  'delete-area': async ({ photo }) =>
    eraseSelected(
      photo.id,
      {
        aim: 'auto',
        blank: await hasBlankBottom(photo, photoPorts(photo.id)),
      },
      'model',
    ),
  'mask-from-area': (context) =>
    maskFromSelection(context.photo.id, [maskOnOf(context)]),
  'live-mask': (context, input) => {
    const id = layerOf(context);
    return edit(context.photo.id, (now) =>
      'shape' in input
        ? maskShape(now, id, input.shape, input.change, {
            sampleAll: input.sampleAll,
          })
        : 'part' in input
          ? changeMaskPart(now, id, input.part, input.change)
          : 'modify' in input
            ? modifyMask(now, id, input.modify)
            : liveMaskFromSelection(now, id),
    );
  },
  'copy-area': ({ photo }, input) => copySelection(photo.id, input?.from),
  'feather-area': ({ photo }, { feather }) =>
    featherSelection(photo.id, feather),
  'transform-selection': ({ photo }, transform) =>
    transformSelection(photo.id, transform),
  'modify-selection': ({ photo }, change) =>
    edit(photo.id, (now) => modifyArea(now, change, layerFrame(now))),
  'save-selection': ({ photo }, input) => saveSelection(photo.id, input),
  'saved-selections': ({ photo }, input) =>
    'load' in input
      ? loadSelection(photo.id, input.load, input.change)
      : 'rename' in input
        ? renameChannel(photo.id, input.rename, input.name)
        : deleteChannel(photo.id, input.delete),
  'invert-area': ({ photo }) => invertByHand(photo.id),
  'crop-to-selection': ({ photo }) => cropToSelection(photo.id),
  'history-brush': ({ photo }, input) => historyBrush(photo.id, input),
  'pattern-brush': ({ photo }, input) =>
    edit(photo.id, (now, others) => paintPattern(now, input, others)),
  'heal-blemishes': async ({ photo }, input) => {
    const found = await findBlemishesFlow(photo, photoPorts(photo.id));
    if ('problem' in found) {
      throw new FeatureNeeds(msg('No face was found'));
    }
    const { sensitivity = BLEMISH_SENSITIVITY, own = false } = input ?? {};
    const { healed } = sortBlemishes(found.marks, { sensitivity, own });
    return edit(photo.id, (now, others) =>
      healBlemishes(
        now,
        { strokes: healed.map(blemishStroke), after: found.after },
        others,
      ),
    );
  },
  'heal-dust': async ({ photo }, input) =>
    commitFlow(
      photo.id,
      await dustFlow(photo, photoPorts(photo.id), input?.sensitivity),
    ),
  'open-eyes': async ({ photo }, { face, from }) => {
    const found = orderFaces(await photoPorts(photo.id).faces())[face - 1];
    if (!found) throw new FeatureNeeds(msg('No face was found'));
    const eyes: EyesFound[] = [];
    await findOpenEyes(photo.id, found, {
      ids: [from],
      onFound: (one) => eyes.push(one),
    });
    for (const { look } of eyes) look.close();
    if (!eyes.length) {
      throw new FeatureNeeds(msg('No other photo of them has their eyes open'));
    }
    const made = await openEyesFrom(photo.id, found, eyes[0]);
    return made.done ? made.result.stepId : undefined;
  },
  'photo-text': async ({ photo }, input) => {
    const none = () => new FeatureNeeds(msg('There is no text in the photo'));
    const ports = photoPorts(photo.id);
    const found = await findWordsFlow(photo, ports);
    if ('problem' in found) throw none();
    const lines = await linesApart(
      photo,
      found.lines.filter((_, i) => input?.lines?.includes(i) ?? true),
      ports,
    );
    const flow = wordsToTextFlow(
      photo,
      { lines, fill: input?.fill ?? 'texture' },
      ports,
    );
    const made = commitFlow(photo.id, flow);
    if (!made.done) throw none();
    return made.result.textIds;
  },
  'visualize-spots': ({ photo }, input) => photoSpots(photo.id, input),
  deselect: ({ photo }) => deselect(photo.id),
  'record-measurements': ({ photo }) => recordSelection(photo.id),
  'scale-bar': ({ photo }, input) =>
    edit(photo.id, (now, others) =>
      addScaleBar(now, layerFrame(now), { length: input?.length, others }),
    ),
  align: (context, { how, options }) => {
    const ids = placedOf(context);
    return edit(context.photo.id, (now) =>
      alignSteps(now, ids, how, {
        frame: layerFrame(context.photo),
        pictureAspect,
        ...options,
      }),
    );
  },
  'transform-each': (context, how) => {
    const ids = severalOf(context);
    return edit(context.photo.id, (now) =>
      transformEach(now, ids, how, layerFrame(now)),
    );
  },
  'auto-align-layers': (context, input) =>
    autoAlignLayers(context.photo.id, thingsIn(context), input?.reference),
  'auto-blend-layers': (context, input) =>
    autoBlendLayers(context.photo.id, thingsIn(context), input?.method),
  'transform-again': (context, input) => {
    if (!transformAgain(context.photo.id, placedOf(context), input)) {
      throw new FeatureNeeds(msg('Move, scale or turn something first.'));
    }
  },
  arrange: (context, { how, options }) => {
    const ids = severalOf(context);
    return edit(context.photo.id, (now) =>
      arrangeSteps(now, ids, how, {
        size: layerFrame(context.photo),
        pictureAspect,
        ...options,
      }),
    );
  },
  'objects-on-path': (context, input) => {
    const ids = thingsIn(context);
    if (input && 'release' in input) {
      return edit(context.photo.id, (now) =>
        releaseFromPath(now, ids[0] ?? ''),
      );
    }
    const path =
      input?.path ?? lineAmong(context.photo, ids, layerFrame(context.photo));
    if (!path)
      throw new FeatureNeeds(
        msg('Pick the line they go on too: a path or a shape.'),
      );
    return edit(context.photo.id, (now) =>
      putOnPath(
        now,
        { ...input, ids: ids.filter((id) => id !== path), path },
        layerFrame(now),
      ),
    );
  },
  combine: (context, { op }) =>
    combineShapes(context.photo.id, severalOf(context), op),
  'make-with-top-object': (context) => {
    const ids = severalOf(context);
    return edit(context.photo.id, (now) => makeWithTopObject(now, ids));
  },
  'live-blend': (context, input) => {
    const [from, to] = thingsIn(context);
    const given = input ?? { from, to };
    if (!given.from)
      throw new FeatureNeeds(msg('Select the two shapes to blend first.'));
    const { photo } = context;
    const [a, b] = [given.from, given.to].map((id) =>
      photo.steps.find((step) => step.id === id),
    );
    const problem =
      a && b && (given.action ?? 'make') === 'make'
        ? blendProblem(a, b, layerFrame(photo))
        : null;
    if (problem) {
      throw new FeatureNeeds(
        problem === 'text'
          ? msg('Letters blend only with letters. Convert the text to a path.')
          : msg('Only shapes, paths and texts blend.'),
      );
    }
    return liveBlend(context.photo.id, given);
  },
  'compound-path': (context) => {
    const ids = thingsIn(context);
    return edit(context.photo.id, (now) =>
      makeCompoundPath(now, ids, layerFrame(now)),
    );
  },
  'make-live-paint': (context) => {
    const ids = thingsIn(context);
    return edit(context.photo.id, (now) =>
      makeLivePaint(now, ids, layerFrame(now)),
    );
  },
  merge: (context) =>
    bakeLayers(context.photo.id, { kind: 'merge', ids: severalOf(context) }),
  'copy-to-all': ({ photo }) => {
    const { order, copySteps } = usePhotoStore.getState();
    return copySteps(
      photo.id,
      order.filter((id) => id !== photo.id),
    );
  },
  'sync-settings': ({ photo }, input) =>
    syncPhotoSettings(
      photo.id,
      input.to ??
        usePhotoStore.getState().order.filter((id) => id !== photo.id),
      input.parts,
    ),
  'develop-presets': ({ photo }, input) => {
    if ('save' in input) return saveDevelopPreset(photo.id, input.save);
    return removeDevelopPreset(input.remove);
  },
  'match-exposure': ({ photo }, input) =>
    matchTotalExposures(
      photo.id,
      input?.to ??
        usePhotoStore.getState().order.filter((id) => id !== photo.id),
    ),
  'auto-settings': ({ photo }, input) =>
    autoPhotoSettings(input?.photos ?? [photo.id], input?.parts),
  'pick-white-balance': ({ photo }, at) => pickWhiteBalance(photo.id, at),
  'focus-blur': ({ photo, targets }, on) => {
    if (!targets.layer) throw new FeatureNeeds(msg('Select a layer first.'));
    return focusByHand(photo.id, targets.layer.stepId, on ?? null);
  },
  'lens-profile': ({ photo }, input) => applyLensProfile(photo.id, input ?? {}),
  'white-paper': async ({ photo }, { paper, to, ...amounts } = {}) => [
    ...(await applyWhitePaper(to ?? [photo.id], paper ?? null, amounts)),
  ],
  'auto-sync': ({ photo }, { on, to, parts }) =>
    setAutoSync(
      on
        ? {
            from: photo.id,
            ...(to ? { to } : {}),
            ...(parts ? { parts } : {}),
          }
        : null,
    ),
  'export-all': (_context, input) => downloadAllPhotos(input?.saveFor),
  print: (_context, input) => {
    const base = PRINT_TEMPLATES.find(
      (each) => each.name === input?.template,
    )?.settings;
    return downloadPrint(
      input?.photos ?? usePhotoStore.getState().order,
      normalizePrintSettings(input?.settings, base),
    );
  },
  book: (_context, input) =>
    downloadBook(
      input?.photos ?? usePhotoStore.getState().order,
      normalizeBookSettings(input?.settings),
    ),
  'web-gallery': (_context, input) =>
    downloadGallery(
      input?.photos ?? usePhotoStore.getState().order,
      normalizeWebGallerySettings(input?.settings),
    ),
  'before-after': (_context, input) =>
    downloadBeforeAfter(
      input?.photos ?? usePhotoStore.getState().order,
      normalizeBeforeAfter(input?.settings),
    ),
  'work-video': ({ photo }, input) =>
    saveWorkVideo(photo.id, { ...DEFAULT_WORK_VIDEO, ...input }),
  slideshow: (_context, input) => {
    const base = SLIDESHOW_TEMPLATES.find(
      (each) => each.name === input?.template,
    )?.settings;
    return downloadSlideshow(
      input?.photos ?? usePhotoStore.getState().order,
      normalizeSlideshowSettings(input?.settings, base),
      input?.music,
    );
  },
  'export-photos': (_context, input) => {
    const base = input?.preset
      ? exportPreset(input.preset)?.settings
      : lastExportSettings();
    if (!base) return Promise.resolve(null);
    return downloadPhotos(
      input?.photos ?? usePhotoStore.getState().order,
      normalizeExportSettings(input?.settings, base),
    );
  },
};

/** Whether `runFeature` knows how to run feature `id`. */
export const isRunnable = (id: string) =>
  id.startsWith('layer:') || Object.hasOwn(RUNNERS, id);

/** A layer put on the photo; a brush's first stroke makes its layer. */
function runLayer(
  { photo, targets }: Context,
  toolId: string,
  name: string,
  input: LayerFeatureInput,
) {
  const kind = layerKindOf(toolId);
  if (kind === 'matting') {
    const on = layerHolding(photo, targets);
    return on ? (edit(photo.id, (now) => addMatting(now, on)) ?? null) : null;
  }
  if (
    kind === 'clone' ||
    kind === 'heal' ||
    kind === 'dodge' ||
    kind === 'rub'
  ) {
    if (!input?.stroke) throw new Error('Paint a stroke first.');
    return retouchStroke(photo, kind, input.stroke, input.values);
  }
  if (kind === 'inpaint') {
    if (!input?.area) throw new Error('Say what to fill first.');
    return removeArea(photo, input.area, input.fill);
  }
  if (kind === 'patch') {
    if (!input?.area || !input.patch) {
      throw new Error('Say the area and where it goes first.');
    }
    return patchPhotoArea(photo, input.area, input.patch);
  }
  if (kind === 'liquify') {
    if (!input?.stroke) throw new Error('Paint a stroke first.');
    const { stroke } = input;
    const { selection } = photo;
    const selected =
      selection.kind === 'step'
        ? photo.steps.find((step) => step.id === selection.stepId)
        : undefined;
    const id =
      selected && isLiquifyStep(selected)
        ? selected.id
        : addLayer(photo, { toolId: LIQUIFY_TOOL, name, values: input.values });
    return id
      ? (edit(photo.id, (now) => addLiquifyStrokes(now, id, [stroke])) ?? id)
      : null;
  }
  const by = uprightAsked(toolId, input?.values?.upright);
  if (by) return addStraightened(photo, by, name, input?.values ?? {});
  return addLayer(photo, { toolId, name, values: input?.values });
}

/**
 * Adds a Lens correction that is to straighten the photo by itself: with
 * the sliders found for it, never measured as it is drawn. What else it is
 * given is added whatever is found, and why nothing was is said.
 */
async function addStraightened(
  photo: Photo,
  by: LensBy,
  name: string,
  { upright: _by, ...rest }: FormValues,
): Promise<string | null> {
  const put = (values: FormValues) => (now: PhotoDocument, others: string[]) =>
    layerEdit(now, { toolId: LENS_TOOL, name, values }, others);
  const plain = put(rest)(photo, []);
  if (!plain) return null;
  const said = await findPerspective(photo.id, by, {
    draft: settle(photo, plain),
    lens: plain.result,
  });
  const found = 'found' in said && said.found.changes ? said.found : null;
  const about = 'found' in said ? said.found.said : said.problem;
  const words = about && straightWords(about, by);
  if (!found && !Object.keys(rest).length) {
    if (words) throw new FeatureNeeds(words);
    return null;
  }
  if (words) toast.add({ type: 'info', title: translate(words) });
  const values = found ? stoodValues(rest, found) : rest;
  return usePhotoStore.getState().edit(photo.id, put(values)) ?? null;
}

/**
 * Runs feature `id` on photo `photoId`, on what is selected and picked
 * there, with its input. Returns what its edit returns (a step's id, the
 * outcome); throws saying why when it can't (no such feature, nothing
 * selected it works on, an input missing).
 */
export function runFeature<Id extends FeatureId>(
  photoId: string,
  id: Id,
  input?: FeatureInput<Id>,
): unknown {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const feature = getFeature(id);
  if (!feature) throw new Error(`There is no feature ${id}.`);
  const { photoId: on, ids } = usePicked.getState();
  const context: Context = {
    photo,
    targets: featureTargets(photo, {
      picked: on === photoId ? ids : [],
      photos: usePhotoStore.getState().order.length,
      clear: canBeClear,
    }),
  };
  if (feature.applies && !feature.applies(photo, context.targets)) {
    throw new FeatureNeeds(msg('It can’t work on what is selected.'));
  }
  if (id.startsWith('layer:')) {
    return runLayer(context, id, feature.name, input as LayerFeatureInput);
  }
  const run = RUNNERS[id as keyof FeatureInputs] as (
    context: Context,
    input: unknown,
  ) => unknown;
  return run(context, input);
}
