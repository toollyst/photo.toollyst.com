// A window in memory, for tests: photos with their documents, and what a
// window does with an edit (drafts it, or commits it for callers that may
// write). With it the providers run with no store and no render worker.

import type { JsonValue, ToolContext } from '@photo/director-mcp';
import {
  ARTBOARD_GAP,
  type AutoSync,
  actionSummary,
  artboardGrid,
  type BakePlan,
  type BeforeAfterSettings,
  type BookSettings,
  bookPages,
  broaderKeywords,
  broughtBack,
  type CollageSettings,
  type Collection,
  changedAction,
  changeInfo,
  developPresetAssets,
  type Edit,
  type Element,
  EXPORT_PRESETS,
  type ExportPreset,
  type ExportSettings,
  edgesKeep,
  elementFile,
  elementOf,
  exportSizing,
  exposureOf,
  type FaceBox,
  type FileFocus,
  type FileMetadata,
  type FontFile,
  findEdges,
  followLibrary,
  goneTo,
  type History,
  importSvgLayers,
  isStepOn,
  type KeptDevelopPreset,
  type KeywordEntry,
  layerCanvas,
  levelByLens,
  libraryEntries,
  libraryPart,
  libraryUpdates,
  type MetadataPreset,
  measuredInUnits,
  NO_HISTORY,
  NO_INFO,
  NO_PEOPLE,
  type Nudges,
  openEyesFlow,
  type PeopleIndex,
  type PhotoAction,
  type PhotoDocument,
  type PhotoInfo,
  type PhotoPorts,
  type PhotoStack,
  type PrintSettings,
  peopleIn,
  placedBounds,
  placedItems,
  playAction,
  printPages,
  putFaces,
  readElement,
  readKeywordFile,
  recordCommands,
  removeFromLibrary,
  removeKeyword,
  renamedPhotos,
  renameKeywordIn,
  type SharedItems,
  type SlideshowSettings,
  type Snapshot,
  type SyncPart,
  saveToLibrary,
  setArtboards,
  setKeyword,
  settle,
  settleOn,
  slideshowLength,
  slideshowSlides,
  standByGathered,
  WATCH_SETTINGS,
  type WatchedFolder,
  type WebGallerySettings,
  withEdit,
  withKeptLogo,
} from '@photo/doc';
import type {
  AreaAnswer,
  AreaAsk,
  AreaJob,
  AreaMeasured,
  CullReading,
  DustSpeck,
  FaceBlemish,
  LineSet,
  Person,
  Rect,
  TracedPicture,
  TraceJob,
  TraceSettings,
} from '@photo/engine';
import {
  BODY_POINT_COUNT,
  combinePaths,
  countLevels,
  isOutlinable,
  JOINTS,
  lensName,
  type OutlineProblem,
  type Paper,
  planText,
  readLcp,
  readSvg,
  type TextOutline,
  TraceStoppedError,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';

import type {
  CheckDeps,
  DocumentDeps,
  HistoryEdit,
  ModelItemView,
  ModelsDeps,
  OpenEyesFound,
  PhotoView,
  PixelPart,
  RecentWork,
  RenderDeps,
  RunDeps,
  WorkspaceDeps,
  WorkspaceView,
} from '../src';
import type { KeptLutView } from '../src/document/deps';
import type { MergeDeps } from '../src/document/merge';
import { type LitPupil, litPupils } from './pupils';

/**
 * A face's kept points (`facePoints`) for a face centred at `x`, `y` (0–1),
 * `size` wide: an oval outline, two eyes, lips, a nose, brows and nostrils, as a
 * model finds them.
 */
/** The stand-in dictionary's words. */
const STAND_IN_WORDS = new Set(['big', 'sale', 'today', 'only', 'the', 'and']);

export function faceAt(x: number, y: number, size = 0.3): number[] {
  const ring = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    count: number,
    start: number,
  ) =>
    Array.from({ length: count }, (_, i) => {
      const t = start + (i / count) * Math.PI * 2;
      return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
    }).flat();
  const a = size / 2;
  return [
    ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
    ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, 0),
    ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI),
    x,
    y + a * 0.15,
    ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, 0),
    ...ring(x, y + a * 0.25, a * 0.12, a * 0.05, 8, Math.PI),
  ].map((n) => Math.round(n * 10000) / 10000);
}

/**
 * A body's 33 points as the pose model gives them: someone standing with
 * the middle of their shoulders at `x`, their head at `top`, `height` tall
 * (0–1 of the picture). Points the reshaping doesn't use sit at the chest.
 */
export function bodyAt(x: number, top: number, height: number): number[] {
  const at = (dx: number, dy: number) => [x + dx * height, top + dy * height];
  const joints: Record<keyof typeof JOINTS, number[]> = {
    nose: at(0, 0.05),
    leftShoulder: at(0.12, 0.18),
    rightShoulder: at(-0.12, 0.18),
    leftElbow: at(0.15, 0.36),
    rightElbow: at(-0.15, 0.36),
    leftWrist: at(0.16, 0.52),
    rightWrist: at(-0.16, 0.52),
    leftHip: at(0.06, 0.5),
    rightHip: at(-0.06, 0.5),
    leftKnee: at(0.06, 0.72),
    rightKnee: at(-0.06, 0.72),
    leftAnkle: at(0.06, 0.95),
    rightAnkle: at(-0.06, 0.95),
  };
  const points: number[] = [];
  for (let i = 0; i < BODY_POINT_COUNT; i++) points.push(...at(0, 0.3));
  for (const [name, [px, py]] of Object.entries(joints)) {
    const i = JOINTS[name as keyof typeof JOINTS];
    points[i * 2] = px;
    points[i * 2 + 1] = py;
  }
  return points.map((n) => Math.round(n * 10000) / 10000);
}

const corners = (...at: [number, number][]) => ({
  closed: true,
  points: at.map(([x, y]) => ({ x, y })),
});

/**
 * What the tracer gives for a picture here: a white ground with a hole, a
 * red shape where the hole is, and a blue square, 200 × 150.
 */
export const TRACED: TracedPicture = {
  preset: 'logo',
  width: 200,
  height: 150,
  shapes: [
    {
      color: '#ffffff',
      path: [
        corners([0, 0], [200, 0], [200, 150], [0, 150]),
        corners([20, 20], [60, 20], [60, 60], [20, 60]),
      ],
    },
    {
      color: '#dc1414',
      path: [corners([20, 20], [60, 20], [60, 60], [20, 60])],
    },
    {
      color: '#1428dc',
      path: [corners([120, 40], [180, 40], [180, 100], [120, 100])],
    },
  ],
};

/** A photo's levels: more than one of them. */
const BINS = Uint32Array.from({ length: 256 }, (_, v) =>
  v % 100 === 9 ? 1 : 0,
);
/** An empty canvas's: one. */
const ONE_BIN = Uint32Array.from({ length: 256 }, (_, v) =>
  v === 255 ? 3 : 0,
);
const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const HALF = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
const MOST = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };

/**
 * What a picture says of a place on it: the thing at any point is a box
 * half its size, and one most of it as a whole; two people, left and right;
 * one color; and by name two cups, the surer the right one.
 */
export function seenIn(ask: AreaAsk): AreaAnswer {
  const cell = [new Uint8ClampedArray(1)];
  switch (ask.kind) {
    case 'object':
      return {
        kind: 'object',
        answers: {
          width: 1,
          height: 1,
          view: { x: 0, y: 0, width: 1, height: 1 },
          masks: [...cell, ...cell, ...cell],
          boxes: [HALF, HALF, MOST],
          first: 'part',
          takes: ['part', 'whole'],
        },
      };
    case 'people':
      return {
        kind: 'people',
        found: {
          width: 1,
          height: 1,
          classes: new Float32Array(6),
          faces: [],
        },
        people: {
          labels: new Int32Array(1),
          persons: [
            { box: { x: 0, y: 0, width: 0.4, height: 1 }, face: null },
            { box: { x: 0.6, y: 0, width: 0.4, height: 1 }, face: null },
          ],
        },
      };
    case 'color':
      return { kind: 'color', color: '#102030' };
    case 'named':
      return {
        kind: 'named',
        things: /cup|컵/.test(ask.words)
          ? [
              { box: { x: 0.6, y: 0.5, width: 0.1, height: 0.2 }, sure: 0.812 },
              { box: { x: 0.2, y: 0.5, width: 0.1, height: 0.2 }, sure: 0.4 },
            ]
          : [],
        color: /red|빨간/.test(ask.words) ? 'red' : null,
      };
    case 'outline':
      // The one on the right is red.
      return { kind: 'outline', is: !ask.color || ask.boxes[ask.at].x > 0.5 };
    default:
      throw new Error(`Nothing here says its ${ask.kind}.`);
  }
}

/**
 * The box (0–1) a selection covers, as the window would measure it: the
 * boxes, ellipses and layers (their boxes) it adds, not inverted; any other,
 * all of the picture.
 */
function areaBoxOf(job: AreaJob, photo?: PhotoDocument): Rect | null {
  const boxes = job.parts.map(({ op, shape }) => {
    if (op !== 'add') return null;
    if (shape.kind === 'rect' || shape.kind === 'ellipse') return shape.rect;
    return shape.kind === 'layer' && photo
      ? placedBounds(
          photo,
          shape.jobs.map(({ id }) => id),
        )
      : null;
  });
  if (job.invert || !boxes.length || boxes.some((box) => !box)) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const all = boxes as Rect[];
  const left = Math.min(...all.map((box) => box.x));
  const top = Math.min(...all.map((box) => box.y));
  const right = Math.max(...all.map((box) => box.x + box.width));
  const bottom = Math.max(...all.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export type MemoryWindow = DocumentDeps &
  RenderDeps &
  CheckDeps &
  WorkspaceDeps &
  ModelsDeps & {
    /** What is measured of the selection (`measureArea`), pixels aside. */
    measuredArea: AreaMeasured | null;
    /** The on-device model items, as `models` reads them. */
    modelItems_: ModelItemView[];
    /** What the picture says of a place on it (`PhotoPorts.answer`): `seenIn`, unless a test says. */
    answers: PhotoPorts['answer'];
    /** How much of the picture an area covers, 0–1: as much as the box round it, unless a test says. */
    shares: PhotoPorts['areaShare'];
    /** The photos as committed. */
    committed: Map<string, PhotoDocument>;
    /** Drafts not accepted yet, by photo. */
    drafts: Map<string, PhotoDocument>;
    /** Every edit taken, in order. */
    taken: { photoId: string; label: string }[];
    /** Files the edits brought (`Edit.assets`), kept as the window keeps them. */
    assets: Map<string, Blob>;
    rendered: {
      photoId: string;
      longestSide: number;
      region?: { x: number; y: number; width: number; height: number };
      /** A document drawn in place of the photo's own (a view, as it was before): its layers. */
      layers?: string[];
      /** Of what models answered before alone. */
      keptOnly?: true;
    }[];
    /** The photos opened from a camera RAW file. */
    raws: Set<string>;
    /** Each photo's size and background, as opened. */
    canvases: Map<string, { width: number; height: number; color: string }>;
    exported: {
      photoId: string;
      saveFor: string;
      format: string | null;
      bits?: number;
    }[];
    /** Every export with settings, in order. */
    exportedWith: {
      photoIds: string[];
      settings: ExportSettings;
      save: boolean;
    }[];
    /** Every print, in order. */
    printedWith: {
      photoIds: string[];
      settings: PrintSettings;
      save: boolean;
    }[];
    /** Every book, in order. */
    booksWith: {
      photoIds: string[];
      settings: BookSettings;
      save: boolean;
    }[];
    /** Every photo before and after, in order. */
    beforeAfterWith: {
      photoIds: string[];
      settings: BeforeAfterSettings;
      save: boolean;
    }[];
    /** Every merge of photos into a new one, and every collage, in order. */
    mergesWith: ({ photoIds: string[] } & Parameters<
      MergeDeps['mergePhotos']
    >[2])[];
    collagesWith: { photoIds: string[]; settings: CollageSettings }[];
    /** Every web gallery, in order. */
    galleriesWith: {
      photoIds: string[];
      settings: WebGallerySettings;
      save: boolean;
    }[];
    /** Every slideshow, in order. */
    slideshowsWith: {
      photoIds: string[];
      settings: SlideshowSettings;
      save: boolean;
    }[];
    /** The person's export presets. */
    presets: ExportPreset[];
    /** The logos kept with them, by id: the photo each was made from. */
    exportLogos: Map<string, string>;
    /** Why keeping export presets fails, as a full disk; null when it doesn't. */
    exportPresetsFailing: string | null;
    /** The files something else changed in the folder kept up with. */
    changedThere: string[];
    /** The LUTs kept on the device; `gone`: its file isn't where it was. */
    luts: (KeptLutView & { gone?: boolean })[];
    /** Those used, by id, in order. */
    lutsUsed: string[];
    /** Photos with no photo at their bottom: an empty canvas. */
    blanks: Set<string>;
    /** The library kept on the device. */
    library: SharedItems;
    /** The files its styles name, by asset id (and a font's name). */
    libraryFiles: Map<string, { blob: Blob; font?: FontFile }>;
    /** The develop presets kept on the device, with the files their settings name. */
    developPresets_: KeptDevelopPreset[];
    /** The actions kept on the device. */
    actions_: PhotoAction[];
    /** The photo being recorded, from which of its commits. */
    recordingFrom: { photoId: string; name: string; at: number } | null;
    /** Why the device can't keep actions now (a full disk); null when it can. */
    actionsFailing: string | null;
    /** Each commit, by photo, as the window's undo steps keep it. */
    commits: Map<
      string,
      { label: string; before: PhotoDocument; after: PhotoDocument }[]
    >;
    /** Every action played on works in Recent, in order. */
    playedOnWorks: { workIds: string[]; actionId: string }[];
    /** Every bake drawn, in order. */
    baked: { photoId: string; plan: BakePlan }[];
    /** Every area drawn as a mask, in order. */
    areas: { photoId: string; job: AreaJob }[];
    /** How many pictures were kept as assets. */
    kept: number;
    /** The faces the face model finds on each photo (`faceAt`); none if not set. */
    faces: Map<string, number[][]>;
    /** The bodies the pose model finds on each photo (`bodyAt`); none if not set. */
    bodies: Map<string, number[][]>;
    /** The pupils a flash lit on each photo, in its pixels; none if not set. */
    redEyes: Map<string, LitPupil[]>;
    /** The photos of whoever is on each photo with their eyes open, the best first. */
    openEyes_: Map<string, OpenEyesFound[]>;
    /** How far from each other two pictures are along the eyes' edge. */
    eyesEdge: number;
    /** The marks on the skin of a photo's faces. */
    blemishes: Map<string, FaceBlemish[]>;
    /** The dust found in each photo. */
    dust: Map<string, DustSpeck[]>;
    /** What a line of a photo is taken apart into, whatever it says. */
    lineSet: LineSet | null;
    /** The people the people model finds on each photo, left to right; none if not set. */
    people: Map<string, Person[]>;
    /** Every trace asked for, in order; each gives `tracedAs`. */
    traced: { photoId: string; job: TraceJob; settings: TraceSettings }[];
    /** What a trace gives: TRACED unless a test sets another. */
    tracedAs: TracedPicture;
    /**
     * A trace that takes its time: set, each trace waits until its call is
     * canceled or `stopTrace` stops it (the window's Cancel), as the
     * window's would.
     */
    holdTrace: boolean;
    /** Stops the trace being held, as the window's Cancel does; null when none is. */
    stopTrace: (() => void) | null;
    /** How many traces stopped, by their call's cancel or `stopTrace`. */
    tracesStopped: number;
    activeId: string | null;
    /** The steps picked together on a photo, as `select` with `same` picks them. */
    picked: Map<string, string[]>;
    renamed: Record<string, string>;
    /** Steps that failed to draw on each photo, by id, and why. */
    errors: Map<string, Record<string, string>>;
    /** Why a photo couldn't be calculated at all, by its name. */
    uncalculated: Map<string, string>;
    /**
     * Photos that opened smaller than their files, and what the window says
     * of it: a picture whose name starts "huge" opens so.
     */
    openedSmaller: Map<string, string>;
    /** What is said about each open photo; unset is nothing. */
    info: Map<string, PhotoInfo>;
    /** What each open photo's file says, by photo. */
    files: Map<string, FileMetadata>;
    /** Where each one's camera focused, by photo. */
    focus: Map<string, Pick<FileFocus, 'places' | 'sure'>>;
    collections_: Collection[];
    stacks_: PhotoStack[];
    keywords_: KeywordEntry[];
    metadataPresets_: MetadataPreset[];
    people_: PeopleIndex;
    /** The faces the device's models find in each photo, by work id. */
    faces_: Record<string, { box: FaceBox; vector: number[] }[]>;
    /** What culling reads in each work (set by a test); those without one can't be read. */
    culling_: Record<string, CullReading>;
    /** The photos kept twice (set by a test). */
    duplicates_: string[][];
    watched_: WatchedFolder[];
    /** The works kept small too. */
    small_: Set<string>;
    /** Library files brought in, and made: which works. */
    libraries_: unknown[];
    snapshots_: Map<string, Snapshot[]>;
    /** Auto Sync as set; null when off. */
    autoSync_: AutoSync | null;
    /** Whether the person tells the agent where photos were taken (Settings › AI). */
    shareLocation_: boolean;
    /** Every picture a flow measured, by photo. */
    measured: string[];
    /** Every picture whose levels were counted as the window has it, by the step before it. */
    counted: { photoId: string; after: string }[];
    /**
     * Works edited before, newest first; one whose photo the device can't
     * find (`lost`) makes the app ask the person.
     */
    recent: (RecentWork & { lost?: boolean })[];
    /** Every sync of settings into kept works, in order. */
    nudgedWorks: { workIds: string[]; by: Nudges }[];
    syncedWorks: { from: string; workIds: string[]; parts: SyncPart[] }[];
    /** Develop presets put on works in Recent, by name. */
    presetsOnWorks: { preset: string; workIds: string[]; amount: number }[];
  };

/** The files a library's items name. */
const filesOf = (items: SharedItems) => [
  ...new Set(libraryEntries(items).flatMap(({ assets = [] }) => assets)),
];

export function createMemoryWindow(
  names: string[] = ['beach.jpg'],
): MemoryWindow {
  const open = [...names];
  const committed = new Map(names.map((name) => [name, EMPTY]));
  const canvases = new Map(
    names.map((name) => [
      name,
      { width: 1600, height: 1200, color: '#808080' },
    ]),
  );
  const drafts = new Map<string, PhotoDocument>();
  /**
   * The picture the layers draw on, as the window works it out (the
   * editor's `layerFrame`): the photo through the canvas steps of the
   * document the caller sees.
   */
  const sourceOf = (name: string) => ({
    width: canvases.get(name)?.width ?? 1600,
    height: canvases.get(name)?.height ?? 1200,
  });
  const frameOf = (name: string) => {
    const source = sourceOf(name);
    const document = drafts.get(name) ?? committed.get(name) ?? EMPTY;
    return layerCanvas(document, source) ?? source;
  };
  const histories = new Map<string, History<HistoryEdit>>();
  const historyOf = (photoId: string): History<HistoryEdit> =>
    histories.get(photoId) ?? NO_HISTORY;
  /** The photo at the end of the history given. */
  const walk = (photoId: string, next: History<HistoryEdit> | null) => {
    const at = next?.undo.at(-1)?.after ?? next?.redo.at(-1)?.before;
    if (!next || !at) return false;
    histories.set(photoId, next);
    committed.set(photoId, at);
    window.commits.set(
      photoId,
      next.undo.map(({ label, before, after }) => ({ label, before, after })),
    );
    return true;
  };
  const commitsOf = (photoId: string) => {
    let list = window.commits.get(photoId);
    if (!list) {
      list = [];
      window.commits.set(photoId, list);
    }
    return list;
  };
  const keepAction = async (
    name: string,
    commands: PhotoAction['commands'],
  ): Promise<PhotoAction | null> => {
    if (!commands.length) return null;
    if (window.actionsFailing) {
      throw new Error(`Couldn’t save the action: ${window.actionsFailing}`);
    }
    const action = { id: crypto.randomUUID(), name, commands };
    window.actions_.push(action);
    return structuredClone(action);
  };
  let learned: string[] = [];
  const ownLenses: string[] = [];
  const window: MemoryWindow = {
    errors: new Map(),
    uncalculated: new Map(),
    openedSmaller: new Map(),
    committed,
    drafts,
    taken: [],
    assets: new Map(),
    rendered: [],
    canvases,
    exported: [],
    exportedWith: [],
    printedWith: [],
    slideshowsWith: [],
    booksWith: [],
    galleriesWith: [],
    beforeAfterWith: [],
    mergesWith: [],
    collagesWith: [],
    presets: [],
    exportLogos: new Map(),
    exportPresetsFailing: null,
    changedThere: [],
    luts: [],
    lutsUsed: [],
    blanks: new Set(),
    library: {},
    libraryFiles: new Map(),
    developPresets_: [],
    actions_: [],
    recordingFrom: null,
    actionsFailing: null,
    commits: new Map(),
    playedOnWorks: [],
    baked: [],
    areas: [],
    kept: 0,
    faces: new Map(),
    bodies: new Map(),
    redEyes: new Map(),
    openEyes_: new Map(),
    eyesEdge: 5,
    blemishes: new Map(),
    dust: new Map(),
    lineSet: null,
    people: new Map(),
    raws: new Set(),
    traced: [],
    tracedAs: TRACED,
    holdTrace: false,
    stopTrace: null,
    tracesStopped: 0,
    answers: async ({ ask }) => seenIn(ask),
    async shares(job) {
      const box = areaBoxOf(job);
      return box ? box.width * box.height : 0;
    },
    modelItems_: [
      {
        item: 'faces',
        name: 'Faces',
        does: 'Face shape, eyes, smile and skin',
        features: ['Face-Aware Liquify', 'Smooth Skin'],
        model: 'MediaPipe Face Landmarker',
        license: 'Apache-2.0',
        bytes: 3_758_596,
        onDevice: false,
        update: false,
      },
    ],
    modelItems: async () => window.modelItems_,
    async manageModel(_context, item, action) {
      window.modelItems_ = window.modelItems_.map((each) =>
        each.item === item
          ? { ...each, onDevice: action !== 'remove', update: false }
          : each,
      );
    },
    activeId: names[0] ?? null,
    picked: new Map(),
    renamed: {},
    info: new Map(),
    files: new Map(),
    focus: new Map(),
    collections_: [],
    stacks_: [],
    keywords_: [],
    metadataPresets_: [],
    people_: NO_PEOPLE,
    faces_: {},
    culling_: {},
    duplicates_: [],
    watched_: [],
    small_: new Set(),
    libraries_: [],
    snapshots_: new Map(),
    autoSync_: null,
    shareLocation_: true,
    sharesLocation: () => window.shareLocation_,
    measured: [],
    counted: [],
    autoSync: () => window.autoSync_,
    setAutoSync(_context, sync) {
      window.autoSync_ = sync;
    },
    recent: [
      {
        id: 'work-rooftop',
        name: 'rooftop.jpg',
        editedAt: Date.now() - 86_400_000,
        editedBy: 'Claude',
        width: 4000,
        height: 3000,
        open: false,
        photo: 'file',
        createdAt: Date.now() - 2 * 86_400_000,
        edited: true,
        info: {
          ...NO_INFO,
          rating: 5,
          flag: 'pick',
          label: 'red',
          keywords: ['city', 'night'],
        },
        file: {
          camera: 'FUJIFILM X-T5',
          lens: 'XF23mmF1.4 R LM WR',
          iso: 400,
          taken: '2026-09-29T18:35:12',
          gps: { latitude: 37.5, longitude: 127 },
        },
      },
      {
        id: 'work-menu',
        name: 'Spring menu',
        editedAt: Date.now() - 3 * 86_400_000,
        editedBy: null,
        width: 1080,
        height: 1350,
        open: false,
        photo: 'canvas',
        createdAt: Date.now() - 3 * 86_400_000,
        edited: true,
        info: { ...NO_INFO, rating: 2, label: 'blue' },
        file: null,
      },
      {
        id: 'work-pasted',
        name: 'image.png',
        editedAt: Date.now() - 9 * 86_400_000,
        editedBy: null,
        width: 800,
        height: 600,
        open: false,
        photo: 'file',
        lost: true,
        createdAt: Date.now() - 9 * 86_400_000,
        edited: false,
        info: { ...NO_INFO, flag: 'reject' },
        file: {},
      },
    ],
    async setInfo(_context, ids, change) {
      const changed: string[] = [];
      const missing: string[] = [];
      for (const id of ids) {
        const work = window.recent.find((each) => each.id === id);
        if (open.includes(id)) {
          window.info.set(
            id,
            changeInfo(window.info.get(id) ?? work?.info ?? NO_INFO, change),
          );
          changed.push(id);
        } else if (work) {
          work.info = changeInfo(work.info, change);
          changed.push(id);
        } else missing.push(id);
      }
      return { changed, missing };
    },
    nudgedWorks: [],
    syncedWorks: [],
    presetsOnWorks: [],
    actions: async () => window.actions_.map(actionSummary),
    async action(idOrName) {
      const key = idOrName.trim().toLowerCase();
      const found = window.actions_.find(
        (each) => each.id === idOrName || each.name.toLowerCase() === key,
      );
      return found ? structuredClone(found) : null;
    },
    startRecording(photoId, name) {
      if (!committed.has(photoId)) return false;
      window.recordingFrom = { photoId, name, at: commitsOf(photoId).length };
      return true;
    },
    async stopRecording() {
      const from = window.recordingFrom;
      if (!from) return null;
      // Kept until it is saved, to stop again when saving fails.
      const made = await keepAction(
        from.name,
        recordCommands(commitsOf(from.photoId).slice(from.at)),
      );
      window.recordingFrom = null;
      return made;
    },
    actionFromHistory(photoId, count, name) {
      return keepAction(name, recordCommands(commitsOf(photoId).slice(-count)));
    },
    async changeAction(id, change) {
      const at = window.actions_.findIndex((action) => action.id === id);
      if (at < 0) return null;
      const next = changedAction(window.actions_[at], change);
      if (!next || next === window.actions_[at]) return null;
      window.actions_[at] = next;
      return structuredClone(next);
    },
    async removeAction(id) {
      const before = window.actions_.length;
      window.actions_ = window.actions_.filter((action) => action.id !== id);
      return window.actions_.length < before;
    },
    async playAction(_photoId, document, actionId) {
      const action = window.actions_.find((each) => each.id === actionId);
      return action ? playAction(document, action, {}) : null;
    },
    async playOnWorks(_context, workIds, actionId) {
      window.playedOnWorks.push({ workIds, actionId });
      const known = (id: string) =>
        window.recent.some((each) => each.id === id);
      return {
        results: Object.fromEntries(
          workIds
            .filter(known)
            .map((id) => [id, { changed: true, skipped: [] }]),
        ),
        missing: workIds.filter((id) => !known(id)),
      };
    },
    installedFonts: async () => [
      {
        name: 'Avenir-Book',
        fullName: 'Avenir Book',
        family: 'Avenir',
        style: 'Book',
      },
      {
        name: 'Avenir-Heavy',
        fullName: 'Avenir Heavy',
        family: 'Avenir',
        style: 'Heavy',
      },
      {
        name: 'Georgia',
        fullName: 'Georgia',
        family: 'Georgia',
        style: 'Regular',
      },
    ],
    // Installed Avenir varies by weight; Georgia doesn't; nothing else is read.
    // Inter has the capitals; nothing else is read.
    fontLetters: async (font) =>
      font === 'g:Inter' ? Array.from({ length: 26 }, (_, i) => 65 + i) : null,
    fontAxes: async (font) =>
      font === 'l:Avenir-Book'
        ? {
            axes: [
              { tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 },
            ],
            instances: [{ name: 'Heavy', axes: { wght: 800 } }],
          }
        : font === 'l:Georgia'
          ? { axes: [], instances: [] }
          : null,
    // A photo that leans by 2°, and walls that lean in, floors that fan a
    // little: as sliders, 1°, 20 and 10.
    /** What `measureArea` says is selected: none until a test says so. */
    measuredArea: null,
    measureArea: async () => window.measuredArea,
    level: async () => ({ found: 2 }),
    perspective: async (_context, photoId, by, at) => {
      const document =
        at?.document ?? drafts.get(photoId) ?? committed.get(photoId) ?? EMPTY;
      const source = canvases.get(photoId) ?? { width: 1600, height: 1200 };
      const upright = { turn: Math.PI / 180, kv: 0.12, kh: 0 };
      const full = { ...upright, kh: 0.06 };
      const found =
        by === 'level'
          ? levelByLens(document, 2, source, at?.lens)
          : standByGathered(document, { upright, full }, by, source, at?.lens);
      return found ? { found } : { problem: 'moved' };
    },
    edges: async (_context, photoId) =>
      findEdges(
        canvases.get(photoId) ?? { width: 1600, height: 1200 },
        edgesKeep(drafts.get(photoId) ?? committed.get(photoId) ?? EMPTY),
        {
          faces: async () => window.faces.get(photoId) ?? [],
          focal35: async () => 16,
        },
      ),
    // One lens the stand-in database has: a wide angle that bulges.
    lensProfile: async (photoId, lens) =>
      lens && !'test 24mm f/2.8'.includes(lens.toLowerCase())
        ? { problem: 'There is no profile for this lens yet.' }
        : {
            profile: {
              name: 'Test 24mm f/2.8',
              distortion: [0, -0.05, 0, 0],
              red: [1, 0, 0],
              blue: [1, 0, 0],
              vignetting: [-0.3, 0, 0],
              // A JPEG whose camera straightened it.
              ...(photoId === 'straight.jpg'
                ? { done: ['distortion' as const] }
                : {}),
            },
            lens: 'Test 24mm f/2.8',
            camera: 'Test Camera',
          },
    // Only the photo called paper is one of white paper.
    whitePaper: async (_photoId, paperId) =>
      paperId.startsWith('paper')
        ? {
            field: {
              name: paperId,
              across: 1,
              down: 1,
              stops: Array.from({ length: 48 }, (_, i) => i),
              lies: 1,
            },
            raw: false,
          }
        : { problem: 'There is something in that photo.' },
    findLenses: async (_photoId, words) => [
      ...ownLenses.filter((name) =>
        name.toLowerCase().includes(words.toLowerCase()),
      ),
      ...('test 24mm f/2.8'.includes(words.toLowerCase())
        ? ['Test 24mm f/2.8']
        : []),
    ],
    async addLens(text) {
      try {
        const lens = lensName(readLcp(text).lenses[0]);
        ownLenses.push(lens);
        return { lens };
      } catch (error) {
        return { problem: (error as Error).message };
      }
    },
    async removeLens(name) {
      const at = ownLenses.indexOf(name);
      if (at >= 0) ownLenses.splice(at, 1);
      return at >= 0;
    },
    // A dictionary of a few words; what it is taught, kept for the visit.
    speller: {
      wrong: async (words) =>
        words.map(
          (word) =>
            !STAND_IN_WORDS.has(word.toLowerCase()) &&
            !learned.some((each) => each.toLowerCase() === word.toLowerCase()),
        ),
      suggest: async (word) =>
        [...STAND_IN_WORDS].filter(
          (each) =>
            each.length === word.length && each[0] === word[0].toLowerCase(),
        ),
    },
    learnedWords: () => [...learned],
    learnWord(word) {
      learned.push(word);
    },
    forgetWord(word) {
      learned = learned.filter((each) => each !== word);
    },
    keptLuts: async () => window.luts.map(({ gone: _, ...lut }) => lut),
    async openKeptLut(_context, id) {
      const lut = window.luts.find((each) => each.id === id);
      if (!lut || lut.gone) return null;
      const asset = `lut-${id}`;
      return {
        lut: { name: lut.name, asset },
        assets: { [asset]: new Blob([id]) },
      };
    },
    async lutFromPhoto(photoId, { name, to }) {
      if (to === 'luts') {
        window.luts.push({ id: `made-${photoId}`, name, folder: '' });
      }
      return ['Grain'];
    },
    lutUsed: (id) => void window.lutsUsed.push(id),
    sharedLibrary: async () => libraryEntries(window.library),
    async sharedLibraryItems(ids) {
      const items = structuredClone(libraryPart(window.library, ids));
      const kept = filesOf(items).flatMap((id) => {
        const file = window.libraryFiles.get(id);
        return file ? [[id, file] as const] : [];
      });
      return {
        items,
        assets: Object.fromEntries(kept.map(([id, file]) => [id, file.blob])),
        fonts: kept.flatMap(([, file]) => file.font ?? []),
      };
    },
    async keepInSharedLibrary(items, fonts) {
      const files = filesOf(items).map((id) => {
        const blob = window.libraryFiles.get(id)?.blob ?? window.assets.get(id);
        if (!blob) {
          throw new Error(
            `Couldn’t save to the library: the photo doesn’t have the file ${id} that a style uses.`,
          );
        }
        return [id, blob] as const;
      });
      const saved = saveToLibrary(window.library, structuredClone(items));
      if (!saved) return null;
      window.library = saved.library;
      for (const [id, blob] of files) {
        const font = fonts.find((each) => each.id === id);
        window.libraryFiles.set(id, { blob, ...(font ? { font } : {}) });
      }
      return saved.ids;
    },
    async keepLayers(photoId, ids, name, over) {
      const photo = window.committed.get(photoId);
      if (!photo) throw new Error(`No photo ${photoId}.`);
      const element = elementOf(photo, ids, name, frameOf(photoId));
      if ('problem' in element) throw new Error(element.problem);
      const { id: file, text } = elementFile(element);
      const saved = saveToLibrary(
        window.library,
        {
          elements: [
            {
              id: 'new',
              name,
              style: { file, assets: [], size: element.size },
            },
          ],
        },
        over,
      );
      window.libraryFiles.set(file, { blob: new Blob([text]) });
      window.assets.set(file, new Blob([text]));
      if (saved) window.library = saved.library;
      return { id: saved?.ids[0] ?? over ?? '', name };
    },
    async libraryNews(photoId) {
      const photo = window.committed.get(photoId);
      return photo ? libraryUpdates(photo, libraryEntries(window.library)) : [];
    },
    async following(photoId, updates) {
      const elements: Record<string, Element> = {};
      for (const [id, { blob }] of window.libraryFiles) {
        const element = readElement(await blob.text());
        if (element) elements[id] = element;
      }
      return (now) =>
        followLibrary(
          now,
          updates,
          { items: window.library, elements },
          frameOf(photoId),
        );
    },
    async removeFromSharedLibrary(ids) {
      const less = removeFromLibrary(window.library, ids);
      if (less) window.library = less;
      return less !== null;
    },
    async presetWorks(_context, preset, workIds, amount) {
      window.presetsOnWorks.push({
        preset: preset.preset.name,
        workIds,
        amount,
      });
      const known = (id: string) =>
        window.recent.some((each) => each.id === id);
      return {
        changed: workIds.filter(known),
        missing: workIds.filter((id) => !known(id)),
      };
    },
    developPresets: async () =>
      window.developPresets_.map(({ preset: { steps: _, ...entry } }) =>
        structuredClone(entry),
      ),
    async developPreset(name) {
      const key = name.trim().toLowerCase();
      const found = window.developPresets_.find(
        (each) => each.preset.name.toLowerCase() === key,
      );
      return found
        ? { preset: structuredClone(found.preset), assets: { ...found.assets } }
        : null;
    },
    async keepDevelopPreset(preset) {
      const assets = Object.fromEntries(
        developPresetAssets(preset).map((id) => {
          const blob = window.assets.get(id);
          if (!blob) {
            throw new Error(
              `Couldn’t save the preset: the photo doesn’t have the file ${id} that a setting uses.`,
            );
          }
          return [id, blob];
        }),
      );
      const key = preset.name.toLowerCase();
      window.developPresets_ = [
        ...window.developPresets_.filter(
          (each) => each.preset.name.toLowerCase() !== key,
        ),
        { preset: structuredClone(preset), assets },
      ];
      return preset;
    },
    async removeDevelopPreset(name) {
      const key = name.trim().toLowerCase();
      const left = window.developPresets_.filter(
        (each) => each.preset.name.toLowerCase() !== key,
      );
      const gone = left.length < window.developPresets_.length;
      window.developPresets_ = left;
      return gone;
    },
    async worksShowing(_context, words) {
      // As near as a name can tell.
      const ids = window.recent
        .filter((each) => each.name.toLowerCase().includes(words.toLowerCase()))
        .map((each) => each.id);
      return { ids, unseen: 0 };
    },
    async nudgeWorks(_context, workIds, by) {
      window.nudgedWorks.push({ workIds, by });
      const known = (id: string) =>
        window.recent.some((each) => each.id === id);
      return {
        changed: workIds.filter(known),
        missing: workIds.filter((id) => !known(id)),
      };
    },
    async syncWorks(_context, from, workIds, parts) {
      window.syncedWorks.push({ from, workIds, parts });
      const known = (id: string) =>
        window.recent.some((each) => each.id === id);
      return {
        changed: workIds.filter(known),
        missing: workIds.filter((id) => !known(id)),
      };
    },
    async metadata(_context, id) {
      const work = window.recent.find((each) => each.id === id);
      if (open.includes(id)) {
        return {
          name: id,
          info: window.info.get(id) ?? work?.info ?? NO_INFO,
          file: window.files.get(id) ?? work?.file ?? null,
          focus: window.focus.get(id),
        };
      }
      return work
        ? { name: work.name, info: work.info, file: work.file }
        : null;
    },
    collections: async () => window.collections_,
    async changeCollections(_context, change) {
      const next = change(window.collections_);
      if (next) window.collections_ = next;
      return next;
    },
    stacks: async () => window.stacks_,
    async changeStacks(_context, change) {
      const next = change(window.stacks_);
      if (next) window.stacks_ = next;
      return next;
    },
    metadataPresets: () => structuredClone(window.metadataPresets_),
    keepMetadataPresets(_context, presets) {
      window.metadataPresets_ = structuredClone(presets);
      return true;
    },
    keywordList: async () => window.keywords_,
    async setKeyword(_context, name, change) {
      const next = setKeyword(window.keywords_, name, change);
      if (!next) return null;
      window.keywords_ = next;
      const to = change.rename;
      if (to !== undefined) {
        window.recent = window.recent.map((work) => {
          const keywords = renameKeywordIn(work.info.keywords, name, to);
          return keywords
            ? { ...work, info: { ...work.info, keywords } }
            : work;
        });
      }
      return next;
    },
    async bringKeywordFile(_context, text) {
      const read = readKeywordFile(text, window.keywords_);
      if (read) window.keywords_ = read.list;
      return read && { added: read.added, again: read.again };
    },
    async removeKeyword(_context, name) {
      const next = removeKeyword(window.keywords_, name);
      if (next) window.keywords_ = next;
      return next;
    },
    peopleIndex: async () => window.people_,
    async changePeopleIndex(_context, change) {
      const next = change(window.people_);
      if (next) window.people_ = next;
      return next;
    },
    async scanPeople(_context, ids, again) {
      const scanned: string[] = [];
      let faces = 0;
      for (const id of ids ?? Object.keys(window.faces_)) {
        const found = window.faces_[id];
        if (!found || (!again && window.people_.scanned[id] !== undefined)) {
          continue;
        }
        window.people_ = putFaces(window.people_, id, found, scanned.length);
        scanned.push(id);
        faces += found.length;
      }
      return { scanned, faces, failed: [] };
    },
    async findOpenEyes(_context, photoId, _face, { all, ids }) {
      const found = window.openEyes_.get(photoId);
      if (!found) return { unknown: true };
      return {
        found: ids ? found.filter(({ photo }) => ids.includes(photo)) : found,
        left: all || ids ? 0 : 7,
      };
    },
    openEyes: (context, { photoId, document }, face, from, sides) =>
      openEyesFlow(
        document,
        {
          face,
          from: {
            points: from.points,
            of: { width: 1000, height: 1000 },
            pixels: async (box) => ({
              ...box,
              data: new Uint8ClampedArray(box.width * box.height * 4),
            }),
          },
          sides,
        },
        window.ports(context, photoId),
      ),
    async readForCulling(_context, ids, faces) {
      const readings: Record<string, CullReading> = {};
      const failed: string[] = [];
      for (const id of ids ?? Object.keys(window.culling_)) {
        const found = window.culling_[id];
        if (!found) failed.push(id);
        else readings[id] = faces ? found : { ...found, faces: [] };
      }
      return { readings, failed };
    },
    async findDuplicates(_context, ids) {
      const among = window.duplicates_.map((group) =>
        group.filter((id) => !ids || ids.includes(id)),
      );
      return {
        groups: among.filter((group) => group.length > 1),
        read: ids?.length ?? window.duplicates_.flat().length,
        failed: [],
      };
    },
    async renamePhotos(_context, ids, rule) {
      return renamedPhotos(
        ids.map((id) => ({ id, name: `${id}.jpg`, width: 1, height: 1 })),
        rule,
        '2027-01-01',
      );
    },
    snapshots: (_context, photoId) => window.snapshots_.get(photoId) ?? [],
    saveSnapshots(_context, photoId, snapshots) {
      window.snapshots_.set(photoId, snapshots);
    },
    async virtualCopy(_context, id) {
      if (open.includes(id)) {
        const copy = `${id} copy`;
        open.push(copy);
        committed.set(copy, committed.get(id) ?? EMPTY);
        window.activeId = copy;
        return { id: copy, open: true };
      }
      const work = window.recent.find((each) => each.id === id);
      if (!work) throw new Error(`There is no photo ${id}.`);
      const copy = { ...work, id: `${id}-copy`, name: `${work.name} copy` };
      window.recent.unshift(copy);
      return { id: copy.id, open: false };
    },
    watchedFolders: async () => window.watched_,
    async watchFolder(_context, { bring: _, ...settings }) {
      const id = `watched-${window.watched_.length + 1}`;
      window.watched_.push({
        ...WATCH_SETTINGS,
        ...settings,
        id,
        folder: { id: '/inbox', name: 'inbox' },
        seen: [],
      });
      return id;
    },
    async setWatched(_context, id, change) {
      window.watched_ = window.watched_.map((each) =>
        each.id === id ? { ...each, ...change } : each,
      );
    },
    async unwatchFolder(_context, id) {
      window.watched_ = window.watched_.filter((each) => each.id !== id);
    },
    async scanPhotos() {
      return [
        { x: 0.1, y: 0.1, width: 0.3, height: 0.35, rotation: 2.345 },
        { x: 0.55, y: 0.5, width: 0.4, height: 0.3, rotation: -4 },
      ];
    },
    async splitScan(_context, id, boxes) {
      const made = boxes.map((_, index) => `${id}-${index + 1}`);
      const work = window.recent.find((each) => each.id === id);
      if (work) {
        window.recent.unshift(...made.map((each) => ({ ...work, id: each })));
      }
      return made;
    },
    async smallCopy(_context, id, keep) {
      if (!window.recent.some((each) => each.id === id)) {
        throw new Error(`No work ${id}.`);
      }
      if (keep) window.small_.add(id);
      else window.small_.delete(id);
    },
    async recentWorks() {
      return window.recent.map(({ lost: _, ...work }) => ({
        ...work,
        people: peopleIn(window.people_, work.id),
        broader: broaderKeywords(window.keywords_, work.info.keywords),
        open: open.includes(work.id),
      }));
    },
    async bringLibrary(_context, { name }) {
      window.libraries_.push(name);
      return { came: ['a'], changed: [], copies: [], same: 1, missing: ['a'] };
    },
    async importPhotos(_context, files, { preset, info, duplicates }) {
      if (
        preset &&
        !window.developPresets_.some((each) => each.preset.name === preset)
      ) {
        throw new Error(`There is no preset named "${preset}".`);
      }
      const imported: { workId: string; name: string }[] = [];
      const twice: string[] = [];
      for (const file of files) {
        if (
          !duplicates &&
          window.recent.some((work) => work.name === file.name)
        ) {
          twice.push(file.name);
          continue;
        }
        const id = `work-${window.recent.length + 1}`;
        const now = Date.now();
        window.recent.unshift({
          id,
          name: file.name,
          editedAt: now,
          createdAt: now,
          editedBy: null,
          width: 640,
          height: 480,
          open: false,
          photo: 'file',
          edited: Boolean(preset),
          info: changeInfo(NO_INFO, info ?? {}),
          file: null,
        });
        imported.push({ workId: id, name: file.name });
      }
      return { imported, duplicates: twice, failed: [] };
    },
    async openRecent(_context, workId) {
      const work = window.recent.find((each) => each.id === workId);
      if (!work) throw new Error(`There is no work ${workId}.`);
      if (work.lost) {
        return { waiting: 'The person is asked to pick the photo again.' };
      }
      if (!open.includes(work.id)) {
        open.push(work.id);
        committed.set(work.id, EMPTY);
        canvases.set(work.id, {
          width: work.width,
          height: work.height,
          color: '#808080',
        });
      }
      window.activeId = work.id;
      return { photoId: work.id };
    },
    maxSize: 2048,
    workspace: (): WorkspaceView => ({
      showing: window.activeId
        ? { kind: 'photo', photoId: window.activeId }
        : { kind: 'home' },
      open: [...open],
    }),
    show(_context, target) {
      window.activeId = target.kind === 'photo' ? target.photoId : null;
    },
    select(_context, photoId, selection, picked) {
      const now = committed.get(photoId) ?? EMPTY;
      committed.set(photoId, { ...now, selection });
      window.activeId = photoId;
      if (picked) window.picked.set(photoId, picked);
    },
    close(_context, photoId) {
      open.splice(open.indexOf(photoId), 1);
      committed.delete(photoId);
      drafts.delete(photoId);
      if (window.activeId === photoId) window.activeId = open.at(-1) ?? null;
    },
    photos: () => ({
      activeId: window.activeId,
      photos: open.map(
        (name): PhotoView => ({
          id: name,
          name: window.renamed[name] ?? name,
          width: canvases.get(name)?.width ?? 1600,
          height: canvases.get(name)?.height ?? 1200,
          frame: frameOf(name),
          document: drafts.get(name) ?? committed.get(name) ?? EMPTY,
          proposed: drafts.has(name),
          ...(window.errors.has(name)
            ? { errors: window.errors.get(name) }
            : {}),
          ...(window.uncalculated.has(name)
            ? { uncalculated: window.uncalculated.get(name) }
            : {}),
          ...(window.openedSmaller.has(name)
            ? { openedSmaller: window.openedSmaller.get(name) }
            : {}),
        }),
      ),
    }),
    async openSvg(_context, { name, text }) {
      const drawing = readSvg(text);
      const id = `${name.replace(/\.svg$/i, '')}.svg`;
      const width = Math.round(drawing.width);
      const height = Math.round(drawing.height);
      open.push(id);
      canvases.set(id, { width, height, color: 'transparent' });
      const made = importSvgLayers(EMPTY, drawing, {
        frame: { width, height },
        name,
      });
      committed.set(id, made ? settle(EMPTY, made) : EMPTY);
      window.activeId = id;
      return {
        photoId: id,
        layerIds: made?.result.layerIds ?? [],
        skipped: drawing.skipped,
      };
    },
    async svgAssets(_context, hrefs) {
      return Object.fromEntries(
        hrefs.map((href, i) => [href, `svg-asset-${i + 1}`]),
      );
    },
    async newCanvas(_context, { name, background, pages = 1, gap, ...page }) {
      // Pages laid out as the editor lays them out.
      const grid =
        pages > 1 ? artboardGrid(page, pages, gap ?? ARTBOARD_GAP) : null;
      const { width, height } = grid?.size ?? page;
      const id = `${name ?? 'Canvas'} ${width}x${height}.png`;
      open.push(id);
      canvases.set(id, { width, height, color: background });
      const paged = grid && setArtboards(EMPTY, grid.boards);
      committed.set(id, paged ? settle(EMPTY, paged) : EMPTY);
      window.activeId = id;
      return id;
    },
    async openImage(_context, { name, mimeType }) {
      open.push(name);
      committed.set(name, EMPTY);
      window.activeId = name;
      // One larger than the device edits opens smaller, and says so.
      if (name.startsWith('huge')) {
        canvases.set(name, { width: 16384, height: 10923, color: '#808080' });
        window.openedSmaller.set(
          name,
          'The file is 30000 × 20000 px, larger than this device edits yet: it opened at 16384 × 10923 px, and saves at that size.',
        );
      }
      const smaller = window.openedSmaller.get(name);
      // A layered file says what it couldn't bring, as a real one may.
      return mimeType === 'image/vnd.adobe.photoshop'
        ? { photoId: name, skipped: ['Adjustment layers'] }
        : { photoId: name, ...(smaller ? { openedSmaller: smaller } : {}) };
    },
    async duplicatePhoto(_context, photoId) {
      const id = `${photoId} copy`;
      open.push(id);
      committed.set(id, committed.get(photoId) ?? EMPTY);
      window.activeId = id;
      return id;
    },
    async mergePhotos(_context, photoIds, asked) {
      window.mergesWith.push({ photoIds, ...asked });
      open.push('merged');
      committed.set('merged', EMPTY);
      return {
        photoId: 'merged',
        name: `${photoIds[0]}-HDR.png`,
        width: 100,
        height: 80,
        kind: asked.kind ?? 'hdr',
        reference: asked.reference ?? photoIds[0],
        leftOut: [],
      };
    },
    async layerPhotos(_context, photoIds) {
      open.push('layered');
      committed.set('layered', EMPTY);
      return {
        photoId: 'layered',
        name: `${photoIds[0]} in layers.png`,
        width: 100,
        height: 80,
        stepIds: photoIds.map((_, at) => `layer-${at}`),
        leftOut: [],
      };
    },
    async collagePhotos(_context, photoIds, settings) {
      window.collagesWith.push({ photoIds, settings });
      open.push('collage');
      committed.set('collage', EMPTY);
      return {
        photos: [
          {
            photoId: 'collage',
            name: 'Collage.png',
            width: settings.width,
            height: settings.width,
          },
        ],
      };
    },
    renamePhoto(_context, photoId, name) {
      window.renamed[photoId] = name;
    },
    apply(context: ToolContext, photoId: string, edit: Edit<unknown>) {
      const now = drafts.get(photoId) ?? committed.get(photoId) ?? EMPTY;
      const after = settleOn(now, edit, sourceOf(photoId));
      window.taken.push({ photoId, label: edit.label });
      for (const [id, blob] of Object.entries(edit.assets ?? {})) {
        window.assets.set(id, blob);
      }
      if (context.caller.scopes.includes('write')) {
        histories.set(
          photoId,
          withEdit(historyOf(photoId), {
            id: crypto.randomUUID(),
            label: edit.label,
            before: now,
            after,
            note: { by: context.caller.client.name },
          }),
        );
        committed.set(photoId, after);
        commitsOf(photoId).push({ label: edit.label, before: now, after });
        return 'applied';
      }
      drafts.set(photoId, after);
      return 'proposed';
    },
    // What the window does for an edit that needs more than the document,
    // written down as it is asked.
    ports: (context, photoId) => {
      const canvas = canvases.get(photoId);
      const ports: ReturnType<MemoryWindow['ports']> = {
        frame: frameOf(photoId),
        // The window loads paper.js from a CDN; here it is the copy in node_modules.
        combine: async (op, outlines) =>
          combinePaths(paper as unknown as Paper, op, outlines),
        paper: async () => paper as unknown as Paper,
        // A box for each letter stands in for the font's outlines, set
        // where the text's lines go (letters half an em wide).
        outlineText: async (props, frame) => letterBoxes(props, frame),
        async bake(plan) {
          window.baked.push({ photoId, plan });
          return plan.draw.length || !plan.clear
            ? {
                assetId: `asset-${window.baked.length}`,
                placement: {
                  x: 0.1,
                  y: 0.1,
                  width: 0.5,
                  height: 0.5,
                  rotation: 0,
                },
                plan,
              }
            : null;
        },
        async effects(plan) {
          window.baked.push({ photoId, plan });
          return [
            {
              effect: 'styleShadow',
              place: 'under',
              opacity: 60,
              blend: 'multiply',
              baked: {
                assetId: `asset-${window.baked.length}`,
                placement: {
                  x: 0.1,
                  y: 0.1,
                  width: 0.5,
                  height: 0.5,
                  rotation: 0,
                },
                plan,
              },
            },
          ];
        },
        // The box round it stands in for its edge.
        async areaOutline(job) {
          window.areas.push({ photoId, job });
          const { x, y, width, height } = areaBoxOf(job) ?? HALF;
          return [
            corners(
              [x, y],
              [x + width, y],
              [x + width, y + height],
              [x, y + height],
            ),
          ];
        },
        async maskAsset(job) {
          window.areas.push({ photoId, job });
          const bounds = areaBoxOf(job);
          return {
            assetId: `mask-${window.areas.length}`,
            ...(bounds ? { bounds } : {}),
          };
        },
        answer: (job) => window.answers(job),
        async areaShare(job) {
          window.areas.push({ photoId, job });
          return window.shares(job);
        },
        // What a selection of plain boxes covers; others as all of it.
        async areaBounds(job) {
          window.areas.push({ photoId, job });
          return areaBoxOf(
            job,
            window.drafts.get(photoId) ?? window.committed.get(photoId),
          );
        },
        async keepTip() {
          window.kept += 1;
          return `kept-${window.kept}`;
        },
        async keep() {
          window.kept += 1;
          return `kept-${window.kept}`;
        },
        // Its upper half, whichever photo.
        skyPicture: async () => ({
          size: { width: 1600, height: 1200 },
          lines: Array.from({ length: 100 }, (_, i) => (i < 50 ? 1 : 0)),
        }),
        faces: async () => window.faces.get(photoId) ?? [],
        bodies: async () => window.bodies.get(photoId) ?? [],
        people: async () => window.people.get(photoId) ?? [],
        cameraData: async () =>
          window.raws.has(photoId) ? `camera-${photoId}` : null,
        cameraGain: async () => 1,
        async trace(job, settings) {
          window.traced.push({ photoId, job, settings });
          if (window.holdTrace) {
            // The window's trace stops when the call is canceled or by its
            // Cancel, and nothing comes of it.
            await new Promise<never>((_, reject) => {
              const stop = () => {
                window.stopTrace = null;
                window.tracesStopped += 1;
                reject(new TraceStoppedError());
              };
              window.stopTrace = stop;
              context.signal.addEventListener('abort', stop, { once: true });
            });
          }
          return window.tracedAs;
        },
        // The photo's color, brighter or darker by its own Adjust's
        // exposure as the engine's (doubled every 50), clipped.
        measure: async (document, longestSide) =>
          ports.pixels(document, longestSide),
        // The photo is one color, wherever it is read.
        patch: async () => ports.pixels(EMPTY, 8),
        // Tan all over, but for the pupils a flash lit there.
        around: async (places) => {
          const of = frameOf(photoId);
          return places.map(({ x, y, share }) =>
            litPupils(window.redEyes.get(photoId) ?? [], of, {
              x: x * of.width,
              y: y * of.height,
              side: share * Math.min(of.width, of.height),
            }),
          );
        },
        blemishes: async () => window.blemishes.get(photoId) ?? [],
        dust: async () => window.dust.get(photoId) ?? [],
        openEyes: async ({ own }) => ({ pixels: own, edge: window.eyesEdge }),
        lineSet: async () => window.lineSet,
        // The next place to the right, each a brush further.
        findSource: async ({ stroke, place }) => ({
          from: {
            x: stroke.points[0] + (place * stroke.size) / 100,
            y: stroke.points[1],
          },
          found: place,
        }),
        openedLevels: async () => ({
          luma: window.blanks.has(photoId) ? ONE_BIN : BINS,
          red: window.blanks.has(photoId) ? ONE_BIN : BINS,
          green: window.blanks.has(photoId) ? ONE_BIN : BINS,
          blue: window.blanks.has(photoId) ? ONE_BIN : BINS,
          shown: 3,
          read: 3,
          shadows: 0,
          highlights: 0,
        }),
        async pixels(document, longestSide) {
          window.measured.push(photoId);
          const drawn = paint(
            { ...document, selection: { kind: 'output' } },
            canvas ?? { width: 1600, height: 1200, color: '#808080' },
            longestSide,
          );
          const gain = 2 ** (exposureOf(document) / 50);
          const data = drawn.data.map((value, i) =>
            i % 4 === 3 ? value : Math.min(255, Math.round(value * gain)),
          );
          return { width: drawn.width, height: drawn.height, data };
        },
      };
      return ports;
    },
    history(_context, photoId, action) {
      const history = historyOf(photoId);
      const to =
        action === 'undo' ? history.undo.at(-2)?.id : history.redo.at(-1)?.id;
      if (!history[action].length) return null;
      walk(photoId, goneTo(history, to ?? null));
      return 'the last change';
    },
    photoHistory: (_context, photoId) => historyOf(photoId),
    walkHistory: (_context, photoId, to) =>
      walk(
        photoId,
        'leftId' in to
          ? broughtBack(historyOf(photoId), to.leftId)
          : goneTo(historyOf(photoId), to.entryId),
      ),
    clearHistory: (_context, photoId) => {
      histories.set(photoId, { ...NO_HISTORY, cut: true });
    },
    // No spot colors are drawn here (the app's E2E reads plates).
    inksIn: async () => null,
    async measureSelection(_context, photoId) {
      // A rectangle selection measured on the window's canvas, as the window would.
      const document = drafts.get(photoId) ?? committed.get(photoId);
      const canvas = canvases.get(photoId) ?? { width: 1600, height: 1200 };
      const part = document?.area?.parts[0];
      if (!document || !part || part.shape.kind !== 'rect') return null;
      const { x, y, width, height } = part.shape.rect;
      const w = Math.round(width * canvas.width);
      const h = Math.round(height * canvas.height);
      return measuredInUnits(document, {
        area: w * h,
        perimeter: 2 * (w + h),
        circularity: (4 * Math.PI * w * h) / (2 * (w + h)) ** 2,
        bounds: {
          x: Math.round(x * canvas.width),
          y: Math.round(y * canvas.height),
          width: w,
          height: h,
        },
      });
    },
    async pixels({ photoId, document, longestSide, parts }) {
      const canvas = canvases.get(photoId) ?? {
        width: 1600,
        height: 1200,
        color: '#808080',
      };
      const whole = paint(document, canvas, longestSide);
      if (!parts?.length) return whole;
      const full = paint(
        document,
        canvas,
        Math.max(canvas.width, canvas.height),
      );
      return { ...whole, parts: parts.map((part) => cut(full, part)) };
    },
    async levels(photoId, after, longestSide) {
      const document = committed.get(photoId) ?? EMPTY;
      const last = document.steps.findIndex((step) => step.id === after);
      const canvas = canvases.get(photoId) ?? {
        width: 1600,
        height: 1200,
        color: '#808080',
      };
      window.counted.push({ photoId, after });
      const drawn = paint(
        { ...document, steps: document.steps.slice(0, last + 1) },
        canvas,
        Math.max(canvas.width, canvas.height),
      );
      const whole = { x: 0, y: 0, width: 1, height: 1 };
      return {
        frame: { width: canvas.width, height: canvas.height },
        levels: countLevels(cut(drawn, { area: whole, longestSide }).data),
      };
    },
    async exportFile(_context, photoId, saveFor, format, bits) {
      window.exported.push({
        photoId,
        saveFor,
        format,
        ...(bits === undefined ? {} : { bits }),
      });
      return {
        name: `${photoId}-output.jpg`,
        mimeType: 'image/jpeg',
        data: '/9j/4AAQ',
        bytes: 6,
      };
    },
    async exportLibrary(_context, ids, save) {
      window.libraries_.push({ ids, save });
      return {
        name: 'Toollyst photos.toollyst-photos',
        mimeType: 'application/vnd.toollyst.photos+zip',
        data: 'UEsDBA==',
        bytes: 4,
        photos: ids?.length ?? window.recent.length,
      };
    },
    async exportPhotos(_context, photoIds, settings, save) {
      // A picture watermark draws an open photo; a kept logo its file.
      const mark = settings.watermark;
      if (mark?.picture && !open.includes(mark.picture)) {
        throw new Error('The watermark’s picture is not open.');
      }
      if (mark?.logo && !window.exportLogos.has(mark.logo.id)) {
        throw new Error(
          'The watermark’s logo isn’t kept on this device any more.',
        );
      }
      window.exportedWith.push({ photoIds, settings, save });
      const files = photoIds.map((photoId, index) => {
        // Each photo its size as opened, sized as Export sizes it.
        const { width = 1600, height = 1200 } = canvases.get(photoId) ?? {};
        const { size, asked } = exportSizing(settings, { width, height });
        return {
          photoId,
          name: `${photoId}-${index + 1}.jpg`,
          ...size,
          bytes: 6,
          ...(asked
            ? {
                note: `Asked ${asked.width} × ${asked.height} px: made ${size.width} × ${size.height} px, as large as a canvas makes yet (16384 px a side).`,
              }
            : {}),
        };
      });
      return {
        name: files.length === 1 ? files[0].name : 'photos.zip',
        mimeType: files.length === 1 ? 'image/jpeg' : 'application/zip',
        data: '/9j/4AAQ',
        bytes: 6 * files.length,
        files,
      };
    },
    async bookPhotos(_context, photoIds, settings, save) {
      window.booksWith.push({ photoIds, settings, save });
      // Each photo 100 × 75, as the window's photos print.
      const pages = bookPages(
        settings,
        photoIds.map((id) => ({
          id,
          size: { width: 100, height: 75 },
          facts: { name: id, width: 100, height: 75, today: '2026-10-20' },
        })),
      ).length;
      const pdf = settings.format === 'pdf';
      return {
        name: pdf ? 'Book.pdf' : pages === 1 ? 'Book.jpg' : 'Book.zip',
        mimeType: pdf
          ? 'application/pdf'
          : pages === 1
            ? 'image/jpeg'
            : 'application/zip',
        data: 'AAAA',
        bytes: 3,
        pages,
      };
    },
    async beforeAfterPhotos(_context, photoIds, settings, save) {
      window.beforeAfterWith.push({ photoIds, settings, save });
      const one = photoIds.length === 1;
      const jpeg = settings.format === 'jpeg';
      return {
        name: one
          ? `${photoIds[0]}-before-after.${jpeg ? 'jpg' : 'png'}`
          : 'Before and after.zip',
        mimeType: one ? `image/${settings.format}` : 'application/zip',
        data: 'AAAA',
        bytes: 3,
        photos: photoIds.length,
      };
    },
    async galleryPhotos(_context, photoIds, settings, save) {
      window.galleriesWith.push({ photoIds, settings, save });
      // The pages, then a large picture and a thumbnail a photo.
      const photos = photoIds.length;
      return {
        name: 'Web gallery.zip',
        mimeType: 'application/zip',
        data: 'UEsDBA==',
        bytes: 4,
        photos,
        files: photos * 3 + 2,
      };
    },
    async workVideo(_context, photoId, settings, save) {
      return {
        name: 'making.mp4',
        mimeType: 'video/mp4',
        data: btoa(JSON.stringify({ photoId, settings, save })),
        bytes: 1000,
        seconds: settings.seconds,
        edits: 3,
      };
    },
    async slideshowPhotos(_context, photoIds, settings, save) {
      window.slideshowsWith.push({ photoIds, settings, save });
      const slides = slideshowSlides(
        settings,
        photoIds.map((id) => ({
          id,
          size: { width: 100, height: 75 },
          facts: { name: id, width: 100, height: 75, today: '2026-10-20' },
        })),
      ).length;
      const pdf = settings.format === 'pdf';
      return {
        name: pdf ? 'Slideshow.pdf' : 'Slideshow.mp4',
        mimeType: pdf ? 'application/pdf' : 'video/mp4',
        data: 'AAAA',
        bytes: 3,
        slides,
        seconds: slideshowLength(settings, slides),
      };
    },
    async printPhotos(_context, photoIds, settings, save) {
      window.printedWith.push({ photoIds, settings, save });
      // Each photo 100 × 75, as the window's photos print.
      const pages = printPages(
        settings,
        photoIds.map((id) => ({
          id,
          size: { width: 100, height: 75 },
          facts: { name: id, width: 100, height: 75, today: '2026-10-20' },
        })),
      ).length;
      if (!pages) throw new Error('No photo fits the page as set.');
      const pdf = settings.format === 'pdf';
      return {
        name: pdf ? 'Print.pdf' : pages === 1 ? 'Print.jpg' : 'Print.zip',
        mimeType: pdf
          ? 'application/pdf'
          : pages === 1
            ? 'image/jpeg'
            : 'application/zip',
        data: 'JVBERi0=',
        bytes: 5,
        pages,
      };
    },
    exportPresets: () => [
      ...EXPORT_PRESETS.map((preset) => ({ ...preset, builtIn: true })),
      ...window.presets.map((preset) => ({ ...preset, builtIn: false })),
    ],
    async saveExportPreset(name, settings) {
      if (EXPORT_PRESETS.some((preset) => preset.name === name)) return false;
      const failed = (why: string) =>
        new Error(`Couldn’t save the preset: ${why}`);
      // A picture watermark's logo kept with the preset, as the window keeps it.
      const picture = settings.watermark?.picture;
      if (picture && !open.includes(picture)) {
        throw failed('The watermark’s picture is not open.');
      }
      if (window.exportPresetsFailing) {
        throw failed(window.exportPresetsFailing);
      }
      const { width = 1600, height = 1200 } =
        (picture && canvases.get(picture)) || {};
      const id = `logo-${picture?.replace(/\W/g, '-')}`;
      const kept = picture
        ? withKeptLogo(settings, { id, width, height })
        : settings;
      if (picture) window.exportLogos.set(id, picture);
      window.presets = [
        ...window.presets.filter((preset) => preset.name !== name),
        { name, settings: kept },
      ];
      return true;
    },
    async removeExportPreset(name) {
      const before = window.presets.length;
      window.presets = window.presets.filter((preset) => preset.name !== name);
      return window.presets.length < before;
    },
    exportFolders: async () => [
      { id: 'prints', name: 'Prints', photos: 3, edited: 1 },
    ],
    async keepUpFolder(_context, id, existing) {
      if (id !== 'prints') throw new Error('The folder is gone.');
      return existing === 'ask' && window.changedThere.length
        ? { changed: window.changedThere }
        : { files: 1, failed: [] };
    },
    async render({ photoId, document, longestSide, region, keptOnly }) {
      const own = window.drafts.get(photoId) ?? window.committed.get(photoId);
      window.rendered.push({
        photoId,
        longestSide,
        ...(region ? { region } : {}),
        ...(document === own
          ? {}
          : { layers: document.steps.map((step) => step.toolId) }),
        ...(keptOnly ? { keptOnly } : {}),
      });
      return {
        data: 'UklGRg==',
        mimeType: 'image/webp',
        width: longestSide,
        height: Math.round(longestSide * 0.75),
      };
    },
  };
  return window;
}

/** A box for each letter, set where the text's lines go (letters half an em wide). */
function letterBoxes(
  props: Record<string, unknown>,
  frame: { width: number; height: number },
): TextOutline | OutlineProblem {
  if (!isOutlinable(props)) return { problem: 'not-outlinable' };
  const plan = planText(props, frame, (px) => ({
    measureText: (text) => ({ width: (text.length * px) / 2 }),
  }));
  if (!plan) return { problem: 'not-outlinable' };
  return {
    cx: plan.cx,
    cy: plan.cy,
    angle: plan.angle,
    px: plan.px,
    background: plan.background,
    path: plan.lines.flatMap((line) =>
      Array.from(line.text, (_, i) => {
        const x = line.x + (i * plan.px) / 2;
        return {
          closed: true,
          points: [
            { x, y: line.y },
            { x: x + plan.px / 3, y: line.y },
            { x: x + plan.px / 3, y: line.y + plan.px },
            { x, y: line.y + plan.px },
          ],
        };
      }),
    ),
  };
}

/**
 * A sandbox for tests: runs the script in this realm, with only `photo`
 * and `console` given. It does not keep the script from anything (the
 * window's worker does); it runs the calls and the timeout as that does.
 */
export const testSandbox: RunDeps['sandbox'] = async (job) => {
  const logs: string[] = [];
  const say = (...values: unknown[]) =>
    logs.push(
      values
        .map((value) =>
          typeof value === 'string' ? value : JSON.stringify(value),
        )
        .join(' '),
    );
  const photo: Record<string, unknown> = {
    call: (name: string, args: JsonValue = {}) => job.call(name, args),
  };
  for (const [method, name] of Object.entries(job.methods)) {
    photo[method] = (args: JsonValue = {}) => job.call(name, args);
  }
  const AsyncFunction = Object.getPrototypeOf(async () => {})
    .constructor as new (
    ...args: string[]
  ) => (...values: unknown[]) => Promise<unknown>;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const script = new AsyncFunction('photo', 'console', job.code);
    const value = await Promise.race([
      script(photo, { log: say, info: say, warn: say, error: say }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(Object.assign(new Error('Too slow.'), { timedOut: true })),
          job.timeoutMs,
        );
      }),
    ]);
    return {
      logs,
      ...(value === undefined
        ? {}
        : { value: JSON.parse(JSON.stringify(value)) as JsonValue }),
    };
  } catch (error) {
    return {
      logs,
      error: error instanceof Error ? error.message : String(error),
      ...((error as { timedOut?: boolean }).timedOut ? { timedOut: true } : {}),
    };
  } finally {
    clearTimeout(timer);
  }
};

const rgb = (color: unknown): number[] | null =>
  typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
    ? [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16))
    : null;

/**
 * A rough picture of a document, for the check: the canvas's color, each
 * fill and shape as its box in its color, each text as a band of its color
 * across the middle of its box. Enough to measure colors and contrast.
 */
function paint(
  document: PhotoDocument,
  canvas: { width: number; height: number; color: string },
  longestSide: number,
) {
  const scale = longestSide / Math.max(canvas.width, canvas.height);
  const width = Math.max(1, Math.round(canvas.width * scale));
  const height = Math.max(1, Math.round(canvas.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const fill = (
    color: number[] | null,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ) => {
    if (!color) return;
    for (
      let y = Math.max(0, Math.floor(y0 * height));
      y < Math.min(height, Math.ceil(y1 * height));
      y += 1
    ) {
      for (
        let x = Math.max(0, Math.floor(x0 * width));
        x < Math.min(width, Math.ceil(x1 * width));
        x += 1
      ) {
        data.set([...color, 255], (y * width + x) * 4);
      }
    }
  };
  fill(rgb(canvas.color), 0, 0, 1, 1);
  // Fills cover the canvas: backgrounds, drawn first here.
  for (const step of document.steps) {
    if (step.toolId === 'layer:fill' && isStepOn(document, step)) {
      fill(rgb(step.values.color ?? '#1d4ed8'), 0, 0, 1, 1);
    }
  }
  for (const { layer, box } of placedItems(document, canvas)) {
    const { props } = layer;
    const right = box.x + box.width;
    const bottom = box.y + box.height;
    if (layer.kind === 'text') {
      const third = box.height / 3;
      fill(rgb(props.color), box.x, box.y + third, right, bottom - third);
    } else {
      fill(rgb(props.fill ?? props.color), box.x, box.y, right, bottom);
    }
  }
  return {
    width,
    height,
    data,
    frame: { width: canvas.width, height: canvas.height },
  };
}

/** A part of a full-size picture, at most `longestSide` long (nearest pixel). */
function cut(
  full: { width: number; height: number; data: Uint8ClampedArray },
  { area, longestSide }: PixelPart,
) {
  const left = Math.round(area.x * full.width);
  const top = Math.round(area.y * full.height);
  const across = Math.max(
    1,
    Math.round((area.x + area.width) * full.width) - left,
  );
  const down = Math.max(
    1,
    Math.round((area.y + area.height) * full.height) - top,
  );
  const scale = Math.min(1, longestSide / Math.max(across, down));
  const width = Math.max(1, Math.round(across * scale));
  const height = Math.max(1, Math.round(down * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from =
        ((top + Math.floor(y / scale)) * full.width +
          left +
          Math.floor(x / scale)) *
        4;
      data.set(full.data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}
