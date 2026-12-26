import { groupChain, isGrayedOut, isThingStep } from '@photo/doc';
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
import { stepName } from '@photo/engine-tools';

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
  /** Why it, or what is on it, couldn't be drawn (as the engine says it), each once: that isn't in the picture. */
  failed?: string[];
  /** It isn't drawn, though it isn't hidden: the photo's Black & white left it no color. */
  grayed?: boolean;
  /** How many layers it is in: a layer in a layer is listed under it. */
  depth: number;
};

const selectionKey = (selection: Selection) =>
  selection.kind === 'step'
    ? selection.stepId
    : selection.kind === 'group'
      ? selection.groupId
      : selection.kind;

const failedAs = (why: ReadonlySet<string> | undefined) =>
  why ? { failed: [...why] } : {};

/**
 * The photo's layers, newest on top and the photo at the bottom: a layer
 * (board) or a recipe is one row, a tool on its own is one row, and each
 * layer in a layer a row under it. Canvas and export settings are no
 * layers and are left out, but for what is on the photo's side.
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
  // How many things are on each layer, and what else is: with one thing, it
  // corrects that (`onlyThingOn`, for all of them at once).
  const things = new Map<string, number>();
  const others = new Set<string>();
  /** Layers with more in them than things and what corrects them. */
  const mixed = new Set<string>();
  for (const { id, parent, adjusts, passThrough } of Object.values(
    photo.groups,
  )) {
    if (parent && !adjusts) mixed.add(parent);
    if (adjusts || passThrough) mixed.add(id);
  }
  photo.steps.forEach((step, index) => {
    if (step.id === current) selectedOn = step.groupId;
    if (step.toolId === BOARD_TOOL && step.groupId && !owns.has(step.groupId)) {
      owns.set(step.groupId, step.id);
    } else if (step.groupId && step.toolId !== BOARD_TOOL) {
      if (isThingStep(step)) {
        things.set(step.groupId, (things.get(step.groupId) ?? 0) + 1);
      } else others.add(step.id);
    }
    for (const id of groupChain(photo.groups, step.groupId)) {
      const span = spans.get(id);
      if (!span) spans.set(id, { start: index, end: index });
      else if (span.end === index - 1) span.end = index;
    }
  });
  // What the last run couldn't draw: by the step alone, by the layer it is
  // on, and by every group around it (one listed as a single row).
  const failed = new Map<string, Set<string>>();
  const failedWithin = new Map<string, Set<string>>();
  const say = (in_: typeof failed, id: string, why: string) =>
    in_.set(id, (in_.get(id) ?? new Set()).add(why));
  for (const { stepId, layerId, why } of undrawnOf(photo, failureIn(results))) {
    say(failed, layerId, why);
    // On its own, a step is in no group.
    if (layerId === stepId) continue;
    for (const id of groupChain(photo.groups, layerId)) {
      say(failedWithin, id, why);
    }
  }
  /** Whether a step corrects the only thing on a layer. */
  const corrects = (groupId: string, stepId: string) =>
    others.has(stepId) && things.get(groupId) === 1 && !mixed.has(groupId);
  /** Rows bottom first, from steps `[from, to)` seen from layer `within`. */
  const rowsOf = (
    from: number,
    to: number,
    within: string | undefined,
    depth: number,
  ): StackRow[] =>
    stepRows(photo, from, to, within).flatMap((row): StackRow[] => {
      if (row.kind === 'step') {
        const { step, index } = row;
        // In a layer, what is on it is the layer's row, but for what
        // corrects the one thing there: it is picked again by its own.
        if (within && !corrects(within, step.id)) return [];
        return [
          {
            key: step.id,
            name: stepName(step) ?? msg('Layer'),
            thumbUrl: thumbOf(row),
            select: { kind: 'step', stepId: step.id },
            selected: current === step.id,
            hide: { enabled: step.enabled, index },
            lock: { locked: !!step.locked, target: { stepId: step.id } },
            ...failedAs(failed.get(step.id)),
            ...(step.enabled && isGrayedOut(photo, step)
              ? { grayed: true }
              : {}),
            depth,
          },
        ];
      }
      const { group } = row;
      // A layer is listed once, where it starts.
      const span = spans.get(group.id);
      if (span?.start !== row.start) return [];
      const own = group.board ? owns.get(group.id) : undefined;
      const inside = selectedOn === group.id && !corrects(group.id, current);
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
  const { canvas, layer } = zoneSpans(photo);
  // Under the layers, right over the photo: its lens's corrections, which
  // are drawn before its crops but are picked, hidden and taken away here.
  const side = new Set(
    photo.steps
      .slice(...canvas)
      .flatMap(({ id, photoSide }) => (photoSide ? [id] : [])),
  );
  const rows = [
    ...rowsOf(...canvas, undefined, 0).filter(({ key }) => side.has(key)),
    ...rowsOf(...layer, undefined, 0),
  ];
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
