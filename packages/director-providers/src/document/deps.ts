// What the window gives the document's tools, split by what each group of
// tools uses (interface segregation): reading the photos, taking an edit,
// undo, the recipe book, opening photos, and the window's ports (paper.js,
// fonts, the render worker) for edits that need them. A window implements
// all of them as `DocumentDeps`; each group takes only its part.

import type { ToolContext } from '@photo/director';
import type { PresetStep } from '@photo/engine';
import type { Edit, PhotoDocument, PhotoPorts } from '@photo/engine-director';

/** An open photo, as a call sees it. */
export type PhotoView = {
  id: string;
  /** The file's name, as the person opened it. */
  name: string;
  /** The file as opened, in pixels. */
  width: number;
  height: number;
  /**
   * The picture its layers draw on, in pixels: the file after its crops and
   * resizes. A box's shape (round corners, an arrow's head) depends on it.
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
};

/** A recipe the person saved, besides the built-in ones. */
export type SavedRecipe = { id: string; name: string; steps: PresetStep[] };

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

/** The recipes this person saved, and making them. */
export type RecipeBook = {
  /** The recipes this person saved. */
  recipes(context: ToolContext): SavedRecipe[];
  /** Saves a recipe, as "Save as recipe" does, and tells the person. */
  saveRecipe(
    context: ToolContext,
    name: string,
    steps: PresetStep[],
  ): SavedRecipe | Promise<SavedRecipe>;
  renameRecipe(
    context: ToolContext,
    recipeId: string,
    name: string,
  ): void | Promise<void>;
  removeRecipe(context: ToolContext, recipeId: string): void | Promise<void>;
  /** The web link that gives a recipe to whoever opens it. */
  recipeLink(
    context: ToolContext,
    recipe: { name: string; steps: PresetStep[] },
  ): Promise<string>;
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
    },
  ): Promise<string>;
  /**
   * Opens a picture the agent brings (base64) as a new photo, as dropping a
   * file does. Returns its id, and what a layered file (PSD) left out;
   * throws when it isn't a picture that opens.
   */
  openImage(
    context: ToolContext,
    image: { name: string; mimeType: string; data: string },
  ): Promise<{ photoId: string; skipped?: string[] }>;
  /** Opens a copy of a photo with its layers; returns the copy's id. */
  duplicatePhoto(context: ToolContext, photoId: string): Promise<string>;
  renamePhoto(
    context: ToolContext,
    photoId: string,
    name: string,
  ): void | Promise<void>;
  /**
   * Opens SVG markup as a new photo, as opening an .svg file does: a
   * see-through canvas the drawing's size with it on as layers.
   */
  openSvg(
    context: ToolContext,
    svg: { name: string; text: string },
  ): Promise<{ photoId: string; layerIds: string[]; skipped: string[] }>;
  /** Keeps the pictures inside an SVG drawing as assets: their ids by address. */
  svgAssets(
    context: ToolContext,
    hrefs: string[],
  ): Promise<Record<string, string>>;
};

/** The window's part of an edit that needs more than the document. */
export type WindowPorts = {
  /**
   * What the window does for edits of a photo (engine-director's flows):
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
  /**
   * A photo the person has (`file`), a canvas the app made (`canvas`), or
   * one of the app's samples (`sample`).
   */
  photo: 'file' | 'canvas' | 'sample';
};

/** The works the person edited before, to find one and open it again. */
export type RecentWorks = {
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
  ): Promise<{ photoId: string } | { waiting: string }>;
};

/** Everything the document's tools take from the window. */
export type DocumentDeps = Editing &
  UndoHistory &
  RecipeBook &
  PhotoOpening &
  RecentWorks &
  WindowPorts;
