import {
  BOARD_TOOL,
  groupSpan,
  msg,
  type Photo,
  type PhotoResults,
  rowThumbUrl,
  type Selection,
  stepRows,
  zoneSpans,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';

/** One row of the layer stack, as people see their layers. */
export type StackRow = {
  key: string;
  /** In English (a tool's or a layer's name), said where it is drawn. */
  name: string;
  thumbUrl: string;
  /** What choosing it selects. */
  select: Selection;
  /** Whether that selection is the photo's, or inside it. */
  selected: boolean;
  /** Undefined for the photo, which can't be hidden or locked. */
  hide?: { enabled: boolean; groupId?: string; index?: number };
  lock?: { locked: boolean; target: { stepId: string } | { groupId: string } };
  /** How many layers it is in: a layer in a layer is listed under it. */
  depth: number;
};

const selectionKey = (selection: Selection) =>
  selection.kind === 'step'
    ? selection.stepId
    : selection.kind === 'group'
      ? selection.groupId
      : selection.kind;

/**
 * The photo's layers, newest on top and the photo at the bottom: a layer
 * (board) or a recipe is one row, a tool on its own is one row, and each
 * layer in a layer a row under it. Canvas and export settings are no
 * layers and are left out.
 */
export function stackRows(
  photo: Photo,
  results: PhotoResults | undefined,
): StackRow[] {
  const current = selectionKey(photo.selection);
  /** Rows bottom first, from steps `[from, to)` seen from layer `within`. */
  const rowsOf = (
    from: number,
    to: number,
    within: string | undefined,
    depth: number,
  ): StackRow[] =>
    stepRows(photo, from, to, within).flatMap((row): StackRow[] => {
      if (row.kind === 'step') {
        // In a layer, what is on it is the layer's row.
        if (within) return [];
        const { step, index } = row;
        return [
          {
            key: step.id,
            name: getTool(step.toolId)?.name ?? msg('Layer'),
            thumbUrl: rowThumbUrl(photo, results, row),
            select: { kind: 'step', stepId: step.id },
            selected: current === step.id,
            hide: { enabled: step.enabled, index },
            lock: { locked: !!step.locked, target: { stepId: step.id } },
            depth,
          },
        ];
      }
      const { group } = row;
      // A layer is listed once, where it starts.
      const span = groupSpan(photo, group.id);
      if (span?.start !== row.start) return [];
      const own = group.board
        ? photo.steps.find(
            (step) => step.groupId === group.id && step.toolId === BOARD_TOOL,
          )
        : undefined;
      const inside = photo.steps.some(
        (step) => step.id === current && step.groupId === group.id,
      );
      // The layers in it, under it (bottom first, so before it).
      const inner = own
        ? rowsOf(span.start + 1, span.end + 1, group.id, depth + 1)
        : [];
      return [
        ...inner,
        {
          key: group.id,
          name: group.name,
          thumbUrl: rowThumbUrl(photo, results, row),
          select: own
            ? { kind: 'step', stepId: own.id }
            : { kind: 'group', groupId: group.id },
          selected: current === group.id || inside,
          hide: { enabled: group.enabled, groupId: group.id },
          lock: { locked: !!group.locked, target: { groupId: group.id } },
          depth,
        },
      ];
    });
  const rows = rowsOf(...zoneSpans(photo).layer, undefined, 0);
  return [
    ...rows.reverse(),
    {
      key: 'source',
      name: msg('Photo'),
      thumbUrl: photo.source.thumbUrl,
      select: { kind: 'source' },
      selected: current === 'source',
      depth: 0,
    },
  ];
}
