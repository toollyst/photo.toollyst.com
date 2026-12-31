import {
  type HeldTool,
  heldTool,
  putDown,
  type ToolGroup,
  toolOf,
} from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

import { type Layout, layoutOf } from '../lib/use/use-layout';

/** The column's narrowest and widest, in px. */
export const COLUMN = { min: 280, max: 480 } as const;
/**
 * The room its layers take: the least they can be given, and until they are
 * given any as much as they are, from `few` to `usual`: with only the photo,
 * its first values stand higher.
 */
export const LAYERS = { min: 80, few: 176, usual: 236 } as const;
/** The least the history has: its tabs, its snapshots and a line. */
export const HISTORY_MIN = 128;
/** The line of tabs over them, a finger's taller. */
export const TABS = { mouse: 32, finger: 44 } as const;
/** What the photo keeps of a small window, with the room beside it. */
const PHOTO_ROOM = 300 + 48;

/** What stands on top of the column: the photo's layers, or its history. */
export type ColumnTab = 'layers' | 'history';

/** What is kept on this device. */
type Kept = {
  /** As dragged; null: the window's own. */
  width: number | null;
  /** How tall the layers are; null: by how many there are. */
  layers: number | null;
  /** How tall the history is, its tabs with it; null: half of the column. */
  history: number | null;
  folded: boolean;
  /** The same in a window under 800 px, where it starts folded. */
  foldedNarrow: boolean;
};

type ColumnState = Kept & {
  tab: ColumnTab;
  /** Opened for a layer just added, until the person folds it. */
  forLayer: boolean;
  /** The tool it was folded on: its options don't open it again. */
  shutOn: string | null;
  /** On a phone, which has no column: its sheet, with the same in it, is up. */
  sheet: boolean;
  /** There, the sheet of its layers and its history is up. */
  stack: boolean;
  /** There, the rest of the options of a group's tools, past their row, are up in it. */
  options: ToolGroup | null;
  /** Rather than those: what can be done with what the tools selected. */
  works: boolean;
};

const KEY = 'toollyst:column';
const FRESH: Kept = {
  width: null,
  layers: null,
  history: null,
  folded: false,
  foldedNarrow: true,
};

function kept(): Kept {
  try {
    const read = JSON.parse(settings().get(KEY) ?? '{}') as Partial<Kept>;
    return {
      width: typeof read.width === 'number' ? read.width : FRESH.width,
      layers: typeof read.layers === 'number' ? read.layers : FRESH.layers,
      history: typeof read.history === 'number' ? read.history : FRESH.history,
      folded: read.folded === true,
      foldedNarrow: read.foldedNarrow !== false,
    };
  } catch {
    // Storage refused, or not ours: as it starts.
    return FRESH;
  }
}

export const useColumn = create<ColumnState>(() => ({
  ...FRESH,
  ...(typeof window === 'undefined' ? {} : kept()),
  tab: 'layers',
  forLayer: false,
  shutOn: null,
  sheet: false,
  stack: false,
  options: null,
  works: false,
}));

/** Changes what is kept, and keeps it. */
function keep(change: Partial<Kept>) {
  useColumn.setState(change);
  const { width, layers, history, folded, foldedNarrow } = useColumn.getState();
  try {
    settings().set(
      KEY,
      JSON.stringify({ width, layers, history, folded, foldedNarrow }),
    );
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Whether the window is one the column starts folded in: too narrow for both. */
export const startsFolded = (layout: Layout, windowWidth: number) =>
  layout === 'wide' && windowWidth < 800;

export const windowLayout = () =>
  layoutOf(window.innerWidth, window.innerHeight);

/** How wide the column is in a window: as dragged, the photo's least room first. */
export const columnWidth = (kept: number | null, windowWidth: number) =>
  clamp(
    kept ?? (windowWidth < 1200 ? COLUMN.min : 320),
    COLUMN.min,
    clamp(windowWidth - PHOTO_ROOM, COLUMN.min, COLUMN.max),
  );

/** Drags it, or with null puts it back to the window's own. */
export const setColumnWidth = (width: number | null) =>
  keep({ width: width && clamp(Math.round(width), COLUMN.min, COLUMN.max) });

/** The layers', or with null by how many there are again. */
export const setLayersHeight = (height: number | null) =>
  keep({ layers: height && Math.max(LAYERS.min, Math.round(height)) });

/** How tall `rows` layers are listed, the line under them too, until they are given a height. */
export const layersHeight = (rows: number) =>
  clamp(rows * 46 + 52, LAYERS.few, LAYERS.usual);

/** The history's, or with null half of the column again. */
export const setHistoryHeight = (height: number | null) =>
  keep({ history: height && Math.max(HISTORY_MIN, Math.round(height)) });

/** Puts the layers or the history on top of the column. */
export const showTab = (tab: ColumnTab) => useColumn.setState({ tab });

/** Shows the history: on top of the column, opened when it is folded, or on a phone in the sheet of the layers. */
export function showHistory() {
  showTab('history');
  useColumn.setState(
    windowLayout() === 'phone' ? { stack: true } : { forLayer: true },
  );
}

/** A tool in hand that has something to set, shown in place of the values. */
export const toolWithOptions = (id: string): HeldTool | null => {
  const tool = toolOf(id);
  return tool?.kind === 'held' && tool.Options ? tool : null;
};

/** Whether the column shows, for the window and the tool in hand. */
export const columnShown = (
  state: Pick<ColumnState, 'folded' | 'foldedNarrow' | 'forLayer' | 'shutOn'>,
  narrow: boolean,
  held: string,
) =>
  !(narrow ? state.foldedNarrow : state.folded) ||
  state.forLayer ||
  (!!toolWithOptions(held) && state.shutOn !== held);

/**
 * Whether a phone's sheet is up: as it was opened, or for a tool whose
 * options take more than the row under the photo. One whose options are
 * that row has the sheet out of its way, until the rest of them are asked
 * for.
 */
export const sheetShown = (
  state: Pick<ColumnState, 'sheet' | 'options'>,
  held: string,
) => {
  const tool = toolWithOptions(held);
  if (!tool) return state.sheet;
  return !tool.Row || state.options === tool.group;
};

export const openSheet = () => useColumn.setState({ sheet: true });

/** All the options of the tool in hand, in the phone's sheet. */
export function openOptions(photoId: string) {
  const tool = toolWithOptions(heldTool(photoId));
  if (tool) useColumn.setState({ options: tool.group, works: false });
}

/** What can be done with the selection, in the phone's sheet while a tool that selects is in hand. */
export function openWorks(photoId: string) {
  const tool = toolWithOptions(heldTool(photoId));
  if (tool) useColumn.setState({ options: tool.group, works: true });
}

/**
 * The phone's sheet goes. A tool whose options are all in it is put down,
 * what it did kept; one with a row is in hand there still. A list that
 * stood where the values are goes back to them.
 */
export function closeSheet(photoId: string) {
  const tool = toolWithOptions(heldTool(photoId));
  if (tool?.Row) {
    useColumn.setState({ options: null });
    return;
  }
  if (tool) putDown(photoId);
  useColumn.setState({ sheet: !!tool?.inValues });
}

/** Folds the column, or opens it: ⌘., or its button on the top bar; a phone's sheet the same. */
export function toggleColumn(photoId: string) {
  const held = heldTool(photoId);
  const layout = windowLayout();
  if (layout === 'phone') {
    if (sheetShown(useColumn.getState(), held)) closeSheet(photoId);
    else if (toolWithOptions(held)) openOptions(photoId);
    else openSheet();
    return;
  }
  const narrow = startsFolded(layout, window.innerWidth);
  const shown = columnShown(useColumn.getState(), narrow, held);
  useColumn.setState({ forLayer: false, shutOn: shown ? held : null });
  keep(narrow ? { foldedNarrow: shown } : { folded: shown });
}

/** A layer was added: what it can be set to shows, folded or not. */
export const showColumnForLayer = () =>
  windowLayout() === 'phone'
    ? openSheet()
    : useColumn.setState({ forLayer: true });

/** What can be done with the selection shows, folded or not: in the column, or in a phone's sheet. */
export function showWorks(photoId: string) {
  if (windowLayout() === 'phone' && toolWithOptions(heldTool(photoId))) {
    openWorks(photoId);
  } else showColumnForLayer();
}

/**
 * Another tool is in hand: folded on the last one no longer counts, and a
 * phone's sheet, up for the values, has gone for its options.
 */
export function toolChanged(held: string) {
  const { shutOn, sheet, options } = useColumn.getState();
  const tool = toolWithOptions(held);
  if (shutOn && shutOn !== held) useColumn.setState({ shutOn: null });
  // A list that stands in their place leaves it up: they come back there.
  if (sheet && tool && !tool.inValues) useColumn.setState({ sheet: false });
  // Another tool of the same group: its own options are up there now.
  if (options && options !== tool?.group) useColumn.setState({ options: null });
}
