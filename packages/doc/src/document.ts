import type { Area, Knobs, ToolRequest } from '@photo/engine';

/** One tool applied to a photo: the tool's filled-in form. */
export type Step = ToolRequest & {
  id: string;
  enabled: boolean;
  /** Set when the step belongs to a group (an applied preset). Group members are always next to each other. */
  groupId?: string;
  /** The fields its bar shows, when a recipe pins them (else the tool's `knobs`). */
  knobs?: Knobs;
  /** Kept where it is: not picked, moved or nudged on the canvas. */
  locked?: boolean;
};

/**
 * Steps applied together, such as a preset. Shown as one row that expands;
 * rendered as the plain steps inside it.
 */
export type StepGroup = {
  id: string;
  name: string;
  /** The recipe it came from, built in or saved, e.g. for its icon. */
  presetId?: string;
  /** A tool that came with companion layers, e.g. its date stamp as a text layer. */
  toolId?: string;
  /** The photo's look (Looks): picking another look replaces it. The name is from the retired Quick view. */
  quick?: boolean;
  /** 0–100: how much of a look its steps give. Absent is full. */
  strength?: number;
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
  /** The group this one sits in, e.g. the recipe a layer belongs to. */
  parentId?: string;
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
};
