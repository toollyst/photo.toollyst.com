import { growTree, type TreeKind } from '../../core/drawn/tree';
import { tracePath } from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { PropsOf } from '../../schema';
import type { VectorLayer } from '../vector';
import type { tree } from './spec';

type Props = PropsOf<typeof tree.props>;

/** The trees grown last: one that is moved or made larger is the same tree. */
const grown = new Map<string, ReturnType<typeof growTree>>();
const KEPT = 6;

function treeOf(props: Props) {
  const { species, seed, leaves, leafSize, branches, spread, thickness } =
    props;
  const mine = props.colors === 'mine';
  const options = {
    kind: species as TreeKind,
    seed,
    leaves,
    leafSize,
    branches,
    spread,
    thickness,
    light: props.light,
    ...(mine
      ? { bark: props.bark, leafFrom: props.leafFrom, leafTo: props.leafTo }
      : {}),
  };
  const key = JSON.stringify(options);
  const found = grown.get(key) ?? growTree(options);
  grown.delete(key);
  grown.set(key, found);
  if (grown.size > KEPT) grown.delete(grown.keys().next().value as string);
  return found;
}

/** A tree as its outlines, standing on the foot of its box, as tall as fits in it. */
export const treeVector: VectorLayer = {
  draw(raw, image) {
    const props = raw as Props;
    const box = placementBox(props.placement, image);
    const { parts, box: own } = treeOf(props);
    const k = Math.min(
      box.width / (own.width || 1),
      box.height / (own.height || 1),
    );
    const to = ({ x, y }: { x: number; y: number }) => ({
      x: (x - own.x - own.width / 2) * k,
      y: box.height / 2 + (y - own.y - own.height) * k,
    });
    return {
      place: { placement: props.placement, cx: box.cx, cy: box.cy },
      marks: parts.map(({ path, color }) => ({
        trace: (tracer) => tracePath(tracer, path, to),
        fill: { type: 'color' as const, color },
        fillRule: 'nonzero' as const,
      })),
    };
  },
};
