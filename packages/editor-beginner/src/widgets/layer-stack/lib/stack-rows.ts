import {
  groupChain,
  type Hold,
  hasEffects,
  isGrayedOut,
  keepIndex,
  type LayerMark,
  type LayerMix,
  type LayerNode,
  layerTree,
  mixOfNode,
  type Step,
  startsOpen,
} from '@photo/doc';
import {
  failureIn,
  type ListedLayer,
  msg,
  type Photo,
  type PhotoResults,
  rowThumbs,
  type Selection,
  undrawnOf,
} from '@photo/editor';
import { stepName } from '@photo/engine-tools';

import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';

/** One row of the layer stack, as people see their layers. */
export type StackRow = {
  key: string;
  /** In English (a tool's or a layer's name), said where it is drawn. */
  name: string;
  thumbUrl: string;
  /** What choosing it selects; none for a run of layers listed as one. */
  select?: Selection;
  /** The steps or layers it stands for: a run's are all of them. */
  ids: string[];
  /** Whether that selection is the photo's, or inside it. */
  selected: boolean;
  /** Undefined for the photo, which can't be hidden or locked. */
  shown?: boolean;
  locked?: boolean;
  /** What of it is locked alone. */
  holds?: readonly Hold[];
  /** It goes with others. */
  linked?: boolean;
  /** Why it, or what is on it, couldn't be drawn (as the engine says it), each once: that isn't in the picture. */
  failed?: string[];
  /** It isn't drawn, though it isn't hidden: the photo's Black & white left it no color. */
  grayed?: boolean;
  /** How it is laid, where that isn't plainly. */
  mix?: LayerMix;
  mark?: LayerMark;
  /** The one color it is about (a Point color). */
  color?: string;
  /** How many layers it is in: a layer in a layer is listed under it. */
  depth: number;
  /** What is in it, and whether that is listed under it. */
  open?: boolean;
  inside: number;
  node?: LayerNode;
  /** It has a mask, or can be one's: asked of it only then, for thousands of rows. */
  masked: boolean;
  /** It has effects, hidden or not. */
  styled: boolean;
  /** It may be for one layer only: it corrects the thing it is listed under, or shows inside another. */
  only: boolean;
};

/** Kinds with a mask of their own making. */
const isCutout = (step: Step | undefined) =>
  step?.toolId === PHOTO_LAYERS.cutout;

const hasMask = (step: Step | undefined) =>
  (step?.values.mask ?? 'none') !== 'none';

const RUNS = {
  photo: msg('Photo adjustments'),
  retouch: msg('Retouching'),
  blend: msg('Blend steps'),
} as const;

/** What selecting a node of the list selects. */
export const nodeSelection = ({
  step,
  group,
  gathers,
}: LayerNode): Selection | undefined =>
  gathers
    ? undefined
    : step
      ? { kind: 'step', stepId: step.id }
      : group && { kind: 'group', groupId: group.id };

const idsOf = (node: LayerNode): string[] =>
  node.gathers ? node.inside.flatMap(idsOf) : [node.step?.id ?? node.id];

const nameOf = ({ gathers, group, step }: LayerNode): string =>
  gathers
    ? RUNS[gathers]
    : group?.name || (step && stepName(step)) || msg('Layer');

/** What is selected, as rows are asked about: the ids of what is picked together, else of the one. */
export function selectedIds(
  { selection }: Pick<Photo, 'selection'>,
  picked: readonly string[] | null,
): ReadonlySet<string> {
  if (picked) return new Set(picked);
  return new Set([
    selection.kind === 'step'
      ? selection.stepId
      : selection.kind === 'group'
        ? selection.groupId
        : selection.kind,
  ]);
}

/** Whether a node is what is selected, as itself or as the only thing on it. */
export const isSelected = (
  { id, step, thing }: LayerNode,
  ids: ReadonlySet<string>,
) => ids.has(id) || ids.has(step?.id ?? '') || ids.has(thing?.id ?? '');

/** Why each step and layer isn't in the picture: by it, and by every layer it is in. */
function failures(photo: Photo, results: PhotoResults | undefined) {
  const on = new Map<string, Set<string>>();
  const within = new Map<string, Set<string>>();
  const say = (to: typeof on, id: string, why: string) =>
    to.set(id, (to.get(id) ?? new Set()).add(why));
  for (const { stepId, layerId, why } of undrawnOf(photo, failureIn(results))) {
    say(on, stepId, why);
    say(on, layerId, why);
    if (layerId === stepId) continue;
    for (const id of groupChain(photo.groups, layerId)) say(within, id, why);
  }
  return { on, within };
}

/**
 * What a row says, worked out only for those that are seen: a list of
 * thousands of layers asks for a few dozen.
 */
export function rowsOf(
  photo: Photo,
  results: PhotoResults | undefined,
  picked: readonly string[] | null,
): (listed: ListedLayer) => StackRow {
  // Its rows ask the same of it again and again.
  keepIndex(photo);
  const ids = selectedIds(photo, picked);
  const thumbOf = rowThumbs(photo, results);
  const failed = failures(photo, results);
  const whyNot = (node: LayerNode, open: boolean | undefined) => {
    const { id, step, group, inside } = node;
    const why = new Set<string>();
    const add = (more: ReadonlySet<string> | undefined) => {
      for (const each of more ?? []) why.add(each);
    };
    // What is listed under it says its own there.
    if (node.thing || !inside.length) add(failed.on.get(id));
    if (step && !group) add(failed.on.get(step.id));
    if (group && !open) add(failed.within.get(id));
    if (node.gathers && !open) {
      for (const each of inside) add(failed.on.get(each.id));
    }
    return why.size ? [...why] : undefined;
  };
  return ({ node, depth, open, on }) => {
    const { step, thing, group, gathers, inside } = node;
    const masked = hasMask(step) || hasMask(thing);
    const whose = group ?? step;
    const mix = gathers ? null : mixOfNode(node);
    const plain = !mix || (mix.opacity === 100 && mix.blend === 'source-over');
    const why = whyNot(node, open);
    const mark = gathers ? undefined : whose?.mark;
    const color =
      step?.toolId === 'layer:point-color' ? step.values.color : undefined;
    const steps = inside.flatMap((each) => each.step ?? []);
    return {
      key: node.id,
      name: nameOf(node),
      thumbUrl: thumbOf(
        step && !group
          ? { kind: 'step', step, index: node.start }
          : { kind: 'group', end: node.end },
      ),
      select: nodeSelection(node),
      ids: idsOf(node),
      selected: gathers ? false : isSelected(node, ids),
      shown: gathers
        ? steps.some(({ enabled }) => enabled)
        : whose?.enabled !== false,
      locked: gathers ? steps.every((each) => each.locked) : !!whose?.locked,
      ...(!gathers && whose?.holds?.length ? { holds: whose.holds } : {}),
      ...(!gathers && whose?.tie ? { linked: true } : {}),
      ...(why ? { failed: why } : {}),
      ...(step && !group && step.enabled && isGrayedOut(photo, step)
        ? { grayed: true }
        : {}),
      ...(plain ? {} : { mix }),
      ...(mark ? { mark } : {}),
      ...(typeof color === 'string' ? { color } : {}),
      depth,
      open,
      inside: inside.length,
      node,
      masked: masked || isCutout(step),
      styled: !gathers && !!step && hasEffects(step),
      only: !gathers && (masked || !!on?.thing),
    };
  };
}

/** The photo itself, under all of its layers. */
export const photoRow = (
  photo: Photo,
  picked: readonly string[] | null,
): StackRow => ({
  key: 'source',
  name: msg('Photo'),
  thumbUrl: photo.source.thumbUrl,
  select: { kind: 'source' },
  ids: [],
  selected: !picked && photo.selection.kind === 'source',
  depth: 0,
  inside: 0,
  masked: false,
  styled: false,
  only: false,
});

/** Every layer of the photo, folded or not, and the photo last. */
export function stackRows(
  photo: Photo,
  results: PhotoResults | undefined,
): StackRow[] {
  const all: ListedLayer[] = [];
  const walk = (nodes: LayerNode[], depth: number) => {
    for (const node of nodes.toReversed()) {
      all.push({ node, depth, open: startsOpen(node) });
      walk(node.inside, depth + 1);
    }
  };
  walk(layerTree(photo), 0);
  return [...all.map(rowsOf(photo, results, null)), photoRow(photo, null)];
}
