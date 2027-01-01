import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';

import type { KeyCommand } from '../../keymap/model/types';

// The tools a hand uses on the photo. A tool is registered once: its group,
// name, icon, key, options and what it does on the stage. The screens draw
// their tiles, options and keys from here, so a new tool is one more line.

/** Where a tool belongs: a screen keeps a group's tools in one place. */
export type ToolGroup =
  | 'select'
  | 'draw'
  | 'type'
  | 'measure'
  | 'area'
  | 'retouch'
  | 'reshape'
  | 'crop'
  /** Of the photo's values: its button is beside them, not a tile. */
  | 'color'
  /** Of the view: two fingers, a key and the View menu take it, no tile. */
  | 'view';

type ToolBase = {
  id: string;
  /** Its name, in English (`msg('Crop')`). */
  name: string;
  group: ToolGroup;
  icon: LucideIcon;
  /** Its keys by default (Settings › Keys binds them again). */
  keys: readonly string[];
};

/** What a tool's part on the stage is handed: the picture it is drawn over. */
export type ToolStageProps = {
  photoId: string;
  /** The picture as shown, in pixels. */
  image: { width: number; height: number };
};

/** A tool kept in hand until another is taken, or it is put down. */
export type HeldTool = ToolBase & {
  kind: 'held';
  /** What it works on: the photo itself, or what is selected. */
  on: 'photo' | 'selected';
  /** It finds what it is about in the photo, where its group's others draw it: they stand apart. */
  finds?: true;
  /** It works on what is selected, where its group's others select: it stands apart from them. */
  onArea?: true;
  /** Not for a finger, which has another way (two fingers move the view). */
  mouseOnly?: boolean;
  /** Its options, in place of the values of what is selected. */
  Options?: ComponentType<{ photoId: string }>;
  /**
   * The same in one line, for a phone, where they stand in the row under the
   * photo; without it they rise there in a sheet.
   */
  Row?: ComponentType<{ photoId: string }>;
  /** What of that line stays beside Done; the rest slides when it is more than fits. */
  RowEnd?: ComponentType<{ photoId: string }>;
  /**
   * Its options are a list to pick from that stands where the values are:
   * as tall as they, scrolled there, and back to them when it is put down.
   */
  inValues?: true;
  /**
   * The layer it frames the photo with (a crop): the stage shows all of the
   * photo that layer is put on, as developed, nothing cut off yet.
   */
  frames?: string;
  /** What it paints is worked out from the picture the stage shows, there for its first stroke. */
  paints?: true;
  /** What it draws and does over the photo, its pointer with it. */
  Stage?: ComponentType<ToolStageProps>;
  onTake?: (photoId: string) => void;
  onPutDown?: (photoId: string) => void;
  /** Whether the photo has what it works on; the list of all tools leaves it out when not. It has when left out. */
  fits?: (photoId: string) => boolean;
  /** Whether it stays in hand now that something else is selected; it does when left out. */
  stays?: (photoId: string) => boolean;
  /**
   * Makes an edit of what was done with it and waits (`addPiece`: strokes
   * painted before Done). Without one, each drag is an edit at once.
   */
  finish?: (photoId: string, pieces: readonly unknown[]) => void;
  /**
   * What is done with it is long work (the points of an outline): Enter and
   * Done finish it and leave the tool in hand, and what was finished or
   * dropped is given back, tool and all, by the next Undo (`keepBack`).
   */
  keeps?: true;
  /**
   * Put down before it is finished, what was done with it is dropped, not
   * finished: it would change more of the photo than was seen.
   */
  drops?: true;
  /** What Select All takes with it in hand, in place of the whole photo. */
  selectAll?: (photoId: string) => void;
  /** Whether what waits is enough to be finished (`finish`); it is when left out. */
  ready?: (photoId: string, pieces: readonly unknown[]) => boolean;
};

/** One that does its thing once and is never in hand: new text. */
export type OnceTool = ToolBase & {
  kind: 'once';
  run: (photoId: string) => void;
};

export type Tool = HeldTool | OnceTool;

/** What is in hand when nothing else is: every screen registers it. */
export const SELECT = 'select';

let registered: readonly Tool[] = [];

/** Sets the tools, in the order they show and their keys are listed. */
export function registerTools(tools: readonly Tool[]) {
  registered = tools;
}

export const tools = (): readonly Tool[] => registered;

export const toolOf = (id: string): Tool | undefined =>
  registered.find((tool) => tool.id === id);

const COMMAND = 'tool.';

/** The keymap's command for a tool. */
export const toolCommand = (id: string) => `${COMMAND}${id}`;

/** The tool a command of the keymap takes, if it is one's. */
export const toolOfCommand = (command: string | null): Tool | undefined =>
  command?.startsWith(COMMAND)
    ? toolOf(command.slice(COMMAND.length))
    : undefined;

/** The tools' rows of the keymap. */
export const toolKeys = (): KeyCommand[] =>
  registered.map(({ id, name, keys }) => ({
    id: toolCommand(id),
    what: name,
    keys,
  }));
