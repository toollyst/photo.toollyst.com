import type { LayerMark, LayerNode } from '@photo/doc';
import { mixOfNode } from '@photo/doc';
import { type ListedLayer, msg, type Translate } from '@photo/editor';
import { isStyled, layerIs, layerKindOf } from '@photo/engine';
import { stepName } from '@photo/engine-tools';
import { create } from 'zustand';

/*
 * Finding layers in the list: by their names, what they are, the color they
 * are marked with and how they stand. What is found is listed without what
 * it is in, whether that is folded or not.
 */

export const KINDS = {
  text: msg('Text'),
  shape: msg('Shapes'),
  picture: msg('Pictures'),
  fill: msg('Fills'),
  adjust: msg('Adjustments'),
  retouch: msg('Retouching'),
  group: msg('Groups'),
} as const;
export type FoundKind = keyof typeof KINDS;

export const STATES = {
  hidden: msg('Hidden'),
  locked: msg('Locked'),
  masked: msg('With a mask'),
  styled: msg('With effects'),
  mixed: msg('Blended'),
} as const;
export type FoundState = keyof typeof STATES;

type Asked = {
  /** Whether it is being looked for at all. */
  open: boolean;
  text: string;
  kinds: readonly FoundKind[];
  marks: readonly LayerMark[];
  states: readonly FoundState[];
};
const NOTHING: Asked = {
  open: false,
  text: '',
  kinds: [],
  marks: [],
  states: [],
};

export const useFinding = create<Asked>(() => NOTHING);
export const openFinding = () => useFinding.setState({ open: true });
export const leaveFinding = () => useFinding.setState(NOTHING);

/** Whether anything is asked for, so not all layers are listed. */
export const asksFor = ({ open, text, kinds, marks, states }: Asked) =>
  open &&
  (!!text.trim() || !!kinds.length || !!marks.length || !!states.length);

const SHAPES = new Set(['shape', 'path', 'line', 'live-paint', 'graph']);
const FILLS = new Set(['fill', 'gradient', 'pattern', 'gradient-mesh']);

/** What a layer is, as it is looked for: a layer of several things is a group. */
export function kindOf({ step, thing, group }: LayerNode): FoundKind {
  if (group && !thing) return group.adjusts ? 'adjust' : 'group';
  const kind = layerKindOf((thing ?? step)?.toolId ?? '') ?? '';
  if (kind === 'text') return 'text';
  if (SHAPES.has(kind)) return 'shape';
  if (layerIs(kind, 'picture')) return 'picture';
  if (FILLS.has(kind)) return 'fill';
  if (layerIs(kind, 'retouch')) return 'retouch';
  return layerIs(kind, 'content') ? 'picture' : 'adjust';
}

function isIn(node: LayerNode, state: FoundState): boolean {
  const { step, thing, group } = node;
  const whose = group ?? step;
  switch (state) {
    case 'hidden':
      return whose?.enabled === false;
    case 'locked':
      return !!whose?.locked || !!whose?.holds?.length;
    case 'masked':
      return [step, thing].some(
        (each) => (each?.values.mask ?? 'none') !== 'none',
      );
    case 'styled':
      return [step, thing].some((each) => each && isStyled(each.values));
    case 'mixed': {
      const mix = mixOfNode(node);
      return !!mix && (mix.opacity !== 100 || mix.blend !== 'source-over');
    }
  }
}

/** The layers that are what is asked for, the highest first: every one of them listed, folded or not. */
export function foundLayers(
  tree: readonly LayerNode[],
  { text, kinds, marks, states }: Asked,
  t: Translate,
): ListedLayer[] {
  const words = text.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const found: ListedLayer[] = [];
  const isFound = (node: LayerNode) => {
    const { step, thing, group } = node;
    const mark = (group ?? step)?.mark;
    if (kinds.length && !kinds.includes(kindOf(node))) return false;
    if (marks.length && !(mark && marks.includes(mark))) return false;
    if (!states.every((state) => isIn(node, state))) return false;
    if (!words.length) return true;
    // By what it is called, what it is, and the words of a text.
    const own = thing ?? step;
    const said = [
      group?.name,
      own && stepName(own),
      own && stepName({ ...own, name: undefined }),
      typeof own?.values.text === 'string' ? own.values.text : '',
    ]
      .flatMap((each) => (each ? [each, t(each)] : []))
      .join(' ')
      .toLocaleLowerCase();
    return words.every((word) => said.includes(word));
  };
  const look = (nodes: readonly LayerNode[]) => {
    for (const node of nodes.toReversed()) {
      if (!node.gathers && isFound(node)) found.push({ node, depth: 0 });
      look(node.inside);
    }
  };
  look(tree);
  return found;
}
