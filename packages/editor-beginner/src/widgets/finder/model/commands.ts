import {
  FEATURES,
  type Feature,
  type FeatureContext,
  type FeatureTarget,
  type FlattenPart,
  featuresFor,
  flattened,
  GRAY_TOOL,
  getFeature,
  isCombinable,
  onlyThings,
  ownStep,
  selectedThing,
  stepOf,
  type Untidy,
  untidy,
  viewsOf,
} from '@photo/doc';
import {
  AREA_KEYS,
  canBeClear,
  canStep,
  changeTextCase,
  combineShapes,
  copyAsCode,
  copyShown,
  duplicatePhoto,
  type FeatureId,
  flattenLayers,
  goHome,
  heldTool,
  isPhone,
  isRawPhoto,
  type KeyRow,
  keyRows,
  LAYER_KEYS,
  msg,
  openFeedback,
  openSettings,
  type Photo,
  pressCommand,
  requestExport,
  selectedLayerIds,
  setGroupsOpen,
  settingsSections,
  shownGroups,
  type Tool,
  tidyPhoto,
  toolCommand,
  translate,
  useHeldLayers,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import {
  fieldSpec,
  layerKindOf,
  materialize,
  STYLE_PROPS,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  BoxSelectIcon,
  CaseSensitiveIcon,
  ClipboardIcon,
  CodeIcon,
  CopyCheckIcon,
  CopyIcon,
  CopyPlusIcon,
  DownloadIcon,
  EyeIcon,
  HouseIcon,
  Layers2Icon,
  type LucideIcon,
  MessageSquareIcon,
  PlusIcon,
  ScanSearchIcon,
  ScissorsIcon,
  SliceIcon,
  SlidersHorizontalIcon,
  SwatchBookIcon,
  Trash2Icon,
  WandSparklesIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';
import {
  ADD_ITEMS,
  type AddItem,
  addItem,
  type Findable,
} from '../../../features/add-items';
import { askNamed } from '../../../features/area-tools';
import { BESIDE_KEY } from '../../../features/beside';
import { COMBINE_WAYS } from '../../../features/combine-part';
import { photoValues } from '../../../features/develop';
import { LOOK_KEYS } from '../../../features/look-part';
import { makeLut } from '../../../features/lut-browser';
import { lineUp, PLACE_KEY, SIDES, SPACES } from '../../../features/place-part';
import { SCREEN_KEYS } from '../../../features/screens';
import {
  insideOf,
  NOT_CUT,
  SEEN_KEYS,
  seeView,
} from '../../../features/seen-as';
import { CASES } from '../../../features/text-part';
import { featureFormOf } from '../../../shared/lib/feature-forms';
import { pressFeatureNamed } from '../../../shared/lib/feature-press';
import { omittedOf, ownPartFor } from '../../../shared/lib/own-parts';
import { pressTool, showPhotoValues } from '../../../shared/lib/photo-layers';
import { say } from '../../../shared/lib/say';
import { toolsInOrder } from '../../../shared/lib/tool-order';
import { showColumnForLayer } from '../../../shared/model/column';
import {
  copyHere,
  cutHere,
  pasteHere,
  whyNotPaste,
} from '../../../shared/model/copying';
import { DEVELOP_FOLDS } from '../../../shared/model/develop-folds';
import { PASTE_KEYS } from '../../../shared/model/edits-keys';
import { PHOTO_ORDER } from '../../../shared/model/feature-list';
import { FEATURE_STATE, isOn } from '../../../shared/model/feature-state';
import {
  CODE_WORDS,
  layerCommands,
  SAME_WORDS,
  sameOf,
  selectedLayers,
  selectSame,
} from '../../../shared/model/layer-actions';
import { lookAt } from '../../../shared/model/stage/looking';
import { leaveViews, openForm } from '../../../shared/model/stage/opened-view';
import { isOnArea } from '../../../shared/model/tools/area-work';
import { everyLayerAlone } from '../../../shared/model/tools/slice-picks';
import { controlEnding, type Find, reveal } from '../lib/reveal';
import { THEIR_NAMES } from './their-names';
import { LAYER_WHERE, TOOL_GROUPS, type Where, whereIs } from './where';
import { FOUND_WORDS } from './words';

/*
 * Everything that can be asked for by its name: the tools, what the photo
 * and what is selected can have done to them, every value, what can be
 * added, the view and the app. It is made from the lists the screens are
 * made from, so a new tool, feature or value is here by itself.
 */

/** What kind of thing it is, said at the end of its line. */
export type Kind = 'tool' | 'do' | 'value' | 'add' | 'view' | 'app';

export const KIND_NAMES: Record<Kind, string> = {
  tool: msg('Tool'),
  do: msg('Action'),
  value: msg('Value'),
  add: msg('Add'),
  view: msg('View'),
  app: msg('App'),
};

export type Command = Findable & {
  id: string;
  kind: Kind;
  icon?: ComponentType<{ className?: string }>;
  /** What it is a part of, in place of its kind: Light, Text. */
  place?: string;
  /** The command whose key does it. */
  key?: string;
  /** The system's own key for it, which isn't bound again. */
  shown?: string;
  /** Why it can't be done now, in English. */
  why?: string;
  /** The features it is, for what lists them all. */
  features?: readonly string[];
  run: () => unknown;
};

/** What a feature is for has to be there first. */
const FIRST: Record<FeatureTarget, string | undefined> = {
  photo: undefined,
  layer: msg('Select a layer first.'),
  picture: msg('Select a picture on a layer first.'),
  text: msg('Select a text first.'),
  shape: msg('Select a shape first.'),
  several: msg('Select two or more layers first.'),
  area: msg('Select a part of the photo first.'),
  photos: msg('Open another photo too.'),
};
const NOT_HERE = msg('There is nothing here it works on.');

/** Keys that work while they are held, or only with a tool in hand: nothing to press by name. */
const NOT_BY_NAME = new Set([
  'view.hand',
  'view.before',
  'view.without',
  'tool.next',
]);
const WITH_A_TOOL = /^(brush|retouch|crop|refine)\./;

const FEATURE_KEYS: Partial<Record<FeatureId, string>> = {
  'select-all': AREA_KEYS['select-all'].id,
  deselect: AREA_KEYS.deselect.id,
  'invert-area': AREA_KEYS['invert-area'].id,
  'merge-down': LAYER_KEYS.merge.id,
  merge: LAYER_KEYS.merge.id,
  stamp: LAYER_KEYS.stamp.id,
  'auto-settings': 'edits.auto',
  'fill-area': 'area.fill',
};

/** Laid out on pages: of several photos, and as well of the one open. */
const PAGES: ReadonlySet<string> = new Set<FeatureId>([
  'print',
  'book',
  'web-gallery',
  'before-after',
  'slideshow',
]);

/** What else it is called, here and in the other programs. */
const words = (id: string) =>
  [FOUND_WORDS[id], THEIR_NAMES[id]].filter((each) => each !== undefined);

const groupSection = (id: string) =>
  document.querySelector(`[data-setting-group="${CSS.escape(id)}"]`);

/** Takes a tool in hand; one that is there already stays. */
function take(photoId: string, id: string) {
  if (heldTool(photoId) === id) return;
  const group = TOOL_GROUPS[id];
  if (group) {
    showPhotoValues(photoId);
    setGroupsOpen(DEVELOP_FOLDS, [group], true);
    // The keyboard stays the tool's.
    reveal(() => groupSection(group), { focus: false });
  }
  pressTool(photoId, id);
}

/** Shows the values of what is selected, and brings a part of them into view. */
function showBeside(photoId: string, find: Find, other?: Find) {
  if (heldTool(photoId) !== 'select') pressTool(photoId, 'select');
  leaveViews();
  lookAt(photoId, { kind: 'step' });
  showColumnForLayer();
  reveal(find, { other, missed: () => say(NOT_HERE) });
}

function goTo(photoId: string, id: FeatureId | null, where: Where) {
  if (where === 'form') {
    if (!id) return;
    // A tool's options stand where it opens: it is put down for it.
    openForm(photoId, id);
    return showColumnForLayer();
  }
  if ('tool' in where) {
    where.way?.();
    return take(photoId, where.tool);
  }
  if ('key' in where) return pressCommand(where.key);
  if ('group' in where) return showGroup(photoId, where.group);
  if ('beside' in where) {
    return showBeside(photoId, () => document.querySelector(where.beside));
  }
  if ('opens' in where) return where.opens(photoId);
}

/** Opens a group of the photo's own values, or one value in it, to be typed. */
function showGroup(
  photoId: string,
  id: string,
  folds: readonly string[] = [id],
  control: string | null = null,
) {
  showPhotoValues(photoId);
  leaveViews();
  setGroupsOpen(DEVELOP_FOLDS, folds, true);
  reveal(() => (control ? controlEnding(control) : groupSection(id)), {
    other: () => groupSection(id),
  });
}

type Context = Pick<FeatureContext, 'picked' | 'photos' | 'clear'> & {
  /** A finger, which has another way for some of the tools. */
  finger?: boolean;
};

/** Of each tool what else it is called by, and the features it is. */
function toolFeatures() {
  const all = new Map<string, Feature[]>();
  for (const feature of FEATURES) {
    const where = whereIs(feature.id as FeatureId);
    if (typeof where !== 'object' || !('tool' in where)) continue;
    const tool = toolsInOrder().find(({ id }) => id === where.tool);
    if (where.way && tool?.name !== feature.name) continue;
    all.set(where.tool, [...(all.get(where.tool) ?? []), feature]);
  }
  return all;
}

const layersOf = (where: (at: Where) => boolean) =>
  Object.entries(LAYER_WHERE).flatMap(([kind, at]) =>
    where(at) ? [`layer:${kind}`] : [],
  );

/** The layers a feature lays, found under its name and theirs. */
const layersLaidBy = (id: string): Feature[] => {
  const kinds = layersOf(
    (at) => typeof at === 'object' && 'does' in at && at.does === id,
  );
  return FEATURES.filter((feature) => kinds.includes(feature.id));
};

/** Whether a finger has another way for it. */
const forMouse = (tool: Tool) => tool.kind === 'held' && !!tool.mouseOnly;

function toolCommands(
  photo: Photo,
  whyNot: WhyNot,
  finger: boolean,
): Command[] {
  const features = toolFeatures();
  return toolsInOrder().flatMap((tool): Command[] => {
    if (finger && forMouse(tool)) return [];
    const own = features.get(tool.id) ?? [];
    const layers = layersOf(
      (at) => typeof at === 'object' && 'tool' in at && at.tool === tool.id,
    );
    const fits = tool.kind !== 'held' || (tool.fits?.(photo.id) ?? true);
    const [first] = own;
    return [
      {
        id: `tool:${tool.id}`,
        kind: 'tool',
        name: tool.name,
        words: [
          ...words(tool.id),
          ...own.map(({ name }) => name),
          ...layers.flatMap((id) => getFeature(id)?.name ?? []),
        ],
        icon: tool.icon,
        key: toolCommand(tool.id),
        why: fits ? undefined : ((first && whyNot(first)) ?? NOT_HERE),
        features: [...own.map(({ id }) => id), ...layers],
        run: () => take(photo.id, tool.id),
      },
    ];
  });
}

export const FIND_IN_PHOTO = 'find-in-photo';

/** The words typed looked for in the photo, and selected there. */
export const findInPhoto = (photoId: string, typed: string): Command => ({
  id: FIND_IN_PHOTO,
  kind: 'do',
  name: msg('Find it in the photo and select it'),
  icon: ScanSearchIcon,
  run: () => {
    take(photoId, 'select-object');
    askNamed(photoId, typed);
  },
});

/** The values of the photo itself. */
const ownValues = (photo: Photo): Command[] =>
  photoValues(isRawPhoto(photo.id), !!ownStep(photo, GRAY_TOOL)?.enabled).map(
    ({ id, name, group, folds, control }) => ({
      id: `value:${id}`,
      kind: 'value',
      name,
      words: words(`value:${id}`),
      place: control ? group.label : undefined,
      icon: SlidersHorizontalIcon,
      features:
        control || (id !== 'light' && id !== 'lens')
          ? undefined
          : [id === 'light' ? 'camera-raw' : 'lens-profile'],
      run: () => showGroup(photo.id, group.id, folds, control),
    }),
  );

/** Set in a part of its own, which is found by what it does: effects, the mask, the box. */
const elsewhere = (key: string) =>
  key in STYLE_PROPS ||
  key === PLACE_KEY ||
  LOOK_KEYS.some((look) => look === key) ||
  key.startsWith('mask');

/** The values of the layer selected. */
function layerValues(photo: Photo): Command[] {
  const step = selectedThing(photo);
  const tool = step && getTool(step.toolId);
  if (!step || !tool) return [];
  const kind = layerKindOf(step.toolId) ?? '';
  const props = {
    ...valuesOf(tool, step),
    ...materialize(tool, step)[0].props,
  };
  return shownGroups(tool, props).flatMap((group) =>
    group.keys
      .filter((key) => !elsewhere(key))
      .map((key) => ({
        id: `layer-value:${kind}.${key}`,
        kind: 'value' as const,
        name: fieldSpec(tool, key).label,
        place: tool.name,
        icon: SlidersHorizontalIcon,
        run: () => {
          setGroupsOpen(kind, [group.id], true);
          const own = ownPartFor(step, photo);
          const id = own?.controls?.[key];
          showBeside(
            photo.id,
            () =>
              controlEnding(`${step.id}-${key}`) ??
              (id && document.getElementById(id)),
            // Among what its own part shows, or with what it is set by.
            () =>
              document.querySelector(
                omittedOf(step, own)?.includes(key)
                  ? '[data-own-part]'
                  : `[data-step="${CSS.escape(step.id)}"]`,
              ),
          );
        },
      })),
  );
}

type WhyNot = (feature: Feature) => string | undefined;

/** What can be done with several things picked together. */
function togetherCommands(photo: Photo, picked: readonly string[]): Command[] {
  const several = picked.length > 1;
  const why = !several
    ? FIRST.several
    : onlyThings(photo, picked).filter((id) => isCombinable(stepOf(photo, id)))
          .length < 2
      ? msg('Select two or more shapes first.')
      : undefined;
  const ids = [...picked];
  return [
    ...COMBINE_WAYS.map(({ op, name, icon }) => ({
      id: `combine:${op}`,
      kind: 'do' as const,
      name,
      of: 'Combine shapes',
      words: words(`combine:${op}`),
      icon,
      why,
      features: ['combine'],
      run: () => combineShapes(photo.id, ids, op),
    })),
    ...[...SIDES, ...SPACES].map(({ how, name, icon }) => ({
      id: `align:${how}`,
      kind: 'do' as const,
      name: name,
      of: 'Align',
      icon,
      why: !alignable(photo, ids)
        ? FIRST.layer
        : how.startsWith('distribute') && ids.length < 3
          ? msg('Select three or more layers first.')
          : undefined,
      features: ['align'],
      run: () =>
        lineUp(photo, alignable(photo, ids) ?? [], how, {
          to: several ? 'selection' : 'canvas',
        }),
    })),
  ];
}

/** The letters of the text selected, or of all the photo's. */
function caseCommands(photo: Photo): Command[] {
  const text = (id: string) =>
    photo.steps.find((step) => step.id === id)?.toolId === 'layer:text';
  const one = selectedThing(photo)?.id;
  const ids =
    one && text(one)
      ? [one]
      : photo.steps.flatMap(({ id }) => (text(id) ? [id] : []));
  return CASES.map(({ to, name }) => ({
    id: `case:${to}`,
    kind: 'do',
    name,
    of: 'Change case',
    icon: CaseSensitiveIcon,
    why: ids.length ? undefined : msg('Add a text first.'),
    features: ['change-case'],
    run: () =>
      changeTextCase(photo.id, to, ids) ||
      say(name, msg('There was nothing to change.')),
  }));
}

/** What is lined up: what is picked together, else the one selected on the photo. */
function alignable(photo: Photo, picked: readonly string[]) {
  if (picked.length > 1) return picked;
  const step = selectedThing(photo);
  return step ? [step.id] : null;
}

/** What is laid on a layer by its edges: its part in the column. */
function effectCommands(photo: Photo, ids: readonly string[]): Command[] {
  return [
    {
      id: 'do:layer-effects',
      kind: 'do',
      name: msg('Layer effects'),
      words: words('layer-effects'),
      icon: WandSparklesIcon,
      why: ids.length ? undefined : FIRST.layer,
      run: () =>
        showBeside(photo.id, () =>
          document.querySelector('[data-layer-effects]'),
        ),
    },
  ];
}

/** Copied, cut and pasted. */
function copyCommands(photo: Photo): Command[] {
  const some = !!photo.area || selectedLayerIds(photo).length > 0;
  const why = some ? undefined : FIRST.layer;
  return [
    {
      id: 'copy:copy',
      kind: 'do',
      name: msg('Copy'),
      icon: CopyIcon,
      shown: 'mod+c',
      why,
      run: () => copyHere(photo.id),
    },
    {
      id: 'copy:cut',
      kind: 'do',
      name: msg('Cut to paste'),
      icon: ScissorsIcon,
      shown: 'mod+x',
      why,
      run: () => cutHere(photo.id),
    },
    {
      id: 'copy:paste',
      kind: 'do',
      name: msg('Paste'),
      icon: ClipboardIcon,
      shown: 'mod+v',
      why: useHeldLayers.getState() ? undefined : msg('Copy a layer first.'),
      run: () => pasteHere(photo.id),
    },
    {
      id: PASTE_KEYS.shown.id,
      kind: 'do',
      name: PASTE_KEYS.shown.what,
      icon: CopyIcon,
      key: PASTE_KEYS.shown.id,
      run: () => copyShown(photo.id),
    },
    ...(['inside', 'outside', 'under', 'pages'] as const).map(
      (place): Command => ({
        id: PASTE_KEYS[place].id,
        kind: 'do',
        name: PASTE_KEYS[place].what,
        icon: ClipboardIcon,
        key: PASTE_KEYS[place].id,
        why: whyNotPaste(photo, place),
        run: () => pasteHere(photo.id, place),
      }),
    ),
    ...(['css', 'svg'] as const).map(
      (as): Command => ({
        id: `copy:${as}`,
        kind: 'do',
        name: CODE_WORDS[as],
        icon: CodeIcon,
        why: selectedLayerIds(photo).length ? undefined : FIRST.layer,
        run: () => copyAsCode(photo.id, selectedLayerIds(photo), as),
      }),
    ),
  ];
}

const TIDY: Record<Untidy, [name: string, none: string]> = {
  empty: [msg('Remove empty layers'), msg('There is no empty layer.')],
  hidden: [msg('Remove hidden layers'), msg('There is no hidden layer.')],
};
const FLATTEN: Record<FlattenPart, [name: string, none: string]> = {
  effects: [msg('Flatten all effects'), msg('No layer has effects.')],
  masks: [msg('Flatten all masks'), msg('No layer has a mask.')],
};

/** How many layers it would change, said before it is run. */
const howMany = (count: number) =>
  count === 0
    ? undefined
    : count === 1
      ? translate('1 layer')
      : translate('{count} layers', { count });

/** All of the photo's layers tidied up. */
const tidyCommands = (photo: Photo): Command[] => [
  ...(['empty', 'hidden'] as const).map((what): Command => {
    const { ids, kept } = untidy(photo, what);
    return {
      id: `tidy:${what}`,
      kind: 'do',
      name: TIDY[what][0],
      words: words(`tidy:${what}`),
      icon: Trash2Icon,
      place: howMany(ids.length),
      // With none to go it says which stay, and why.
      why: ids.length || kept.length ? undefined : TIDY[what][1],
      run: () => tidyPhoto(photo.id, what),
    };
  }),
  ...(['effects', 'masks'] as const).map((part): Command => {
    const count = flattened(photo, part).length;
    return {
      id: `tidy:${part}`,
      kind: 'do',
      name: FLATTEN[part][0],
      words: words(`tidy:${part}`),
      icon: Layers2Icon,
      place: howMany(count),
      why: count ? undefined : FLATTEN[part][1],
      run: () => flattenLayers(photo.id, part),
    };
  }),
];

/** What the menu of the layers selected has. */
function layerMenuCommands(photo: Photo, ids: string[]): Command[] {
  const [one] = ids;
  return [
    ...layerCommands(photo, ids)
      .flat()
      // Found with Cut and Paste.
      .filter(({ id }) => id !== 'copy')
      .map(
        ({ id, label, icon, key, why, run }): Command => ({
          id: `layer:${id}`,
          kind: 'do',
          name: label,
          icon,
          key,
          features: id.startsWith('flip') ? ['flip'] : undefined,
          why,
          run,
        }),
      ),
    ...(one && ids.length === 1
      ? sameOf(photo, one).map(
          ({ by }): Command => ({
            id: `same:${by}`,
            kind: 'do',
            name: SAME_WORDS[by],
            of: 'Select the same',
            icon: CopyCheckIcon,
            features: ['select-same'],
            run: () => selectSame(photo, one, by),
          }),
        )
      : []),
  ];
}

/** What is selected first, then the photo's as the column lists them. */
const placeOf = ({ on, group }: Feature) =>
  on === 'photo' ? PHOTO_ORDER.indexOf(group) + 1 : 0;
const IN_ORDER = FEATURES.toSorted((a, b) => placeOf(a) - placeOf(b));

/** Every feature that isn't a tool, a value or in the menus above. */
function featureCommands(
  photo: Photo,
  whyNot: WhyNot,
  has: ReadonlySet<string>,
  several: boolean,
): Command[] {
  return IN_ORDER.flatMap((feature): Command[] => {
    const id = feature.id as FeatureId;
    if (has.has(id)) return [];
    const where = whereIs(id);
    const isLayer = id.startsWith('layer:');
    const layer = isLayer ? LAYER_WHERE[id.slice('layer:'.length)] : undefined;
    if (isLayer && !layer && !isOn(id)) return [];
    const at = where ?? layer;
    if (!at && !isOn(id)) return [];
    // Found with the key it is, or as the feature it is.
    if (typeof at === 'object' && ('key' in at || 'does' in at)) return [];
    const lays = layersLaidBy(id);
    return [
      {
        id: `do:${id}`,
        kind: 'do',
        name: feature.name,
        words: [...words(id), ...lays.map(({ name }) => name)],
        icon: feature.on === 'area' ? BoxSelectIcon : WandSparklesIcon,
        key: FEATURE_KEYS[id],
        // What its menu has of it was listed: there is none of it here.
        why: layer
          ? undefined
          : (whyNot(feature) ??
            (typeof at !== 'object'
              ? undefined
              : 'menu' in at
                ? NOT_HERE
                : several && 'one' in at
                  ? msg('Select one layer alone first.')
                  : undefined)),
        features: [id, ...lays.map((each) => each.id)],
        run: () =>
          featureFormOf(id)
            ? goTo(photo.id, id, 'form')
            : at && !isOn(id)
              ? goTo(photo.id, id, at)
              : pressFeatureNamed(photo.id, id),
      },
    ];
  });
}

/** The features a key's command is. */
const keyFeatures = (key: string): Feature[] =>
  FEATURES.filter(({ id }) => {
    const at =
      whereIs(id as FeatureId) ?? LAYER_WHERE[id.slice('layer:'.length)];
    return typeof at === 'object' && 'key' in at && at.key === key;
  });

/** Undo and Redo, and what is said when there is nothing they do. */
const STEPS: Readonly<
  Record<string, { way: 'undo' | 'redo'; why: string } | undefined>
> = {
  'photo.undo': { way: 'undo', why: msg('There is nothing to undo.') },
  'photo.redo': { way: 'redo', why: msg('There is nothing to redo.') },
};

/** What shows a second picture: a phone has no room for it. */
const NEEDS_ROOM = new Set<string>([BESIDE_KEY.id, SCREEN_KEYS.second.id]);

/** Why what a key does can't be done now. */
function whyKey(
  id: string,
  layered: boolean,
  photos: number,
  photo: Photo,
): string | undefined {
  const layers =
    (id.startsWith('layer.') && id !== 'layer.find') ||
    id === SEEN_KEYS.only.id;
  if (layers && !layered) return FIRST.layer;
  if ((id === 'edits.merge' || id === 'edits.layers') && photos < 2) {
    return FIRST.photos;
  }
  const step = STEPS[id];
  if (step && !canStep(photo.id, step.way)) return step.why;
  if (id === SEEN_KEYS.inside.id && !insideOf(photo)) return NOT_CUT;
  if (id === SEEN_KEYS.over.id && photos < 2) return FIRST.photos;
  return NEEDS_ROOM.has(id) && isPhone()
    ? msg('There is room for it in a wider window.')
    : undefined;
}

/** What a key does that nothing above does. */
function keyCommands(
  has: ReadonlySet<string>,
  layered: boolean,
  photos: number,
  photo: Photo,
): Command[] {
  const own = (row: KeyRow): row is KeyRow & { id: string } =>
    !!row.id &&
    !row.place &&
    !NOT_BY_NAME.has(row.id) &&
    !WITH_A_TOOL.test(row.id) &&
    !has.has(row.id) &&
    row.id !== toolCommand('adjust');
  return keyRows()
    .filter(own)
    .map(({ id, what }) => {
      const features = keyFeatures(id);
      return {
        id: `key:${id}`,
        kind: id.startsWith('view.')
          ? 'view'
          : /^(app|photo)\./.test(id)
            ? 'app'
            : 'do',
        name: what,
        words: [...words(id), ...features.map(({ name }) => name)],
        icon: id.startsWith('view.') ? EyeIcon : WandSparklesIcon,
        key: id,
        features: features.map((feature) => feature.id),
        why: whyKey(id, layered, photos, photo),
        run: () => pressCommand(id),
      };
    });
}

/** The views kept of a photo, each by its name. */
const viewCommands = (photo: Photo): Command[] =>
  viewsOf(photo).map((view) => ({
    id: `saved-view:${view.id}`,
    kind: 'view',
    name: view.name,
    words: [],
    icon: EyeIcon,
    run: () => seeView(photo, view),
  }));

/** Why an item of the Add sheet can't be added here. */
const addWhy = (item: AddItem, photo: Photo, photos: number) =>
  item.needs === 'photo' && photos < 2
    ? FIRST.photos
    : item.needs === 'raw' && !isRawPhoto(photo.id)
      ? msg('Open a RAW photo first')
      : undefined;

const addCommands = (photo: Photo, photos: number): Command[] =>
  ADD_ITEMS.map((item) => ({
    id: `add:${item.id}`,
    kind: 'add',
    name: item.name,
    words: item.words,
    options: item.options,
    of: item.of,
    icon: item.icon ?? PlusIcon,
    why: addWhy(item, photo, photos),
    features: item.kind ? [`layer:${item.kind}`] : undefined,
    run: () => addItem(photo.id, item, undefined, isOnArea(photo.id)),
  }));

const app = (
  id: string,
  name: string,
  icon: LucideIcon,
  run: () => unknown,
): Command => ({ id, kind: 'app', name, words: words(id), icon, run });

const appCommands = (photoId: string): Command[] => [
  app('app:export', msg('Export'), DownloadIcon, () => requestExport(photoId)),
  app(
    'app:layer-files',
    msg('Every layer to a file of its own'),
    SliceIcon,
    () => everyLayerAlone(photoId),
  ),
  app('app:lut', msg('This photo’s colors as a LUT'), SwatchBookIcon, () =>
    makeLut(photoId),
  ),
  app('app:duplicate', msg('Duplicate the photo'), CopyPlusIcon, () =>
    duplicatePhoto(photoId),
  ),
  app('app:home', msg('Home'), HouseIcon, () => goHome()),
  ...settingsSections().map(({ id, title, icon }) => ({
    ...app(`settings:${id}`, title, icon as LucideIcon, () => openSettings(id)),
    place: msg('Settings'),
    of: 'Settings',
  })),
  app('app:feedback', msg('Send feedback'), MessageSquareIcon, () =>
    openFeedback(),
  ),
];

const isLayer = (id: string) => id.startsWith('do:layer:');

/**
 * Every command for a photo as it stands, those that can't be done now
 * saying why. In the order they are listed where nothing is typed.
 */
export function commandsFor(photo: Photo, context: Context = {}): Command[] {
  const { picked = [], photos = 1, finger = false } = context;
  const offered = new Set(featuresFor(photo, context).map(({ id }) => id));
  const there = new Set(
    FEATURES.filter(({ id }) => offered.has(id)).map(({ on }) => on),
  );
  const whyNot: WhyNot = ({ id, on }) =>
    offered.has(id) || PAGES.has(id)
      ? undefined
      : (!there.has(on) && FIRST[on]) || NOT_HERE;
  const ids = selectedLayers(photo, picked.length > 1 ? picked : null);
  const tools = toolCommands(photo, whyNot, finger);
  const values = [...layerValues(photo), ...ownValues(photo)];
  const menu = [
    ...layerMenuCommands(photo, ids),
    ...copyCommands(photo),
    ...tidyCommands(photo),
    ...effectCommands(photo, ids),
    ...togetherCommands(photo, picked),
    ...caseCommands(photo),
  ];
  const added = addCommands(photo, photos);
  const has = new Set(
    [...tools, ...values, ...menu, ...added].flatMap(
      ({ features }) => features ?? [],
    ),
  );
  const features = featureCommands(photo, whyNot, has, picked.length > 1);
  const keyed = new Set(
    [...tools, ...menu, ...features].flatMap(({ key }) => key ?? []),
  );
  return [
    ...menu,
    ...tools,
    ...values,
    ...features.filter(({ id }) => !isLayer(id)),
    ...keyCommands(keyed, ids.length > 0, photos, photo),
    ...viewCommands(photo),
    // What another screen lays, after what is done.
    ...features.filter(({ id }) => isLayer(id)),
    ...appCommands(photo.id),
    ...added,
  ];
}

/** The features that nothing finds yet, their screens to be made. */
export const waits = (id: string): boolean =>
  /^[SAN]-\d+$/.test((FEATURE_STATE as Record<string, string>)[id] ?? '');

/** The commands of a photo as it stands now; `without`: those there are with no photo, none of them to be done. */
export function commandsNow(
  photoId: string | null,
  without?: Photo,
): Command[] {
  const { photos, tabs } = usePhotoStore.getState();
  const photo = (photoId ? photos[photoId] : undefined) ?? without;
  const { photoId: of, ids } = usePicked.getState();
  return photo
    ? commandsFor(photo, {
        picked: of === photo.id ? ids : [],
        photos: tabs.length,
        clear: canBeClear,
        finger: window.matchMedia('(pointer: coarse)').matches,
      })
    : [];
}
