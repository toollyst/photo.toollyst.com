import type { PhotoDocument, Step, StepGroup } from '../document';
import { isOwnTool, maskOf, ownEnd } from '../photo/own';
import { BOARD_TOOL, groupChain, zoneSpans } from '../read';
import { isRetouchStep } from '../retouch/retouch';
import { isThingStep } from './thing-step';

/*
 * The layers as people see them listed: each layer with what is in it, and
 * what comes in runs (the photo's own settings, retouching, the steps of a
 * blend) gathered under one. Reading only: the list on screen, dragging in
 * it (`layer-moves.ts`) and an agent's `move` go by the same.
 */

type Layers = Pick<PhotoDocument, 'steps' | 'groups'> &
  Partial<Pick<PhotoDocument, 'layout'>>;

/** What a run of layers is listed as one for. */
export type Gathers = 'photo' | 'retouch' | 'blend';

export type LayerNode = {
  /** A layer's group id, a step's id; a gathering's own, by which it is. */
  id: string;
  /**
   * What selecting it selects: the thing or correction, or a layer's own
   * step. None for a gathering, nor for a group that is no layer.
   */
  step?: Step;
  group?: StepGroup;
  gathers?: Gathers;
  /** Its first and last step, what is in it with it. */
  start: number;
  end: number;
  /**
   * The only thing on its layer, which stands for it: what corrects that
   * alone is in it, the thing itself isn't.
   */
  thing?: Step;
  /** What is in it, the lowest first. */
  inside: LayerNode[];
};

/** A run this long is listed as one: a single one is its own best name. */
const RUN = 2;

/** The photo's own setting, as its develop panel has it (its Camera RAW and lens on its side too); a filter laid over it is a layer. */
const isOfPhoto = (step: Step, index: number, end: number) =>
  step.photoSide === true ||
  (index < end && !step.groupId && !maskOf(step) && isOwnTool(step.toolId));

/**
 * The photo's layers, the lowest first: one node each, what is in it inside
 * it. A layer with only one thing on it is that thing, and what corrects it
 * alone is in it; one with more on it has each of them in it. In one pass
 * over the steps, so thousands of layers read at once.
 */
export function layerTree(photo: Layers): LayerNode[] {
  const { steps, groups } = photo;
  const { canvas, layer } = zoneSpans({ steps });
  const own = ownEnd(photo);
  const chains = new Map<string | undefined, string[]>();
  /** The groups a step is in, the outermost first. */
  const chainOf = (id: string | undefined) => {
    const known = chains.get(id);
    if (known) return known;
    const chain = groupChain(groups, id).reverse();
    chains.set(id, chain);
    return chain;
  };
  const blends = new Map(
    (photo.layout?.blends ?? []).flatMap(({ id, steps: made }) =>
      made.map((step) => [step, id] as const),
    ),
  );
  const root: LayerNode[] = [];
  /** The layers being filled, the outermost first. */
  const open: LayerNode[] = [];
  /** What each node is a run of, for gathering. */
  const runs = new Map<LayerNode, string>();
  const close = (to: number) => {
    while (open.length > to) {
      const node = open.pop() as LayerNode;
      standFor(node);
      node.inside = gathered(node.inside, runs, node.id);
    }
  };
  for (let index = 0; index < layer[1]; index++) {
    const step = steps[index];
    if (index < canvas[1] && !step.photoSide) continue;
    const chain = chainOf(step.groupId);
    let kept = 0;
    while (
      kept < open.length &&
      kept < chain.length &&
      open[kept].id === chain[kept]
    ) {
      kept++;
    }
    close(kept);
    for (const id of chain.slice(kept)) {
      const node: LayerNode = {
        id,
        group: groups[id],
        start: index,
        end: index,
        inside: [],
      };
      (open.at(-1)?.inside ?? root).push(node);
      open.push(node);
    }
    for (const node of open) node.end = index;
    const on = open.at(-1);
    if (on && step.toolId === BOARD_TOOL) {
      on.step ??= step;
      continue;
    }
    // A group that is no layer is one row: what it was made of is its own.
    if (on && !on.group?.board) continue;
    const node: LayerNode = {
      id: step.id,
      step,
      start: index,
      end: index,
      inside: [],
    };
    const run = isOfPhoto(step, index, own)
      ? 'photo'
      : isRetouchStep(step)
        ? 'retouch'
        : blends.has(step.id)
          ? `blend ${blends.get(step.id)}`
          : undefined;
    if (run) runs.set(node, run);
    (on?.inside ?? root).push(node);
  }
  close(0);
  return gathered(root, runs);
}

/** Whether a node changes what is under it on its layer, and draws nothing of its own. */
const corrects = ({ step, group }: LayerNode) =>
  group ? group.adjusts === true : !!step && !isThingStep(step);

/** A layer with only one thing on it stands for that thing (`onlyThingOn`, of a whole tree at once). */
function standFor(node: LayerNode) {
  const { group, inside } = node;
  if (!group?.board) return;
  if (inside.length === 1 && !inside[0].group) {
    node.thing = inside[0].step;
    node.inside = [];
    return;
  }
  if (group.adjusts || group.passThrough) return;
  const things = inside.filter((each) => !corrects(each));
  if (things.length !== 1 || things[0].group) return;
  node.thing = things[0].step;
  node.inside = inside.filter((each) => each !== things[0]);
}

/** Runs of what belongs together, each as one node with them inside. */
function gathered(
  nodes: LayerNode[],
  runs: ReadonlyMap<LayerNode, string>,
  within = '',
): LayerNode[] {
  const out: LayerNode[] = [];
  /** How many of each there are: which one it is stays as things go in it. */
  const counts = new Map<string, number>();
  for (let from = 0; from < nodes.length; ) {
    const run = runs.get(nodes[from]);
    let to = from + 1;
    while (run && to < nodes.length && runs.get(nodes[to]) === run) to++;
    if (!run || to - from < RUN) out.push(...nodes.slice(from, to));
    else {
      const inside = nodes.slice(from, to);
      const [gathers] = run.split(' ') as [Gathers];
      const count = counts.get(run) ?? 0;
      counts.set(run, count + 1);
      out.push({
        id: `${run}:${within}:${count}`,
        gathers,
        start: inside[0].start,
        end: inside.at(-1)?.end ?? inside[0].end,
        inside,
      });
    }
    from = to;
  }
  return out;
}

/** A node by the id of a step or a layer: the one listed for it, and what it is in, the outermost first. */
export function nodePath(tree: LayerNode[], id: string): LayerNode[] {
  for (const node of tree) {
    if (node.id === id || node.step?.id === id || node.thing?.id === id) {
      return [node];
    }
    const found = nodePath(node.inside, id);
    if (found.length) return [node, ...found];
  }
  return [];
}

/** Whether the list shows what is in it until it is folded: a layer is open, a gathering is not. */
export const startsOpen = ({ gathers, group }: LayerNode) =>
  !gathers && !group?.folded;

/** Groups with each layer folded, or not, as `folded` says of its id. */
export function withFolds(
  groups: PhotoDocument['groups'],
  folded: (id: string) => boolean | undefined,
): PhotoDocument['groups'] {
  let changed = false;
  const next = Object.fromEntries(
    Object.entries(groups).map(([id, group]) => {
      const now = folded(id);
      if (now === undefined || now === !!group.folded) return [id, group];
      changed = true;
      const { folded: _, ...rest } = group;
      return [id, now ? { ...rest, folded: true as const } : rest];
    }),
  );
  return changed ? next : groups;
}
