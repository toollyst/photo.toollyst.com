import { heldTool, toolOf } from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/** The column's narrowest and widest, in px. */
export const COLUMN = { min: 280, max: 480 } as const;
/** The room its layers take at the least, and until they are given more. */
export const LAYERS = { min: 44, usual: 176 } as const;
/** What the photo keeps of a small window, with the room beside it. */
const PHOTO_ROOM = 300 + 48;

/** What is kept on this device. */
type Kept = {
  /** As dragged; null: the window's own. */
  width: number | null;
  /** How tall the layers are. */
  layers: number;
  folded: boolean;
  /** The same in a window under 800 px, where it starts folded. */
  foldedNarrow: boolean;
};

type ColumnState = Kept & {
  /** Opened for a layer just added, until the person folds it. */
  forLayer: boolean;
  /** The tool it was folded on: its options don't open it again. */
  shutOn: string | null;
};

const KEY = 'toollyst:column';
const FRESH: Kept = {
  width: null,
  layers: LAYERS.usual,
  folded: false,
  foldedNarrow: true,
};

function kept(): Kept {
  try {
    const read = JSON.parse(settings().get(KEY) ?? '{}') as Partial<Kept>;
    return {
      width: typeof read.width === 'number' ? read.width : FRESH.width,
      layers: typeof read.layers === 'number' ? read.layers : FRESH.layers,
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
  forLayer: false,
  shutOn: null,
}));

/** Changes what is kept, and keeps it. */
function keep(change: Partial<Kept>) {
  useColumn.setState(change);
  const { width, layers, folded, foldedNarrow } = useColumn.getState();
  try {
    settings().set(
      KEY,
      JSON.stringify({ width, layers, folded, foldedNarrow }),
    );
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Under this, the window starts with the column folded. */
const NARROW = 800;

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

export const setLayersHeight = (height: number) =>
  keep({ layers: Math.max(LAYERS.min, Math.round(height)) });

/** Whether a tool has something to set: the column opens for it. */
const hasOptions = (id: string) => {
  const tool = toolOf(id);
  return tool?.kind === 'held' && !!tool.Options;
};

/** Whether the column shows, for the window and the tool in hand. */
export const columnShown = (
  state: Pick<ColumnState, 'folded' | 'foldedNarrow' | 'forLayer' | 'shutOn'>,
  windowWidth: number,
  held: string,
) =>
  !(windowWidth < NARROW ? state.foldedNarrow : state.folded) ||
  state.forLayer ||
  (hasOptions(held) && state.shutOn !== held);

/** Folds the column, or opens it: ⌘., or its button on the top bar. */
export function toggleColumn(photoId: string) {
  const held = heldTool(photoId);
  const shown = columnShown(useColumn.getState(), window.innerWidth, held);
  useColumn.setState({ forLayer: false, shutOn: shown ? held : null });
  keep(
    window.innerWidth < NARROW ? { foldedNarrow: shown } : { folded: shown },
  );
}

/** A layer was added: what it can be set to shows, folded or not. */
export const showColumnForLayer = () => useColumn.setState({ forLayer: true });

/** Another tool is in hand: folded on the last one no longer counts. */
export const forgetShut = (held: string) => {
  const { shutOn } = useColumn.getState();
  if (shutOn && shutOn !== held) useColumn.setState({ shutOn: null });
};
