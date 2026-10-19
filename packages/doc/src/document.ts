import type {
  Area,
  CharacterStyle,
  ParagraphStyle,
  ToolRequest,
} from '@photo/engine';

/** One engine layer on a photo (`layer:<kind>`) and its values. */
export type Step = ToolRequest & {
  id: string;
  enabled: boolean;
  /**
   * The layer (board) it is drawn on, the innermost when that layer is in
   * another. A layer's steps, with those of the layers in it, are always
   * next to each other.
   */
  groupId?: string;
  /** Kept where it is: not picked, moved or nudged on the canvas. */
  locked?: boolean;
  /**
   * Its color values that follow a global swatch, by value name: changing
   * the swatch changes them (those still its color).
   */
  links?: Record<string, string>;
};

/**
 * A layer, as in Photoshop: steps drawn together on a board of their own.
 * Shown as one row that expands.
 */
export type StepGroup = {
  id: string;
  name: string;
  /** Off bypasses every step in the group. */
  enabled: boolean;
  /**
   * A layer, as in Photoshop: a board its other steps draw on, apart from the
   * photo. Its first step is a `layer:board` step holding the board's
   * opacity, blend mode and mask.
   */
  board?: boolean;
  /**
   * A layer of tools (an adjustment layer): its board starts as the picture
   * below rather than see-through, so its tools change everything under it.
   */
  adjusts?: boolean;
  /**
   * The board this board is on (a layer in a layer, as Photoshop's groups
   * in groups): its steps sit among that board's, after its own step, and
   * it draws onto that board's buffer. None at the top of the stack.
   */
  parent?: string;
  /** Everything in it is locked. */
  locked?: boolean;
};

export type Selection =
  | { kind: 'source' }
  | { kind: 'output' }
  | { kind: 'step'; stepId: string }
  | { kind: 'group'; groupId: string };

/**
 * What is done to one photo: its steps in order, the groups they are in and
 * what is selected. Everything here reads and edits this; pixels, files and
 * results live elsewhere.
 */
export type PhotoDocument = {
  steps: Step[];
  groups: Record<string, StepGroup>;
  selection: Selection;
  /**
   * The area selected on the picture (marquee, lasso, subject …), as the
   * marching ants show it: not part of the output, but undone and redone
   * with the rest. None when nothing is selected.
   */
  area?: Area;
  /**
   * Selections saved by name (Photoshop's alpha channels): kept with the
   * document and loaded back as the selection. Not part of the output.
   */
  channels?: SavedChannel[];
  /** Swatches and named text styles the layers can follow. */
  library?: DocumentLibrary;
};

/** A color by name (Illustrator's swatches); a global one, changed, changes what follows it. */
export type Swatch = {
  id: string;
  name: string;
  color: string;
  global: boolean;
};

/** Settings by name (Photoshop's character and paragraph styles). */
export type NamedStyle<T> = { id: string; name: string; style: T };

/** What a document keeps by name for its layers to follow. */
export type DocumentLibrary = {
  swatches?: Swatch[];
  characterStyles?: NamedStyle<CharacterStyle>[];
  paragraphStyles?: NamedStyle<ParagraphStyle>[];
};

/** A selection saved by name. */
export type SavedChannel = { id: string; name: string; area: Area };
