import type { ToolContext } from '@photo/director';
import type {
  AreaJob,
  Outline,
  OutlineProblem,
  PathData,
  PathOp,
  PresetStep,
  TextOutline,
} from '@photo/engine';
import type {
  Baked,
  BakePlan,
  Edit,
  PhotoDocument,
} from '@photo/engine-director';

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

export type DocumentDeps = {
  /** The open photos in their order, and which one is being edited. */
  photos(context: ToolContext): {
    photos: PhotoView[];
    activeId: string | null;
  };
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
   * file does. Returns its id; throws when it isn't a picture that opens.
   */
  openImage(
    context: ToolContext,
    image: { name: string; mimeType: string; data: string },
  ): Promise<string>;
  /** Opens a copy of a photo with its layers; returns the copy's id. */
  duplicatePhoto(context: ToolContext, photoId: string): Promise<string>;
  renamePhoto(
    context: ToolContext,
    photoId: string,
    name: string,
  ): void | Promise<void>;
  /** The web link that gives a recipe to whoever opens it. */
  recipeLink(
    context: ToolContext,
    recipe: { name: string; steps: PresetStep[] },
  ): Promise<string>;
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
  /**
   * Outlines (in pixels) combined into one, as Combine shapes does: on their
   * curves, with paper.js, which the window loads when first needed.
   */
  combinePaths(
    context: ToolContext,
    op: PathOp,
    outlines: Outline[],
  ): Promise<PathData>;
  /**
   * A text layer's letters as outlines (`props` filled in, from its step),
   * laid out in `frame` as the worker draws them: the window loads the
   * font's files when first needed. A problem when they can't be made.
   */
  outlineText(
    context: ToolContext,
    props: Record<string, unknown>,
    frame: { width: number; height: number },
  ): Promise<TextOutline | OutlineProblem>;
  /**
   * Opens SVG markup as a new photo, as opening an .svg file does: a
   * see-through canvas the drawing's size with it on as layers. Made at
   * once (a new photo is not proposed); the person is told.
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
  /**
   * Draws a bake's plan (merge, rasterize, stamp; worked out from the
   * photo's `document` above) into pixels the window keeps as an asset.
   * Null when they draw nothing. Nothing about the photo changes yet.
   */
  bake(
    context: ToolContext,
    photoId: string,
    plan: BakePlan,
  ): Promise<Baked | null>;
  /**
   * Draws an area selection (`areaJob`, worked out from the photo's
   * `document` above) as a mask over its picture, and keeps it as an asset.
   * Returns the asset's id; null when the area is empty.
   */
  areaMask(
    context: ToolContext,
    photoId: string,
    job: AreaJob,
  ): Promise<string | null>;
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
