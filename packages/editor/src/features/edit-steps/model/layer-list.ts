import {
  type LayerNode,
  layerTree,
  type PhotoDocument,
  shownAs,
  shownNow,
  showOnly,
  startsOpen,
} from '@photo/doc';
import { create } from 'zustand';

import { type Photo, usePhotoStore } from '../../../entities/photo';
import { usePicked } from './picked';

/*
 * The layers' list as a person looks at it: which runs of layers are open
 * in it, and the rows that shows. A layer's own folding is the document's
 * (`foldLayers`), so it is there when the photo is opened again; a run of
 * layers listed as one is folded until it is opened, or something in it is
 * selected.
 */

/** The runs opened, by photo. */
const useRuns = create<Record<string, readonly string[]>>(() => ({}));

const treeKnown = new WeakMap<
  PhotoDocument['steps'],
  { groups: PhotoDocument['groups']; layout: unknown; tree: LayerNode[] }
>();

/** The photo's layers as they are listed, worked out once for as long as they stay. */
export function treeOf(photo: PhotoDocument): LayerNode[] {
  const known = treeKnown.get(photo.steps);
  const blends = photo.layout?.blends;
  if (known?.groups === photo.groups && known.layout === blends) {
    return known.tree;
  }
  const tree = layerTree(photo);
  treeKnown.set(photo.steps, { groups: photo.groups, layout: blends, tree });
  return tree;
}

export type ListedLayer = {
  node: LayerNode;
  /** How many layers it is in, as listed. */
  depth: number;
  /** Whether what is in it is listed; none where nothing is. */
  open?: boolean;
  /** What it is listed in. */
  on?: LayerNode;
};

/** The rows of the list, the highest first. */
export function listedRows(
  photo: PhotoDocument,
  opened: readonly string[],
): ListedLayer[] {
  const rows: ListedLayer[] = [];
  const walk = (nodes: LayerNode[], depth: number, on?: LayerNode) => {
    for (let at = nodes.length - 1; at >= 0; at--) {
      const node = nodes[at];
      const open = node.gathers ? opened.includes(node.id) : startsOpen(node);
      rows.push({
        node,
        depth,
        ...(node.inside.length ? { open } : {}),
        ...(on ? { on } : {}),
      });
      if (open && node.inside.length) walk(node.inside, depth + 1, node);
    }
  };
  walk(treeOf(photo), 0);
  return rows;
}

const NONE: readonly string[] = [];
export const openedRuns = (photoId: string) =>
  useRuns.getState()[photoId] ?? NONE;
export const useOpenedRuns = (photoId: string) =>
  useRuns((s) => s[photoId] ?? NONE);

/** Opens rows, or folds them, `inside` what is in them too. */
export function foldRows(
  photoId: string,
  nodes: readonly LayerNode[],
  folded: boolean,
  inside = false,
) {
  const all = inside
    ? nodes.flatMap(function deep(node): LayerNode[] {
        return [node, ...node.inside.flatMap(deep)];
      })
    : nodes;
  const layers = Object.fromEntries(
    all.flatMap(({ group }) => (group?.board ? [[group.id, folded]] : [])),
  );
  if (Object.keys(layers).length) {
    usePhotoStore.getState().foldLayers(photoId, layers);
  }
  const runs = new Set(all.flatMap(({ id, gathers }) => (gathers ? [id] : [])));
  if (!runs.size) return;
  const others = openedRuns(photoId).filter((id) => !runs.has(id));
  useRuns.setState({ [photoId]: folded ? others : [...others, ...runs] });
}

/** Opens whatever `ids` are in, so their rows are there. */
export function openTo(photo: Photo, ids: readonly string[]) {
  const wanted = new Set(ids);
  const shut: LayerNode[] = [];
  const opened = openedRuns(photo.id);
  /** Whether one of them is in `nodes`; what it is in is opened. */
  const look = (nodes: LayerNode[]): boolean => {
    let any = false;
    for (const node of nodes) {
      if (look(node.inside)) {
        any = true;
        const open = node.gathers ? opened.includes(node.id) : startsOpen(node);
        if (!open) shut.push(node);
      } else if (
        wanted.has(node.id) ||
        wanted.has(node.step?.id ?? '') ||
        wanted.has(node.thing?.id ?? '')
      ) {
        any = true;
      }
    }
    return any;
  };
  look(treeOf(photo));
  if (shut.length) foldRows(photo.id, shut, false);
}

const idOf = ({ selection }: Photo) =>
  selection.kind === 'step'
    ? selection.stepId
    : selection.kind === 'group'
      ? selection.groupId
      : null;

// What is selected is seen: on the photo, by a key, or by an agent. What a
// person folds after stays folded.
usePhotoStore.subscribe(({ activeId, photos }, before) => {
  const photo = activeId ? photos[activeId] : undefined;
  if (!photo || photos === before.photos) return;
  const id = idOf(photo);
  const was = before.photos[photo.id];
  if (id && (!was || idOf(was) !== id)) openTo(photo, [id]);
});
usePicked.subscribe(({ photoId, ids }, before) => {
  if (ids === before.ids || !ids.length) return;
  const photo = usePhotoStore.getState().photos[photoId ?? ''];
  if (photo) openTo(photo, ids);
});

/** What was shown before only some of it was, by photo. */
const alone = new Map<
  string,
  { only: string; before: Record<string, boolean> }
>();

const shownKey = (photo: PhotoDocument) => JSON.stringify(shownNow(photo));

/**
 * Shows only these layers, every other hidden (Photoshop's ⌥-press on an
 * eye); again, the others are as they were.
 */
export function showAlone(photoId: string, ids: readonly string[]) {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) return;
  const was = alone.get(photoId);
  if (was && was.only === shownKey(photo)) {
    alone.delete(photoId);
    store.edit(photoId, (now) => shownAs(now, was.before));
    return;
  }
  const before = shownNow(photo);
  store.edit(photoId, (now) => showOnly(now, ids));
  const after = usePhotoStore.getState().photos[photoId];
  if (after && after !== photo) {
    alone.set(photoId, { only: shownKey(after), before });
  }
}
