// What the window gives the document's tools, split by what each group of
// tools uses (interface segregation): reading the photos, taking an edit,
// undo, opening photos, recent works, and the window's ports (paper.js,
// fonts, the render worker) for edits that need them. A window implements
// all of them as `DocumentDeps`; each group takes only its part.

import type { ToolContext } from '@photo/director-mcp';
import type {
  ActionChange,
  ActionSummary,
  AutoSync,
  Collection,
  DevelopPreset,
  DevelopPresetEntry,
  EdgesFound,
  Edit,
  EyesOpened,
  FileFocus,
  FileMetadata,
  Flow,
  FontFile,
  FoundFace,
  History,
  InfoChange,
  KeptDevelopPreset,
  KeywordChange,
  KeywordEntry,
  LensBy,
  LibraryEntry,
  LibraryFiles,
  LibraryUpdate,
  MetadataPreset,
  Nudges,
  PeopleIndex,
  PhotoAction,
  PhotoDocument,
  PhotoInfo,
  PhotoPorts,
  PhotoStack,
  Played,
  RenamedPhoto,
  SharedItems,
  SkippedCommand,
  Snapshot,
  Speller,
  Stood,
  SyncPart,
  WatchedFolder,
  WatchSettings,
} from '@photo/doc';
import type {
  AreaMeasured,
  CullReading,
  EyeSide,
  EyesAmiss,
  FlatField,
  FontAxes,
  LensProfile,
  Lut,
  Placement,
} from '@photo/engine';
import type { ModelsDeps } from '../models/provider';
import type { MergeDeps } from './merge';

/** An open photo, as a call sees it. */
export type PhotoView = {
  id: string;
  /** The file's name, as the person opened it. */
  name: string;
  /** The file as opened, in pixels. */
  width: number;
  height: number;
  /**
   * Set when the file is larger than this device edits yet, and it opened
   * smaller: its own size, and that it saves at the size it opened at.
   */
  openedSmaller?: string;
  /**
   * The picture its layers draw on, in pixels of the photo at full size:
   * the file after its crops, resizes and turns in `document`, as it says
   * (not a preview, nor the picture last drawn). A box's shape (round
   * corners, an arrow's head) and every pixel an edit writes depend on it.
   */
  frame: { width: number; height: number };
  /**
   * What is done to it: its steps, groups and selection, with the changes
   * proposed and not yet accepted applied, so a call reads what the calls
   * before it changed.
   */
  document: PhotoDocument;
  /** Whether part of that is a proposal the person has not accepted yet. */
  proposed: boolean;
  /**
   * Steps the render worker could not draw, by id, and why: each hands its
   * input on as if it were off. None when every step draws.
   */
  errors?: Record<string, string>;
  /** Why the photo couldn't be calculated at all: its files aren't made till it is. */
  uncalculated?: string;
};

/** How the window took an edit. */
export type Taken =
  /** Drafted: the person accepts or discards it. */
  | 'proposed'
  /** Committed: one undo takes it back. */
  | 'applied';

/** The open photos, as a call sees them. */
export type PhotoAccess = {
  /** The open photos in their order, and which one is being edited. */
  photos(context: ToolContext): {
    photos: PhotoView[];
    activeId: string | null;
  };
  /**
   * Resolves once the photo's `frame` is its canvas at full size: at once,
   * unless a step only drawing sizes (Trim, Center subject, Panorama, a
   * joined collage) is being drawn. A tool on a photo waits on it before
   * it reads the photo (`settlingFrames`). Left out, nothing waits.
   */
  frameSettled?(photoId: string): Promise<void>;
};

/** Reading the photos and handing the window an edit of one. */
export type Editing = PhotoAccess & {
  /**
   * Takes an edit of a photo (worked out from its `document` above). The
   * window drafts it as a proposal, or commits it when the caller may write.
   * Commits and proposals happen there, never here.
   */
  apply(
    context: ToolContext,
    photoId: string,
    edit: Edit<unknown>,
  ): Taken | Promise<Taken>;
};

/** A photo's own undo history. */
export type UndoHistory = {
  /**
   * Undoes or redoes the photo's last change, as ⌘Z does. Returns what it
   * took back or did again, or null when there was nothing.
   */
  history(
    context: ToolContext,
    photoId: string,
    action: 'undo' | 'redo',
  ): string | null | Promise<string | null>;
};

/** One edit a photo's history has, and whose it was when an agent made it. */
export type HistoryEdit = {
  id: string;
  label: string;
  before: PhotoDocument;
  after: PhotoDocument;
  note?: { by?: string; say?: string };
};

/** The photo's history as the person's own list has it. */
export type PhotoHistory = {
  /** What was done, what was undone, and what was undone and left. */
  photoHistory(context: ToolContext, photoId: string): History<HistoryEdit>;
  /**
   * Goes to where an edit is the last one done (null: to before them all),
   * or brings back what was left, at once. False when there is no such one,
   * or it is there.
   */
  walkHistory(
    context: ToolContext,
    photoId: string,
    to: { entryId: string | null } | { leftId: string },
  ): boolean | Promise<boolean>;
  /** Lets go of the photo's history; the person is told, and can take it back. */
  clearHistory(context: ToolContext, photoId: string): void;
};

/** New photos: made at once (not proposed), and the person is told. */
export type PhotoOpening = {
  /**
   * Opens a blank canvas as a new photo and makes it the one being edited.
   * Returns its id. Throws when it could not open.
   */
  newCanvas(
    context: ToolContext,
    spec: {
      width: number;
      height: number;
      background: string;
      name?: string;
      /** Pages of `width` × `height`, as artboards `gap` pixels apart. */
      pages?: number;
      gap?: number;
    },
  ): Promise<string>;
  /**
   * Opens a picture the agent brings (base64) as a new photo, as dropping a
   * file does. Returns its id (a PDF: its first page's, and every page's
   * in `pages`), and what a layered file (PSD) left out; throws when it
   * isn't a picture that opens.
   */
  openImage(
    context: ToolContext,
    image: { name: string; mimeType: string; data: string; onto?: string },
  ): Promise<{
    photoId: string;
    pages?: string[];
    skipped?: string[];
    /** A video's or a sound's layer. */
    stepId?: string;
    /** A font file's value for text (`a:<id>`). */
    font?: string;
    /** Set when the file is larger than this device edits: what it opened at. */
    openedSmaller?: string;
  }>;
  /** Opens a copy of a photo with its layers; returns the copy's id. */
  duplicatePhoto(context: ToolContext, photoId: string): Promise<string>;
  renamePhoto(
    context: ToolContext,
    photoId: string,
    name: string,
  ): void | Promise<void>;
  /**
   * Opens SVG markup as a new photo, as opening an .svg file does: a
   * see-through canvas the drawing's size with it on as layers. `fitted`:
   * the drawing's own size, when a canvas holds less yet and it opened
   * smaller, scaled to fit.
   */
  openSvg(
    context: ToolContext,
    svg: { name: string; text: string },
  ): Promise<{
    photoId: string;
    layerIds: string[];
    skipped: string[];
    fitted?: { width: number; height: number } | null;
  }>;
  /** Keeps the pictures inside an SVG drawing as assets: their ids by address. */
  svgAssets(
    context: ToolContext,
    hrefs: string[],
  ): Promise<Record<string, string>>;
};

/** The window's part of an edit that needs more than the document. */
export type WindowPorts = {
  /**
   * What the window does for edits of a photo (doc's flows):
   * combining outlines with paper.js, a font's letters, drawing a bake or
   * an area in the render worker. Drawing works on the document the caller
   * sees (with what it proposed); nothing about the photo changes yet.
   */
  ports(context: ToolContext, photoId: string): PhotoPorts;
};

/**
 * A work Home's Recent lists: a photo edited before, kept on this device as
 * its settings (never a copy of the photo).
 */
export type RecentWork = {
  /** Also its photo's id once it is open. */
  id: string;
  name: string;
  /** When it was last edited, in ms since 1970. */
  editedAt: number;
  /** The agent whose edits came last, if one's did. */
  editedBy: string | null;
  width: number;
  height: number;
  /** Open in the editor now. */
  open: boolean;
  /** A photo the person has (`file`), a canvas the app made (`canvas`), or what it merged of several (`made`). */
  photo: 'file' | 'canvas' | 'made';
  /** When it was first edited, in ms since 1970. */
  createdAt: number;
  /** Anything is done to it: it has layers. */
  edited: boolean;
  /** What the person says about it: stars, flag, label, keywords, title … */
  info: PhotoInfo;
  /** What its file says about itself (camera, date, place); null when unread. */
  file: FileMetadata | null;
  /** Who is in it, as named in People view. */
  people?: string[];
  /** What its keywords are under and their synonyms, as the Keyword List says. */
  broader?: string[];
};

/** The works the person edited before, to find one and open it again. */
export type RecentWorks = {
  /**
   * The works whose picture shows what the words say, the closest first, and
   * how many aren't looked at yet. Throws, saying which, when the device
   * hasn't its model.
   */
  worksShowing(
    context: ToolContext,
    words: string,
  ): Promise<{ ids: string[]; unseen: number }>;
  /** Every kept work, newest first. */
  recentWorks(context: ToolContext): Promise<RecentWork[]>;
  /**
   * Opens a work and makes it the photo being edited. When the device can't
   * find its photo, the app asks the person to pick it again and this says
   * why (`waiting`); throws when the work can't open.
   */
  openRecent(
    context: ToolContext,
    workId: string,
  ): Promise<
    | {
        photoId: string;
        /** Set when its file is larger than this device edits: what it opened at. */
        openedSmaller?: string;
      }
    | { waiting: string }
  >;
  /**
   * Lightroom's Import: photos the agent brings (base64) into Recent as
   * works, none opened, a develop preset (by name, `amount` %) and what is
   * said of them put on as they come in; files a work has already left
   * out unless `duplicates`. Throws when works aren't kept or there is no
   * such preset.
   */
  importPhotos(
    context: ToolContext,
    files: { name: string; mimeType: string; data: string }[],
    options: {
      preset?: string;
      amount?: number;
      info?: InfoChange;
      duplicates?: boolean;
    },
  ): Promise<{
    /** `openedSmaller` when its file is larger than this device edits. */
    imported: { workId: string; name: string; openedSmaller?: string }[];
    duplicates: string[];
    failed: string[];
  }>;
  /** Joins a library's file (base64) to Recent: what came, what here changed, the copies kept, and whose files aren't here. */
  bringLibrary(
    context: ToolContext,
    file: { name: string; data: string },
  ): Promise<{
    came: string[];
    changed: string[];
    copies: string[];
    same: number;
    missing: string[];
  }>;
  /** The folders the app looks in for photos that come there (Lightroom's Auto Import), and whether each is there now. */
  watchedFolders(
    context: ToolContext,
  ): Promise<(WatchedFolder & { state?: string })[]>;
  /** Has the person pick a folder to watch; its id, or null when they cancel. Throws where no folder can be watched. */
  watchFolder(
    context: ToolContext,
    settings: Partial<WatchSettings> & { bring: boolean },
  ): Promise<string | null>;
  setWatched(
    context: ToolContext,
    id: string,
    change: Partial<WatchSettings>,
  ): Promise<void>;
  /** Watches a folder no more; what came in stays. */
  unwatchFolder(context: ToolContext, id: string): Promise<void>;
};

/** A photo of someone with their eyes open: their face in it, and what may show of its eyes elsewhere. */
export type OpenEyesFound = {
  photo: string;
  name: string;
  points: readonly number[];
  amiss: EyesAmiss[];
};

/**
 * Lightroom's library over the photos (open ones and kept works, by the same
 * id): what is said about them, their files' metadata, collections,
 * snapshots and virtual copies. None of it is an edit of a photo: done at
 * once, and the person is told; going back to a snapshot is an edit.
 */
export type Library = {
  /** Changes what is said about photos; which changed and which are no photo. */
  setInfo(
    context: ToolContext,
    ids: string[],
    change: InfoChange,
  ): Promise<{ changed: string[]; missing: string[] }>;
  /** What is said about a photo and what its file says; null when there is none. */
  metadata(
    context: ToolContext,
    id: string,
  ): Promise<{
    name: string;
    info: PhotoInfo;
    file: FileMetadata | null;
    /** Where its camera focused, on the photo as it is edited; left out when its file doesn't say. */
    focus?: Pick<FileFocus, 'places' | 'sure'>;
  } | null>;
  collections(context: ToolContext): Promise<Collection[]>;
  /**
   * Changes the collections from what was kept last, one change at a
   * time: `change` returns the list to keep (null: nothing). The list
   * kept, or null.
   */
  changeCollections(
    context: ToolContext,
    change: (collections: Collection[]) => Collection[] | null,
  ): Promise<Collection[] | null>;
  /** The stacks of photos (works), as kept. */
  stacks(context: ToolContext): Promise<PhotoStack[]>;
  /** Changes the stacks as `changeCollections` does the collections. */
  changeStacks(
    context: ToolContext,
    change: (stacks: PhotoStack[]) => PhotoStack[] | null,
  ): Promise<PhotoStack[] | null>;
  /** The faces found in the photos and who they are, as kept. */
  peopleIndex(context: ToolContext): Promise<PeopleIndex>;
  /** Changes the people as `changeCollections` does the collections. */
  changePeopleIndex(
    context: ToolContext,
    change: (people: PeopleIndex) => PeopleIndex | null,
  ): Promise<PeopleIndex | null>;
  /**
   * Looks for faces with the models on the device in photos (`ids`, all
   * with null) not looked at yet, or again, and keeps them: the photos
   * looked at, the faces found, and those that couldn't be read.
   */
  scanPeople(
    context: ToolContext,
    ids: string[] | null,
    again: boolean,
  ): Promise<{ scanned: string[]; faces: number; failed: string[] }>;
  /**
   * Looks for photos of who a face of an open photo is with their eyes
   * open, by the models on the device: the open photos and those their face
   * is known in, the rest of the library with `all`, or `ids` alone. The
   * best first. `unknown`: the face is too small to tell whose it is.
   */
  findOpenEyes(
    context: ToolContext,
    photoId: string,
    face: FoundFace,
    where: { all?: boolean; ids?: string[] },
  ): Promise<{ found: OpenEyesFound[]; left: number } | { unknown: true }>;
  /** Those of one made ready for the face, on the photo as this caller has it. */
  openEyes(
    context: ToolContext,
    on: { photoId: string; document: PhotoDocument },
    face: FoundFace,
    from: OpenEyesFound,
    sides?: EyeSide[],
  ): Promise<Flow<EyesOpened> | { problem: 'lost' }>;
  /**
   * Reads photos (`ids`, all with null) for culling on the device: their
   * faces' eyes (with `faces`, the face model) and focus. The readings by
   * photo, and those that couldn't be read.
   */
  readForCulling(
    context: ToolContext,
    ids: string[] | null,
    faces: boolean,
  ): Promise<{ readings: Record<string, CullReading>; failed: string[] }>;
  /**
   * Photos kept twice or more among these (all with null), found by their
   * pictures: the groups, each the one worth keeping first, how many were
   * read, and those that couldn't be.
   */
  findDuplicates(
    context: ToolContext,
    ids: string[] | null,
  ): Promise<{ groups: string[][]; read: number; failed: string[] }>;
  /** Names photos (open or kept) by a rule, in their order; what each is called now. */
  renamePhotos(
    context: ToolContext,
    ids: string[],
    rule: { template: string; start: number },
  ): Promise<RenamedPhoto[]>;
  /** The metadata presets kept on the device; none when it keeps nothing. */
  metadataPresets(context: ToolContext): MetadataPreset[];
  /** Keeps them as given; false when the device keeps nothing. */
  keepMetadataPresets(context: ToolContext, presets: MetadataPreset[]): boolean;
  /** The Keyword List: keywords under others, their synonyms, which stay out of exports. */
  keywordList(context: ToolContext): Promise<KeywordEntry[]>;
  /**
   * Puts a keyword in the list or changes it; a new name renames it on the
   * photos that have it too. The list; null when nothing changes or it can't.
   */
  setKeyword(
    context: ToolContext,
    name: string,
    change: KeywordChange,
  ): Promise<KeywordEntry[] | null>;
  /** Puts a Lightroom keyword file's text into the list; null when it has none. */
  bringKeywordFile(
    context: ToolContext,
    text: string,
  ): Promise<{ added: number; again: string[] } | null>;
  /** Takes a keyword out of the list (the photos keep it); null when it isn't there. */
  removeKeyword(
    context: ToolContext,
    name: string,
  ): Promise<KeywordEntry[] | null>;
  /** An open photo's snapshots, oldest first. */
  snapshots(context: ToolContext, photoId: string): Snapshot[];
  /** Keeps an open photo's snapshots as given. */
  saveSnapshots(
    context: ToolContext,
    photoId: string,
    snapshots: Snapshot[],
  ): void;
  /**
   * A virtual copy: a second work on the same photo with its own layers,
   * never a copy of the file. An open photo's copy opens; a kept work's is
   * kept (Recent). Returns its id.
   */
  virtualCopy(
    context: ToolContext,
    id: string,
  ): Promise<{ id: string; open: boolean }>;
  /** The photos found on a scan of several (open or kept), as boxes 0–1 of it. */
  scanPhotos(context: ToolContext, id: string): Promise<Placement[]>;
  /** A work in Recent of each box of a scan, on the scan's own file. Returns their ids. */
  splitScan(
    context: ToolContext,
    id: string,
    boxes: readonly Placement[],
  ): Promise<string[]>;
  /** Keeps a work's photo small too, or lets that copy go. Throws when its file can't be read. */
  smallCopy(context: ToolContext, id: string, keep: boolean): Promise<void>;
};

/**
 * Lightroom's Auto Sync, a setting of the window, off until turned on:
 * while on, each change to one photo's settings is made on others too.
 */
export type AutoSyncing = {
  /** Auto Sync as it is; null when off. */
  autoSync(context: ToolContext): AutoSync | null;
  /** Turns it on as given, or off (null). */
  setAutoSync(context: ToolContext, sync: AutoSync | null): void;
};

/**
 * Lightroom's Sync Settings into works kept in Recent that aren't open:
 * their saved settings changed at once, without opening them (no undo).
 */
export type WorkSyncing = {
  /** Values of kept works moved by so much from where each has them. */
  nudgeWorks(
    context: ToolContext,
    workIds: string[],
    by: Nudges,
  ): Promise<{ changed: string[]; missing: string[] }>;
  /**
   * The parts chosen of an open photo's settings into kept works; which
   * changed and which are no work.
   */
  syncWorks(
    context: ToolContext,
    fromId: string,
    workIds: string[],
    parts: SyncPart[],
  ): Promise<{ changed: string[]; missing: string[] }>;
  /**
   * A develop preset (with the files its settings name) onto kept works,
   * `amount`% of the way; which changed and which are no work.
   */
  presetWorks(
    context: ToolContext,
    preset: KeptDevelopPreset,
    workIds: string[],
    amount: number,
  ): Promise<{ changed: string[]; missing: string[] }>;
  /** The develop presets kept on the device in short; none when it keeps nothing. */
  developPresets(): Promise<DevelopPresetEntry[]>;
  /**
   * The preset by that name (ignoring case) whole, with the files its
   * settings name (a LUT's table); null when there is none.
   */
  developPreset(name: string): Promise<KeptDevelopPreset | null>;
  /**
   * Keeps a preset with the files its settings name, in place of one by
   * that name. Throws, saying why, keeping the presets as they were, when
   * it can't.
   */
  keepDevelopPreset(preset: DevelopPreset): Promise<unknown>;
  /** Forgets the preset by that name; whether there was one. Throws, saying why, when it can't. */
  removeDevelopPreset(name: string): Promise<boolean>;
};

/** Everything the document's tools take from the window. */
/**
 * The library kept on the device, apart from any photo (Illustrator's
 * and Photoshop's Libraries): swatches, named styles, brushes and custom
 * shapes to use in any photo, kept with the files their styles name. The
 * tool picks the items and makes the edit; the window keeps them.
 */
export type SharedLibrary = {
  /** Each item in short, in the order kept; empty when it keeps nothing. */
  sharedLibrary(): Promise<LibraryEntry[]>;
  /** Items (these ids; all when null) whole, with the files they name. */
  sharedLibraryItems(
    ids: readonly string[] | null,
  ): Promise<LibraryFiles & { items: SharedItems }>;
  /**
   * Keeps items of a photo's library with the files their styles name
   * (`fonts`: what the font files among them are); one by a name it has
   * takes its place. Their ids in the library; null when nothing changes.
   * Throws, saying why, keeping none of them, when it can't.
   */
  keepInSharedLibrary(
    items: SharedItems,
    fonts: readonly FontFile[],
  ): Promise<string[] | null>;
  /** Forgets items; whether any were there. Throws, saying why, when it can't. */
  removeFromSharedLibrary(ids: readonly string[]): Promise<boolean>;
  /**
   * Layers of the photo as it is (not as proposed) kept whole by `name`, or
   * in the place of the item `over`; what it is called there. Throws,
   * saying why, when they can't be.
   */
  keepLayers(
    photoId: string,
    ids: readonly string[],
    name: string,
    over?: string,
  ): Promise<{ id: string; name: string }>;
  /** What of the photo came from the library and is made anew there since. */
  libraryNews(photoId: string): Promise<LibraryUpdate[]>;
  /** The edit that makes those what the library has now. */
  following(
    photoId: string,
    updates: readonly LibraryUpdate[],
  ): Promise<(photo: PhotoDocument) => Edit<string[]> | null>;
};

/** A LUT the person keeps on the device: where its file is, never a copy of it. */
export type KeptLutView = {
  id: string;
  /** Its file's name. */
  name: string;
  /** Its file's TITLE, when it has one. */
  title?: string;
  /** The folders it was in, from the one picked down; empty for one added on its own. */
  folder: string;
  star?: boolean;
};

/** The LUTs the person keeps, to put on photos (`lutPlace`, `putLut`). */
export type KeptLuts = {
  keptLuts(): Promise<KeptLutView[]>;
  /** One whole, from its file; null when that isn't where it was. Throws what is wrong with it, or when the call is canceled. */
  openKeptLut(
    context: ToolContext,
    id: string,
  ): Promise<{ lut: Lut; assets: Record<string, Blob> } | null>;
  /** The photo's color corrections as a LUT kept among them, or a .cube file saved for the person; what can't be in one, null when nothing can. */
  lutFromPhoto(
    photoId: string,
    made: { name: string; points: 33 | 64; to: 'luts' | 'file' },
  ): Promise<string[] | null>;
  /** One was put on: it is among those used last. */
  lutUsed(id: string): void;
};

/** A font installed on the device, as the window lists it. */
export type InstalledFontView = {
  /** Its PostScript name. */
  name: string;
  fullName: string;
  family: string;
  style: string;
};

/** The fonts installed on the device (Photoshop's font menu); none where it can't tell. */
export type InstalledFonts = {
  installedFonts(): Promise<InstalledFontView[]>;
  /** A font's axes and named instances (a font file's or an installed font's); null when it can't be read. */
  fontAxes(font: string): Promise<FontAxes | null>;
  /** Every letter a font has (code points); null when it can't be read. */
  fontLetters(font: string): Promise<number[] | null>;
};

/** A photo's lens as measured (lensfun's database), found by the window. */
export type LensProfiles = {
  /** The profile of the photo's lens (the one its file names, or `lens`), or why there is none, in words. */
  lensProfile(
    photoId: string,
    lens?: string,
  ): Promise<
    | { profile: LensProfile; lens: string; camera: string | null }
    | { problem: string }
  >;
  /** Adds the lens of a profile file (an .lcp's text) to the person's own, for every photo: its name, or why not in words. */
  addLens(text: string): Promise<{ lens: string } | { problem: string }>;
  /** Takes a lens the person added off, by name; whether it was there. */
  removeLens(name: string): Promise<boolean>;
  /** What evens a photo by an open photo of plain white paper, turned as it lies, or why not in words; and whether it is a RAW. */
  whitePaper(
    photoId: string,
    paperId: string,
  ): Promise<{ field: FlatField; raw: boolean } | { problem: string }>;
  /** Lenses the database has like `words` (or like the photo's own), best first. */
  findLenses(
    photoId: string | null,
    words: string,
    most: number,
  ): Promise<string[]>;
};

/** Why nothing in a photo says how to straighten it. */
export type NoLines =
  /** Nothing is long or much enough to go by. */
  | 'none'
  /** Its left and its right lean each its own way: no perspective stands both up. */
  | 'apart'
  /** A step after the lens moves the photo where only drawing tells. */
  | 'moved'
  /** The photo was closed meanwhile. */
  | 'gone';

/** How a photo is straightened by what shows in it, looked for by the window in the document the caller sees. */
/** A selection measured by the window, in the picture's pixels. */
export type AreaMeasuring = {
  /** What is selected on the photo, all of it and each place it is in of `least` pixels or more; null when nothing is. */
  measureArea(
    context: ToolContext,
    photoId: string,
    least: number,
  ): Promise<AreaMeasured | null>;
};

export type StraightLines = {
  /** How far it leans, clockwise, in degrees, before it is straightened (`levelBy`). */
  level(
    context: ToolContext,
    photoId: string,
  ): Promise<{ found: number } | { problem: NoLines }>;
  /** What makes it straight by its own Lens correction (`setPerspective`), or by `at`: one of a document's Lens corrections. */
  perspective(
    context: ToolContext,
    photoId: string,
    by: LensBy,
    at?: { document: PhotoDocument; lens: string },
  ): Promise<{ found: Stood } | { problem: NoLines }>;
  /** How much of what its lens stretched near the edges the faces in it ask to take back (`setEdges`); null: it was closed. */
  edges(context: ToolContext, photoId: string): Promise<EdgesFound | null>;
};

/** Check Spelling's dictionaries and the words the person taught them, on the device. */
export type TextChecking = {
  /** Words looked up in a language's dictionary, loaded the first time. */
  speller: Speller;
  learnedWords(): string[];
  learnWord(word: string): void;
  forgetWord(word: string): void;
};

/** What playing an action did on a work that isn't open. */
export type WorkPlayed = { changed: boolean; skipped: SkippedCommand[] };

/**
 * Photoshop's Actions kept on the device. Recording reads a photo's own
 * undo steps, so it records what the window commits (Auto mode's edits).
 */
export type ActionKeeping = {
  /** Every action kept, in short (no values), in the order made. */
  actions(): Promise<ActionSummary[]>;
  /** One action whole, by id or name (ignoring case); null when none. */
  action(idOrName: string): Promise<PhotoAction | null>;
  /** Starts recording a photo's edits under a name; false when there is no such photo. */
  startRecording(photoId: string, name: string): boolean;
  /**
   * Stops recording; the action kept, or null when it recorded nothing.
   * Throws saying why when the device can't keep it, and the recording
   * goes on, so stopping again keeps it.
   */
  stopRecording(): Promise<PhotoAction | null>;
  /** A photo's last undo steps kept as an action; null when there are none. Throws saying why when the device can't keep it. */
  actionFromHistory(
    photoId: string,
    count: number,
    name: string,
  ): Promise<PhotoAction | null>;
  /** Renamed, or a command of it changed; null when nothing changed. */
  changeAction(id: string, change: ActionChange): Promise<PhotoAction | null>;
  /** Forgets one; false when there is none. */
  removeAction(id: string): Promise<boolean>;
  /**
   * One played on `document`, an open photo as the caller has it: what it
   * worked out from the photo it was recorded on is worked out from this one.
   * The edit to hand over; null when nothing of it plays.
   */
  playAction(
    photoId: string,
    document: PhotoDocument,
    actionId: string,
  ): Promise<Edit<Played> | null>;
  /** Plays one on works in Recent that aren't open, changed at once: the person is told, with an Undo. */
  playOnWorks(
    context: ToolContext,
    workIds: string[],
    actionId: string,
  ): Promise<{ results: Record<string, WorkPlayed>; missing: string[] }>;
};

/**
 * Whether the person tells the caller where photos were taken (Settings ›
 * AI, per agent): when not, the library and Recent read without a place
 * (`placesFor`), and finding photos by place is refused.
 */
export type PlaceSharing = {
  sharesLocation(context: ToolContext): boolean;
};

export type DocumentDeps = Editing &
  UndoHistory &
  PhotoHistory &
  PhotoOpening &
  RecentWorks &
  Library &
  SharedLibrary &
  KeptLuts &
  InstalledFonts &
  LensProfiles &
  StraightLines &
  AreaMeasuring &
  TextChecking &
  ActionKeeping &
  WindowPorts &
  ModelsDeps &
  AutoSyncing &
  WorkSyncing &
  MergeDeps &
  PlaceSharing;
