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
};

const selectionKey = (selection: Selection) =>
  selection.kind === 'step'
    ? selection.stepId
    : selection.kind === 'group'
      ? selection.groupId
      : selection.kind;

/**
 * The photo's layers, newest on top and the photo at the bottom: a layer
 * (board) or a recipe is one row, a tool on its own is one row. Canvas and
 * export settings are no layers and are left out.
 */
export function stackRows(
  photo: Photo,
  results: PhotoResults | undefined,
): StackRow[] {
  const current = selectionKey(photo.selection);
  const rows: StackRow[] = stepRows(photo, ...zoneSpans(photo).layer).flatMap(
    (row): StackRow[] => {
      if (row.kind === 'step') {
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
          },
        ];
      }
      const { group } = row;
      // A recipe whose layers are elsewhere is listed where they are.
      if (groupSpan(photo, group.id)?.start !== row.start) return [];
      const own = group.board
        ? photo.steps.find(
            (step) => step.groupId === group.id && step.toolId === BOARD_TOOL,
          )
        : undefined;
      const inside = photo.steps.some(
        (step) =>
          step.id === current &&
          (step.groupId === group.id ||
            photo.groups[step.groupId ?? '']?.parentId === group.id),
      );
      return [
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
        },
      ];
    },
  );
  return [
    ...rows.reverse(),
    {
      key: 'source',
      name: msg('Photo'),
      thumbUrl: photo.source.thumbUrl,
      select: { kind: 'source' },
      selected: current === 'source',
    },
  ];
}
