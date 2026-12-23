import { groupChain } from '@photo/doc';
import {
  BOARD_TOOL,
  failureIn,
  msg,
  type Photo,
  type PhotoResults,
  rowThumbs,
  type Selection,
  stepRows,
  undrawnOf,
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
  /** Why it couldn't be drawn (as the engine says it): it isn't in the picture. */
  failed?: string;
  /** How many layers it is in: a layer in a layer is listed under it. */
  depth: number;
};

const selectionKey = (selection: Selection) =>
  selection.kind === 'step'
    ? selection.stepId
    : selection.kind === 'group'
      ? selection.groupId
      : selection.kind;

const failedAs = (why: string | undefined) => (why ? { failed: why } : {});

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
  const thumbOf = rowThumbs(photo, results);
  // In one pass over the steps, so thousands of layers list in linear time:
  // where each layer starts and ends (`groupSpan`), its own step, and the
  // layer the selected step is on.
  const spans = new Map<string, { start: number; end: number }>();
  const owns = new Map<string, string>();
  let selectedOn: string | undefined;
  photo.steps.forEach((step, index) => {
    if (step.id === current) selectedOn = step.groupId;
    if (step.toolId === BOARD_TOOL && step.groupId && !owns.has(step.groupId)) {
      owns.set(step.groupId, step.id);
    }
    for (const id of groupChain(photo.groups, step.groupId)) {
      const span = spans.get(id);
      if (!span) spans.set(id, { start: index, end: index });
      else if (span.end === index - 1) span.end = index;
    }
  });
  // What the last run couldn't draw: by the step alone, by the layer it is
  // on, and by every group around it (one listed as a single row).
  const failed = new Map<string, string>();
  const failedWithin = new Map<string, string>();
  const stepOf = new Map<string, string | undefined>();
  const undrawn = undrawnOf(photo, failureIn(results));
  if (undrawn.length) {
    for (const step of photo.steps) stepOf.set(step.id, step.groupId);
  }
  for (const { stepId, why } of undrawn) {
    const on = stepOf.get(stepId);
    if (!failed.has(on ?? stepId)) failed.set(on ?? stepId, why);
    for (const id of groupChain(photo.groups, on)) {
      if (!failedWithin.has(id)) failedWithin.set(id, why);
    }
  }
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
            thumbUrl: thumbOf(row),
            select: { kind: 'step', stepId: step.id },
            selected: current === step.id,
            hide: { enabled: step.enabled, index },
            lock: { locked: !!step.locked, target: { stepId: step.id } },
            ...failedAs(failed.get(step.id)),
            depth,
          },
        ];
      }
      const { group } = row;
      // A layer is listed once, where it starts.
      const span = spans.get(group.id);
      if (span?.start !== row.start) return [];
      const own = group.board ? owns.get(group.id) : undefined;
      const inside = selectedOn === group.id;
      // The layers in it, under it (bottom first, so before it).
      const inner = own
        ? rowsOf(span.start + 1, span.end + 1, group.id, depth + 1)
        : [];
      return [
        ...inner,
        {
          key: group.id,
          name: group.name,
          thumbUrl: thumbOf(row),
          select: own
            ? { kind: 'step', stepId: own }
            : { kind: 'group', groupId: group.id },
          selected: current === group.id || inside,
          hide: { enabled: group.enabled, groupId: group.id },
          lock: { locked: !!group.locked, target: { groupId: group.id } },
          // A layer in it says its own, on its own row.
          ...failedAs((own ? failed : failedWithin).get(group.id)),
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
