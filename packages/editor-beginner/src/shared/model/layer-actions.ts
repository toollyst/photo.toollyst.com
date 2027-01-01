import {
  bakePlan,
  canClipFile,
  clippingStepOf,
  type FlipAxis,
  flattened,
  flipSteps,
  HOLDS,
  type Hold,
  hasEffectLayers,
  holdLayers,
  holdsOf,
  inGroup,
  inksOf,
  isLayerLocked,
  isOverprinted,
  isTied,
  isTurned,
  type LayerNode,
  listedAs,
  moveLayersBy,
  nodePath,
  onlyThingOn,
  placedBox,
  resetTransform,
  SAME_BY,
  type SameBy,
  sameAs,
  setClippingPath,
  setOverprint,
  showLayers,
  tiedWith,
  tieLayers,
  toWholePixels,
  untieLayers,
} from '@photo/doc';
import {
  bakeLayers,
  copyAsCode,
  copyLayers,
  effectsToLayers,
  flattenLayers,
  LAYER_KEYS,
  type LayerAction,
  layerFrame,
  layerTreeOf,
  msg,
  type Photo,
  pickSame,
  pictureAspect,
  runLayerAction,
  translate,
  useHeldLayers,
  usePhotoStore,
  useSharedLibrary,
} from '@photo/editor';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ClipboardIcon,
  CodeIcon,
  CopyIcon,
  CopyPlusIcon,
  EyeIcon,
  EyeOffIcon,
  FlipHorizontal2Icon,
  FlipVertical2Icon,
  Grid2x2CheckIcon,
  GroupIcon,
  ImageDownIcon,
  Layers2Icon,
  LayersIcon,
  LayersPlusIcon,
  LibraryBigIcon,
  LibraryIcon,
  Link2Icon,
  LockIcon,
  LockKeyholeIcon,
  LockOpenIcon,
  MergeIcon,
  PencilLineIcon,
  RotateCcwSquareIcon,
  ScissorsIcon,
  ShapesIcon,
  SliceIcon,
  Trash2Icon,
  UngroupIcon,
  Unlink2Icon,
} from 'lucide-react';

import { pasteHere } from './copying';
import { nameLayerInList } from './layer-list';
import { keepInLibrary } from './library';
import { isShapely, keepShape } from './tools/own-shapes';
import { makeAssets } from './tools/slice-picks';

/*
 * What can be done with the layers selected, in one list: the menu of a
 * row, the ⋯ beside the title and a phone's sheets all offer it, in this
 * order.
 */

export type LayerCommand = {
  id: string;
  label: string;
  icon: typeof CopyIcon;
  /** The command whose key does it. */
  key?: string;
  /** The system's own key for it, which isn't bound again. */
  shown?: string;
  destructive?: boolean;
  /** Why it can't be done now, in English. */
  why?: string;
  /** In a menu, behind one line with those of the same: its words. */
  behind?: string;
  run: () => void;
};

/** Effects and masks made pixels, in people's words. */
export const FLATTEN_WORDS = {
  effects: msg('Flatten the effects'),
  masks: msg('Flatten the mask'),
} as const;

/** Layers copied as code, in people's words. */
export const CODE_WORDS = {
  css: msg('Copy as CSS'),
  svg: msg('Copy as SVG'),
} as const;

/** The layers that are selected, by steps or layers. */
export function selectedLayers(
  { selection }: Pick<Photo, 'selection'>,
  picked: readonly string[] | null,
): string[] {
  if (picked) return [...picked];
  return selection.kind === 'step'
    ? [selection.stepId]
    : selection.kind === 'group'
      ? [selection.groupId]
      : [];
}

const flip = (photo: Photo, ids: string[], axis: FlipAxis) =>
  usePhotoStore
    .getState()
    .edit(photo.id, (now) => flipSteps(now, ids, axis, layerFrame(now)));

/** The parts of a layer that are locked alone, in people's words: to lock, and to unlock again. */
const HOLD_WORDS: Record<Hold, [lock: string, unlock: string]> = {
  place: [msg('Lock the place'), msg('Unlock the place')],
  content: [msg('Lock what is on it'), msg('Unlock what is on it')],
  clear: [msg('Lock the clear parts'), msg('Unlock the clear parts')],
};

/** Laying the inks of layers over what is under them; nothing for a photo with no ink of its own. */
function inkCommands(photo: Photo, ids: string[]): LayerCommand[] {
  if (!inksOf(photo).length) return [];
  const on = isOverprinted(photo, ids);
  return [
    {
      id: 'overprint',
      label: on ? msg('Knock out what is under') : msg('Overprint'),
      icon: LayersPlusIcon,
      run: () =>
        usePhotoStore
          .getState()
          .edit(photo.id, (now) => setOverprint(now, ids, !on)),
    },
  ];
}

/** Cutting the photo's files out by a shape or path, where a layout program places them. */
function clippingCommands(photo: Photo, ids: string[]): LayerCommand[] {
  const [only, ...more] = photo.steps.filter(
    (step) =>
      canClipFile(step) &&
      ids.some((id) => id === step.id || inGroup(photo, step, id)),
  );
  if (!only || more.length) return [];
  const on = clippingStepOf(photo) === only.id;
  return [
    {
      id: 'clipping-path',
      label: on ? msg('Files not cut by it') : msg('Files cut out by it'),
      icon: ScissorsIcon,
      run: () =>
        usePhotoStore
          .getState()
          .edit(photo.id, (now) => setClippingPath(now, on ? null : only.id)),
    },
  ];
}

/** Locking a part of layers, and linking them so they go together. */
function stateCommands(photo: Photo, ids: string[]): LayerCommand[] {
  const { edit } = usePhotoStore.getState();
  const listed = ids.map((id) => listedAs(photo, id));
  const others = tiedWith(photo, listed);
  const linked = ids.filter((id) => isTied(photo, id));
  // All of them, and nothing else, go together already.
  const together =
    linked.length === ids.length &&
    tiedWith(photo, [listed[0]]).length === listed.length - 1 + others.length;
  return [
    ...HOLDS.map((hold): LayerCommand => {
      const held = listed.every((id) => holdsOf(photo, id).includes(hold));
      return {
        id: `lock-${hold}`,
        label: HOLD_WORDS[hold][held ? 1 : 0],
        icon: held ? LockOpenIcon : LockKeyholeIcon,
        behind: msg('Lock a part'),
        run: () => edit(photo.id, (now) => holdLayers(now, ids, hold)),
      };
    }),
    ...(ids.length > 1 && !together
      ? [
          {
            id: 'link',
            label: msg('Link layers'),
            icon: Link2Icon,
            run: () => edit(photo.id, (now) => tieLayers(now, ids)),
          },
        ]
      : []),
    ...(linked.length
      ? [
          {
            id: 'unlink',
            label: msg('Unlink'),
            icon: Unlink2Icon,
            run: () => edit(photo.id, (now) => untieLayers(now, ids)),
          },
        ]
      : []),
  ];
}

const holdsSeveral = (node: LayerNode | undefined) =>
  !!node?.group?.board && !node.thing;

/** Layers kept in the library: one that came from there, also over the one it is of. */
function libraryCommands(
  photo: Photo,
  ids: string[],
  first: { name?: string } | undefined,
): LayerCommand[] {
  const name = first?.name || translate('Layer');
  const from =
    ids.length === 1 ? photo.groups[listedAs(photo, ids[0])]?.from : undefined;
  const isThere = useSharedLibrary
    .getState()
    .entries?.some(({ id }) => id === from?.id);
  return [
    ...(from && isThere
      ? [
          {
            id: 'library-update',
            label: msg('Update the one in the library'),
            icon: LibraryBigIcon,
            run: () => void keepInLibrary(photo, ids, name, from.id),
          },
        ]
      : []),
    {
      id: 'library-keep',
      label:
        from && isThere
          ? msg('Keep as another in the library')
          : msg('Keep in the library'),
      icon: LibraryIcon,
      run: () => void keepInLibrary(photo, ids, name),
    },
  ];
}

/** What can be done with layers `ids` of a photo, in groups. */
export function layerCommands(photo: Photo, ids: string[]): LayerCommand[][] {
  if (!ids.length) return [];
  const [first] = ids;
  const one = ids.length === 1 ? first : null;
  const act = (
    action: LayerAction,
    label: string,
    icon: LayerCommand['icon'],
  ): LayerCommand => ({
    id: action,
    label,
    icon,
    key: LAYER_KEYS[action].id,
    run: () => void runLayerAction(photo.id, action),
  });
  const layers = ids.map((id) => {
    const listed = listedAs(photo, id);
    return (
      photo.groups[listed] ?? photo.steps.find((step) => step.id === listed)
    );
  });
  const shown = layers.some((layer) => layer?.enabled);
  const locked = layers.every((layer) => layer?.locked);
  const kept = ids.every((id) => isLayerLocked(photo, id));
  const [node] = one ? nodePath(layerTreeOf(photo), one).slice(-1) : [];
  const listed = one && listedAs(photo, one);
  const listedIds = ids.map((id) => listedAs(photo, id));
  const thing =
    one &&
    (photo.groups[listed ?? '']
      ? onlyThingOn(photo, listed ?? '')
      : photo.steps.find((step) => step.id === one));
  const rasterizes =
    !!listed && !kept && !!bakePlan(photo, { kind: 'rasterize', id: listed });
  const merges = !kept && !!bakePlan(photo, { kind: 'merge', ids });
  const turns = one
    ? !!thing && !!placedBox(thing)
    : ids.every((id) =>
        photo.steps.some((step) => step.id === id && placedBox(step)),
      );
  return [
    [
      {
        ...act('up', msg('Bring forward'), ArrowUpIcon),
        why: moveLayersBy(photo, ids, 1)
          ? undefined
          : msg('It is on top already.'),
      },
      {
        ...act('down', msg('Send backward'), ArrowDownIcon),
        why: moveLayersBy(photo, ids, -1)
          ? undefined
          : msg('There is no layer under it.'),
      },
    ],
    [
      act('duplicate', msg('Duplicate'), CopyPlusIcon),
      {
        id: 'copy',
        label: msg('Copy'),
        icon: CopyIcon,
        shown: 'mod+c',
        run: () => void copyLayers(photo.id, ids),
      },
      ...(useHeldLayers.getState()
        ? [
            {
              id: 'paste-under',
              label: msg('Paste under it'),
              icon: ClipboardIcon,
              run: () => void pasteHere(photo.id, 'under'),
            },
          ]
        : []),
      ...(['css', 'svg'] as const).map(
        (as): LayerCommand => ({
          id: `copy-${as}`,
          label: CODE_WORDS[as],
          icon: CodeIcon,
          behind: msg('Copy as code'),
          run: () => void copyAsCode(photo.id, ids, as),
        }),
      ),
      act('group', msg('Group layers'), GroupIcon),
      ...(holdsSeveral(node)
        ? [act('ungroup', msg('Ungroup layers'), UngroupIcon)]
        : []),
      ...(merges
        ? [
            act(
              'merge',
              one ? msg('Merge down') : msg('Merge layers'),
              MergeIcon,
            ),
          ]
        : []),
      ...(rasterizes && listed
        ? [
            {
              id: 'rasterize',
              label: msg('Rasterize'),
              icon: ImageDownIcon,
              run: () =>
                void bakeLayers(photo.id, { kind: 'rasterize', id: listed }),
            },
          ]
        : []),
    ],
    [
      ...(listed
        ? [
            {
              id: 'rename',
              label: msg('Rename'),
              icon: PencilLineIcon,
              key: 'layer.rename',
              run: () => nameLayerInList(photo.id, listed),
            },
          ]
        : []),
      ...(isShapely(photo, ids)
        ? [
            {
              id: 'keep-shape',
              label: msg('Keep as my shape'),
              icon: ShapesIcon,
              run: () =>
                void keepShape(
                  photo,
                  ids,
                  layers.find((layer) => layer?.name)?.name ??
                    translate('Shape'),
                ),
            },
          ]
        : []),
      ...libraryCommands(photo, ids, layers[0]),
      {
        id: 'asset',
        label: msg('Make a file of its own'),
        icon: SliceIcon,
        run: () =>
          makeAssets(
            photo.id,
            ids.map((id) => listedAs(photo, id)),
          ),
      },
      ...(one && listed && hasEffectLayers(photo, listed)
        ? [
            {
              id: 'effects-to-layers',
              label: msg('Effects to layers'),
              icon: LayersIcon,
              behind: msg('Effects and mask'),
              run: () => void effectsToLayers(photo.id, listed),
            },
          ]
        : []),
      ...(['effects', 'masks'] as const).flatMap((part): LayerCommand[] =>
        flattened(photo, part, listedIds).length
          ? [
              {
                id: `flatten-${part}`,
                label: FLATTEN_WORDS[part],
                icon: Layers2Icon,
                behind: msg('Effects and mask'),
                run: () => void flattenLayers(photo.id, part, listedIds),
              },
            ]
          : [],
      ),
      {
        id: 'show',
        label: shown ? msg('Hide') : msg('Show'),
        icon: shown ? EyeOffIcon : EyeIcon,
        run: () =>
          usePhotoStore
            .getState()
            .edit(photo.id, (now) => showLayers(now, ids)),
      },
      act(
        'lock',
        locked ? msg('Unlock') : msg('Lock'),
        locked ? LockOpenIcon : LockIcon,
      ),
      ...stateCommands(photo, ids),
      ...inkCommands(photo, ids),
      ...clippingCommands(photo, ids),
    ],
    ...(turns && !kept
      ? [
          [
            {
              id: 'flip-horizontal',
              label: msg('Flip horizontal'),
              icon: FlipHorizontal2Icon,
              run: () => flip(photo, ids, 'horizontal'),
            },
            {
              id: 'flip-vertical',
              label: msg('Flip vertical'),
              icon: FlipVertical2Icon,
              run: () => flip(photo, ids, 'vertical'),
            },
            ...(isTurned(photo, ids)
              ? [
                  {
                    id: 'reset-transform',
                    label: msg('Reset transform'),
                    icon: RotateCcwSquareIcon,
                    run: () =>
                      usePhotoStore
                        .getState()
                        .edit(photo.id, (now) =>
                          resetTransform(now, ids, layerFrame(now)),
                        ),
                  },
                ]
              : []),
            ...(toWholePixels(photo, ids, layerFrame(photo), pictureAspect)
              ? [
                  {
                    id: 'whole-pixels',
                    label: msg('Fit to pixels'),
                    icon: Grid2x2CheckIcon,
                    run: () =>
                      usePhotoStore
                        .getState()
                        .edit(photo.id, (now) =>
                          toWholePixels(
                            now,
                            ids,
                            layerFrame(now),
                            pictureAspect,
                          ),
                        ),
                  },
                ]
              : []),
          ],
        ]
      : []),
    [
      {
        ...act('delete', msg('Delete'), Trash2Icon),
        destructive: true,
      },
    ],
  ];
}

/** What Select same goes by, in people's words. */
export const SAME_WORDS: Record<SameBy, string> = {
  fill: msg('Same fill'),
  stroke: msg('Same line color'),
  'stroke-weight': msg('Same line width'),
  'fill-stroke': msg('Same fill and line'),
  opacity: msg('Same opacity'),
  blend: msg('Same blend mode'),
  appearance: msg('Same look'),
  'graphic-style': msg('Same style'),
  kind: msg('Same kind'),
  shape: msg('Same shape, any size'),
  instance: msg('Copies of the same'),
  font: msg('Same font'),
  'font-size': msg('Same letter size'),
};

/** Of what a layer is like others on the photo, and how many they are, it with them: only where there are any. */
export function sameOf(
  photo: Photo,
  id: string,
): { by: SameBy; count: number }[] {
  const listed = listedAs(photo, id);
  const step = photo.groups[listed]
    ? onlyThingOn(photo, listed)
    : photo.steps.find((each) => each.id === listed);
  if (!step) return [];
  return SAME_BY.flatMap((by) => {
    const count = sameAs(photo, step.id, by).length;
    return count > 1 ? [{ by, count }] : [];
  });
}

export function selectSame(photo: Photo, id: string, by: SameBy) {
  const listed = listedAs(photo, id);
  const thing = photo.groups[listed] ? onlyThingOn(photo, listed) : undefined;
  pickSame(photo.id, thing?.id ?? id, by);
}
