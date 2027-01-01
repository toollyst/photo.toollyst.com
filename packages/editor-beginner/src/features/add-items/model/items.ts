import {
  BLUR_TOOL,
  type CustomShapePreset,
  LENS_TOOL,
  type LibraryEntry,
  lineOnPicture,
  MATCH_TOOL,
  ownStep,
  WIDE_ANGLE_TOOL,
} from '@photo/doc';
import {
  addFocused,
  addLayer,
  itemsOf,
  layerFrame,
  modelsHere,
  msg,
  type Photo,
  placeOnSelected,
  placePictureFromPicker,
  setGroupsOpen,
  takeTool,
  translate,
  usePhotoStore,
  usePicked,
  useSharedLibrary,
} from '@photo/editor';
import {
  type FormValues,
  getLayerSpec,
  layerIs,
  type Placement,
  REGION_PROPS,
} from '@photo/engine';
import {
  getTool,
  type LayerChoice,
  type LayerVariant,
  layerMenu,
  layerVariants,
  startVariant,
  textPresets,
} from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';
import {
  BrushIcon,
  ChartColumnIcon,
  ClipboardPasteIcon,
  FrameIcon,
  ImageIcon,
  ImagePlusIcon,
  ScalingIcon,
  ScissorsIcon,
  SquareIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';

import {
  ensurePhotoStep,
  PHOTO_LAYERS,
  showPhotoValues,
} from '../../../shared/lib/photo-layers';
import { FRAMING_TOOL } from '../../../shared/lib/size-steps';
import { showColumnForLayer } from '../../../shared/model/column';
import { DEVELOP_FOLDS } from '../../../shared/model/develop-folds';
import { openImageSize } from '../../../shared/model/image-size';
import { pickLutFor } from '../../../shared/model/lut-pick';
import {
  AI_NOISE,
  AI_SHAKE,
  askOwnModel,
  type OwnModel,
} from '../../../shared/model/own-model';
import { BLUR_METHODS, takeFirstTool } from '../../../shared/model/stage/blur';
import { isBlankBottom } from '../../../shared/model/stage/counted-picture';
import {
  aimedAt,
  layHere,
  showMade,
} from '../../../shared/model/tools/area-work';
import { useOwnShapes } from '../../../shared/model/tools/own-shapes';
import { isElsewhere } from './elsewhere';
import { FILTER_GROUPS, isFilter, tilesOf } from './filters';
import { LIBRARY_ID, libraryItems } from './library-items';
import { addOver, addOverEdit, addOwn, lutTarget } from './over';
import { addOwnPicture } from './own-picture';
import {
  SHAPE_ID,
  shapeBox,
  shapeIcon,
  shapesFor,
  shapeValues,
} from './own-shapes';
import { noteRecent, recentIds } from './recent';
import { sampleOf } from './samples';
import { startValues } from './starts';
import { WORDS } from './words';

/** A point on the photo, 0–1 of the picture: where a dragged item lands. */
export type DropPoint = { x: number; y: number };

type Preview = { toolId: string; values?: FormValues };

export type AddItem = {
  id: string;
  /** The engine layer it adds. None for what only tells how (Paste). */
  kind?: string;
  /** In English, said where it is drawn. */
  name: string;
  icon?: ComponentType<{ className?: string }>;
  /** A text's look on its tile: its own words in its font, at a tile's size. */
  font?: {
    text: string;
    font: unknown;
    weight: unknown;
    uppercase: boolean;
    /** Room between letters, % of the font size. */
    letterSpacing: number;
    /** px on the tile. */
    size: number;
  };
  /** Whether it can be dragged onto the photo (to land where it drops). */
  draggable: boolean;
  /** Other words it is found by, commas between, in English: its own, and those of the layer it is one thing of. */
  words?: string | readonly string[];
  /** Its layer's own choices, found too. */
  options?: string[];
  /** The layer it is one choice of, found by its name too: Filter gallery. */
  of?: string;
  /** What must be there first: another open photo, a photo from a RAW file. */
  needs?: 'photo' | 'raw';
  /** What its tile's small picture is drawn with; its icon without. */
  preview?: Preview;
  /** The same where it is another on each photo. */
  previewOn?: (photoId: string) => Promise<Preview>;
  /** The shape of the person's own it is. */
  own?: CustomShapePreset;
  /** What of the library it is. */
  kept?: LibraryEntry;
  /** Opens a screen of its own: there are no values to show for it yet. */
  screen?: boolean;
  /**
   * What it is on while a part of the photo is selected: `here`: it can
   * change only that part; `whole`: all of the photo, whatever is selected
   * (its tile says so); `placed`: neither, it is laid where it is put.
   */
  on: 'here' | 'whole' | 'placed';
  /** Adds it; `here`: only on what is selected. Whether something is there now. */
  add: (
    photoId: string,
    at?: DropPoint,
    here?: boolean,
  ) => boolean | Promise<boolean>;
};

export type AddTab = {
  id: string;
  name: string;
  items: AddItem[];
  /** Its items under headings, to go to from a row over them. */
  groups?: { id: string; name: string; items: AddItem[] }[];
};

/**
 * Before adding: nothing selected, so the new thing gets a layer of its
 * own rather than going onto the selected one (doc's
 * `addLayer` puts it on a selected layer).
 */
function fresh(photoId: string): Photo | undefined {
  const store = usePhotoStore.getState();
  store.select(photoId, { kind: 'output' });
  // Those picked together go too: Delete is for what is added now.
  usePicked.getState().clear();
  return usePhotoStore.getState().photos[photoId];
}

/** A box moved so its middle is at `at`. */
const centeredAt = (box: Placement, at?: DropPoint): Placement =>
  at ? { ...box, x: at.x - box.width / 2, y: at.y - box.height / 2 } : box;

/** A square box a third of the photo's shorter side, in the middle. */
function squareBox(photo: Photo): Placement {
  const { width, height } = layerFrame(photo);
  const side = Math.min(width, height) / 3;
  const w = side / width;
  const h = side / height;
  return { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h, rotation: 0 };
}

function addPlaced(
  photoId: string,
  choice: { toolId: string; name: string; values?: FormValues },
  box: (photo: Photo) => Placement,
  at?: DropPoint,
): boolean {
  const photo = fresh(photoId);
  return (
    !!photo &&
    !!addLayer(photo, {
      ...choice,
      values: { ...choice.values, placement: centeredAt(box(photo), at) },
    })
  );
}

/** Adds a menu's layer on top, on a layer of its own. */
function addOnTop(
  photoId: string,
  choice: Pick<LayerChoice, 'toolId' | 'name' | 'values'>,
): boolean {
  const photo = fresh(photoId);
  return !!photo && !!addLayer(photo, choice);
}

/** Adds one that changes only what is selected, and shows its values. */
async function addHere(
  photoId: string,
  { toolId, values }: Pick<LayerChoice, 'toolId' | 'values'>,
): Promise<boolean> {
  const added = await layHere(photoId, { toolId, values });
  if (added) showMade(photoId);
  return added;
}

/** Lays one over what is selected of the layers, or `here`: only on what is selected of the photo. */
const lay = (
  photoId: string,
  choice: Pick<LayerChoice, 'toolId' | 'values'>,
  here?: boolean,
) => (here ? addHere(photoId, choice) : addOver(photoId, choice));

/** The names of a layer's own choices (Mosaic, Oil …), by its settings. */
const optionsOf = (kind: string): string[] =>
  Object.entries(getLayerSpec(kind)?.props ?? {}).flatMap(([key, prop]) =>
    prop.type === 'select' && !(key in REGION_PROPS)
      ? prop.options.map((option) => option.label)
      : [],
  );

/** How big each text shows on its tile: a title big, a label small. */
const TILE_SIZE: Record<string, number> = {
  'big-title': 30,
  subtitle: 20,
  body: 13,
  quote: 22,
  label: 13,
  date: 14,
  handwritten: 28,
  'outline-title': 28,
};

const textItems: AddItem[] = textPresets.map((preset) => ({
  id: `text:${preset.id}`,
  kind: 'text',
  name: preset.name,
  words: WORDS.text,
  font: {
    text: String(preset.values.text ?? ''),
    font: preset.values.font,
    weight: preset.values.weight,
    uppercase: preset.values.uppercase === true,
    letterSpacing: Number(preset.values.letterSpacing ?? 0),
    size: TILE_SIZE[preset.id] ?? 20,
  },
  draggable: true,
  on: 'placed',
  add: (photoId, at) =>
    addPlaced(
      photoId,
      { toolId: 'layer:text', name: preset.name, values: preset.values },
      () => preset.values.placement as Placement,
      at,
    ),
}));

/** The shapes: the Add layer menu's, a pen's path left out (no pen here). */
const shapeChoices: LayerChoice[] = [
  ...(layerMenu.find((group) => group.label === 'Shape')?.items ?? []).filter(
    (choice) => choice.toolId === 'layer:shape',
  ),
  {
    id: 'shape:rounded',
    label: msg('Rounded rectangle'),
    name: msg('Rounded rectangle'),
    icon: SquareIcon,
    toolId: 'layer:shape',
    values: { shape: 'rect', radius: 20 },
  },
].slice(0, 8);

const shapeItems: AddItem[] = shapeChoices.map((choice) => ({
  id: `shape:${choice.id}`,
  kind: 'shape',
  name: choice.label,
  words: WORDS.shape,
  icon: choice.icon,
  draggable: true,
  on: 'placed',
  add: (photoId, at) =>
    addPlaced(
      photoId,
      { toolId: choice.toolId, name: choice.name, values: choice.values },
      squareBox,
      at,
    ),
}));

/** A shape the person kept. */
const ownShapeItem = (shape: CustomShapePreset): AddItem => ({
  id: `${SHAPE_ID}${shape.id}`,
  kind: 'path',
  name: shape.name,
  own: shape,
  words: WORDS.shape,
  icon: shapeIcon(shape),
  draggable: true,
  on: 'placed',
  add: (photoId, at) =>
    addPlaced(
      photoId,
      { toolId: 'layer:path', name: shape.name, values: shapeValues(shape) },
      (photo) => shapeBox(photo, shape),
      at,
    ),
});

/** Those of this device and the photo's own. */
export const ownShapeItems = (...of: Parameters<typeof shapesFor>): AddItem[] =>
  shapesFor(...of).map(ownShapeItem);

/** A graph's box: as wide as it is easy to read, whatever the photo's shape. */
function graphBox(photo: Photo): Placement {
  const { width, height } = layerFrame(photo);
  const wide = Math.min(width * 0.6, height * 1.05);
  const w = wide / width;
  const h = wide / 1.5 / height;
  return { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h, rotation: 0 };
}

const graphItem: AddItem = {
  id: 'shape:graph',
  kind: 'graph',
  name: msg('Graph'),
  words: WORDS.graph,
  icon: ChartColumnIcon,
  draggable: true,
  on: 'placed',
  options: optionsOf('graph'),
  add: (photoId, at) =>
    addPlaced(
      photoId,
      {
        toolId: 'layer:graph',
        name: msg('Graph'),
        // Its words need something to be read on, whatever is under it.
        values: { background: '#ffffff' },
      },
      graphBox,
      at,
    ),
};

/** The menu's groups the sheet takes as they are: Fill, Adjustment, Effect. */
const menuItems = (group: string): LayerChoice[] =>
  layerMenu.find(({ label }) => label === group)?.items ?? [];

const kindOf = ({ toolId }: Pick<LayerChoice, 'toolId'>) =>
  toolId.slice('layer:'.length);

/** A tile of the Images tab that puts a menu's layer on top as it is; a color, a gradient or a pattern on what is selected alone where that is asked for. */
const onTop = (choice: LayerChoice, on: AddItem['on'] = 'placed'): AddItem => {
  const kind = kindOf(choice);
  return {
    id: `image:${kind}`,
    kind,
    name: choice.name,
    icon: choice.icon,
    draggable: false,
    words: WORDS[kind],
    options: optionsOf(kind),
    on,
    add: (photoId, _, here) =>
      here ? addHere(photoId, choice) : addOnTop(photoId, choice),
  };
};

const imageItems: AddItem[] = [
  {
    id: 'image:file',
    kind: 'image',
    name: msg('From your files'),
    icon: ImagePlusIcon,
    draggable: false,
    on: 'placed',
    words: WORDS.image,
    add: async (photoId) => {
      const photo = fresh(photoId);
      return !!photo && !!(await placePictureFromPicker(photo));
    },
  },
  {
    id: 'image:photo',
    kind: 'image',
    name: msg('Another open photo'),
    icon: ImageIcon,
    draggable: true,
    on: 'placed',
    words: WORDS.image,
    needs: 'photo',
    add: (photoId, at) => {
      const other = otherPhoto(photoId);
      return (
        !!other &&
        addPlaced(
          photoId,
          {
            toolId: 'layer:image',
            name: msg('Image'),
            values: { photos: [other] },
          },
          squareBox,
          at,
        )
      );
    },
  },
  {
    id: 'image:paste',
    name: msg('Paste'),
    icon: ClipboardPasteIcon,
    draggable: false,
    on: 'placed',
    add: () => {
      toast.add({
        type: 'info',
        title: translate('Press ⌘V to paste a picture'),
        description: translate('It goes on the photo as a layer.'),
      });
      return false;
    },
  },
  {
    id: 'image:cutout',
    kind: 'cutout',
    name: msg('Cut out the subject'),
    icon: ScissorsIcon,
    draggable: false,
    on: 'whole',
    words: WORDS.cutout,
    add: (photoId) => !!ensurePhotoStep(photoId, PHOTO_LAYERS.cutout),
  },
  // By their full names: the menu says them under its Fill heading.
  ...menuItems('Fill').map((choice) =>
    onTop(
      { ...choice, name: getTool(choice.toolId)?.name ?? choice.name },
      'here',
    ),
  ),
  {
    id: 'image:brush',
    kind: 'paint',
    name: msg('Brush'),
    icon: BrushIcon,
    draggable: false,
    on: 'placed',
    words: WORDS.paint,
    add: (photoId) => {
      const added = addOnTop(photoId, {
        toolId: 'layer:paint',
        name: msg('Paint'),
        values: { strokes: [] },
      });
      if (added) takeTool(photoId, 'brush');
      return added;
    },
  },
  {
    id: 'image:frame',
    kind: 'border',
    name: msg('Frame'),
    icon: FrameIcon,
    draggable: false,
    on: 'whole',
    words: WORDS.border,
    add: (photoId) =>
      addOnTop(photoId, { toolId: 'layer:border', name: msg('Frame') }),
  },
  ...menuItems('Text & image')
    .filter((choice) => kindOf(choice) === 'board')
    .map((choice) => onTop(choice)),
  {
    // Opens a screen of its own: the resize, and the upscale in it.
    id: 'image:size',
    kind: 'resize',
    name: msg('Image size'),
    icon: ScalingIcon,
    draggable: false,
    on: 'whole',
    words: WORDS.resize,
    screen: true,
    add: (photoId) => {
      openImageSize(photoId);
      return true;
    },
  },
  {
    id: 'image:framing',
    kind: 'framing',
    name: msg('Product photo frame'),
    icon: getTool(FRAMING_TOOL)?.icon,
    draggable: false,
    on: 'whole',
    words: WORDS.framing,
    add: (photoId) => addOwnPicture(photoId, FRAMING_TOOL),
  },
  {
    id: 'image:trim',
    kind: 'trim',
    name: msg('Trim'),
    icon: getTool('layer:trim')?.icon,
    draggable: false,
    on: 'whole',
    words: WORDS.trim,
    options: optionsOf('trim'),
    // A JPEG has nothing clear to trim: its edges are one color.
    add: (photoId) =>
      addOwnPicture(
        photoId,
        'layer:trim',
        usePhotoStore.getState().photos[photoId]?.source.blob.type ===
          'image/jpeg'
          ? { by: 'top-left' }
          : undefined,
      ),
  },
  {
    id: 'image:content-aware-scale',
    kind: 'content-aware-scale',
    name: msg('Content-aware scale'),
    icon: getTool('layer:content-aware-scale')?.icon,
    draggable: false,
    on: 'whole',
    words: WORDS['content-aware-scale'],
    add: (photoId) => addOwnPicture(photoId, 'layer:content-aware-scale'),
  },
];

type OverGroup = 'Adjustment' | 'Effect';

/** What the sheet keeps of an adjustment or effect: `effect:blur`. */
const overId = (group: OverGroup, kind: string) =>
  `${group.toLowerCase()}:${kind}`;

/**
 * Match color starts with the first of the other open photos; alone, it
 * takes the color cast off until one is picked. Null: as its layer starts.
 */
const matchValues = (photoId: string): FormValues | undefined =>
  hasOther(photoId) ? undefined : { neutralize: true };

/** Its tile, as it goes in: that photo drawn first, whose colors are read. */
async function matchPreview(photoId: string): Promise<Preview> {
  const other = otherPhoto(photoId);
  if (!other) return { toolId: MATCH_TOOL, values: matchValues(photoId) };
  await usePhotoStore.getState().computePhoto(other);
  return { toolId: MATCH_TOOL, values: { photos: [other] } };
}

/**
 * The LUTs, open to pick one from for the place the sheet would lay it at:
 * its layer comes with the one picked.
 */
async function addLut(
  photoId: string,
  _?: DropPoint,
  here?: boolean,
): Promise<boolean> {
  const { photos } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return false;
  if (here) {
    const place = await placeOnSelected(photoId, await aimedAt(photo));
    if (place) pickLutFor(photoId, { kind: 'new', ...place });
    return !!place;
  }
  pickLutFor(photoId, lutTarget(photo, await isBlankBottom(photo)));
  return true;
}

/**
 * What its lens did to the photo, undone: the photo's own, whatever is
 * selected, and picked when pressed again. With no photo under the layers,
 * laid over them as any other.
 */
async function addLens(photoId: string, toolId: string): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  return (await isBlankBottom(photo))
    ? addOver(photoId, { toolId })
    : addOwnPicture(photoId, toolId);
}

/** What a blur by depth is found with. */
const DEPTH_MODELS = itemsOf('blur-depth');

/**
 * A blur by depth, laid over what is selected with what is in focus found
 * first. Without the model on this device, the photo's values open where
 * it is to be got, and it goes in once it is here.
 */
async function addDepthBlur(photoId: string): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  const { selection } = photo;
  if (!(await modelsHere(DEPTH_MODELS))) showPhotoValues(photoId);
  void addFocused(photoId, (now, others) =>
    addOverEdit(
      { ...now, selection },
      { toolId: BLUR_TOOL, values: { method: 'depth' } },
      others,
    ),
  ).then((added) => {
    if (!added) return;
    usePicked.getState().clear();
    takeFirstTool(photoId, 'depth');
  });
  return true;
}

/** Lays a blur over the selection, with the tool it is placed by in hand. */
const addPlacedBlur =
  (method: string): AddItem['add'] =>
  async (photoId, _, here) => {
    const added = await lay(
      photoId,
      {
        toolId: BLUR_TOOL,
        values: filterValues(photoId, 'blur', blurVariant(method)),
      },
      here,
    );
    if (added) takeFirstTool(photoId, method);
    return added;
  };

/**
 * A flame, on a layer of its own: along the path or the outline picked as
 * it is added, its line its own from then on; else where its layer has it.
 */
function addFlame(
  photoId: string,
  choice: Pick<LayerChoice, 'toolId' | 'name' | 'values'>,
): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  const path =
    photo?.selection.kind === 'step' &&
    lineOnPicture(photo, photo.selection.stepId, layerFrame(photo));
  return addOnTop(photoId, {
    ...choice,
    values: { ...choice.values, ...(path ? { path } : {}) },
  });
}

const blurVariant = (method: string) =>
  layerVariants('blur').find(({ value }) => value === method);

/** What an adjustment does here beside being laid over the photo, by its kind, or by the thing of it (`blur:depth`). */
const OWN_WAY: Readonly<Record<string, Partial<AddItem>>> = {
  'lens-correction': {
    on: 'whole',
    add: (photoId) => addLens(photoId, LENS_TOOL),
  },
  'wide-angle': {
    on: 'whole',
    add: (photoId) => addLens(photoId, WIDE_ANGLE_TOOL),
  },
  lut: { screen: true, add: addLut },
  // How far things are is asked of the whole photo.
  'blur:depth': { on: 'whole', add: addDepthBlur },
  'blur:field': { add: addPlacedBlur('field') },
  'blur:path': { add: addPlacedBlur('path') },
  match: {
    previewOn: matchPreview,
    add: (photoId, _, here) =>
      lay(photoId, { toolId: MATCH_TOOL, values: matchValues(photoId) }, here),
  },
};

/** What each layer of the menu does, one each, in the order the sheet shows them; the layer itself when that is one thing. */
const thingsOf = (kind: string): (LayerVariant | undefined)[] => {
  const variants = layerVariants(kind);
  if (!variants.length) return [undefined];
  return kind === 'blur'
    ? BLUR_METHODS.flatMap((method) =>
        variants.filter(({ value }) => value === method),
      )
    : variants;
};

/** The menu's adjustments or effects, but those another screen or tab adds: a tile for each thing they do. */
const overItems = (group: OverGroup): AddItem[] =>
  menuItems(group)
    .filter((choice) => {
      const kind = kindOf(choice);
      return !isElsewhere(kind) && !isFilter(kind);
    })
    .flatMap((choice) =>
      thingsOf(kindOf(choice)).map((variant) =>
        overItem(group, choice, variant),
      ),
    );

/** The menu's entry a filter's layer is, and the group it is in. */
const filterChoices = new Map(
  (['Adjustment', 'Effect'] as const).flatMap((group) =>
    menuItems(group)
      .filter((choice) => isFilter(kindOf(choice)))
      .map((choice) => [kindOf(choice), { group, choice }] as const),
  ),
);

/**
 * A filter's values as it goes on this photo: what its tile says it does,
 * its sizes grown with the photo. Displace moves the photo by another one:
 * alone, by the picture under it.
 */
function filterValues(
  photoId: string,
  kind: string,
  variant?: LayerVariant,
): FormValues | undefined {
  const photo = usePhotoStore.getState().photos[photoId];
  const { width, height } = photo ? layerFrame(photo) : { width: 0, height: 0 };
  const values = {
    ...(variant && { [variant.prop]: variant.value }),
    ...startValues(kind, variant?.value, Math.max(width, height)),
    ...(kind === 'displace' && !hasOther(photoId) && { from: 'under' }),
  };
  return Object.keys(values).length ? values : undefined;
}

/** A tile for a layer of the menu, or for one of the things it does. */
function overItem(
  group: OverGroup,
  { toolId, name, icon, values }: LayerChoice,
  variant?: LayerVariant,
): AddItem {
  const kind = kindOf({ toolId });
  const id = overId(group, kind);
  const key = variant ? `${kind}:${variant.value}` : kind;
  const sample = sampleOf(kind, variant?.value);
  return {
    id: variant ? `${id}:${variant.value}` : id,
    kind,
    name: variant?.name ?? name,
    icon,
    draggable: false,
    words: [WORDS[key], variant && WORDS[kind]].flatMap((each) => each ?? []),
    options: variant ? [variant.label] : optionsOf(kind),
    of: variant && name,
    preview: sample && {
      toolId,
      values: {
        ...values,
        ...(variant && {
          [variant.prop]: variant.value,
          ...startValues(kind, variant.value, 0),
        }),
        ...sample,
      },
    },
    ...(layerIs(kind, 'content')
      ? {
          // A thing of its own, not a change of what is under it.
          on: 'placed',
          add: (photoId) =>
            (kind === 'flame' ? addFlame : addOnTop)(photoId, {
              toolId,
              name: variant?.name ?? name,
              values: { ...values, ...filterValues(photoId, kind, variant) },
            }),
        }
      : {
          on: 'here',
          add: (photoId, _, here) =>
            lay(
              photoId,
              {
                toolId,
                values: { ...values, ...filterValues(photoId, kind, variant) },
              },
              here,
            ),
        }),
    ...OWN_WAY[key],
  };
}

/** A tile of the Filters tab. */
function filterItem(kind: string, variant?: LayerVariant): AddItem {
  const found = filterChoices.get(kind);
  if (!found) throw new Error(`"${kind}" is not on the menu.`);
  return overItem(found.group, found.choice, variant);
}

const filterGroups = FILTER_GROUPS.map((group) => ({
  id: group.id,
  name: group.name,
  items: tilesOf(group).map(({ kind, variant }) => filterItem(kind, variant)),
}));

/** The way to a RAW photo's settings by their name: nothing is added. */
const rawItem: AddItem = {
  id: 'adjustment:raw',
  kind: 'raw',
  name: msg('Camera RAW'),
  icon: getTool('layer:raw')?.icon,
  draggable: false,
  words: WORDS.raw,
  needs: 'raw',
  on: 'whole',
  add: (photoId) => {
    showPhotoValues(photoId);
    return true;
  },
};

/**
 * Colors for a black-and-white photo. No small picture of it: drawing one
 * would download its model for a look at the sheet.
 */
const colorizeItem: AddItem = {
  id: 'adjustment:colorize',
  kind: 'colorize',
  name: msg('Colorize'),
  icon: getTool('layer:colorize')?.icon,
  draggable: false,
  words: WORDS.colorize,
  on: 'here',
  add: (photoId, _, here) => lay(photoId, { toolId: 'layer:colorize' }, here),
};

/**
 * What a model does to the photo itself (its noise or its shake taken out):
 * the photo's own when it has none, under everything, else over what is
 * selected as any other. Without the model on this device, the photo's
 * values open where it is to be got. No small picture of it either.
 */
const ownModelItem = (model: OwnModel, group: string): AddItem => {
  const kind = model.toolId.slice('layer:'.length) as 'denoise' | 'deblur';
  return {
    id: `adjustment:${kind}`,
    kind,
    name: model.name,
    icon: getTool(model.toolId)?.icon,
    draggable: false,
    words: WORDS[kind],
    on: 'whole',
    async add(photoId) {
      const photo = usePhotoStore.getState().photos[photoId];
      if (!photo) return false;
      const choice = { toolId: model.toolId, values: { ...model.values } };
      if (ownStep(photo, model.toolId) || (await isBlankBottom(photo))) {
        return addOver(photoId, choice);
      }
      if (await modelsHere(model.items)) return addOwn(photoId, choice);
      showPhotoValues(photoId);
      setGroupsOpen(DEVELOP_FOLDS, [group], true);
      askOwnModel(model, photoId);
      return true;
    },
  };
};

/** The Add sheet's tabs. */
export const ADD_TABS: AddTab[] = [
  { id: 'text', name: msg('Text'), items: textItems },
  { id: 'shapes', name: msg('Shapes'), items: [...shapeItems, graphItem] },
  { id: 'images', name: msg('Images'), items: imageItems },
  {
    id: 'adjustments',
    name: msg('Adjustments'),
    items: [
      rawItem,
      ...overItems('Adjustment'),
      colorizeItem,
      ownModelItem(AI_NOISE, 'noise'),
      ownModelItem(AI_SHAKE, 'shake'),
    ],
  },
  { id: 'effects', name: msg('Effects'), items: overItems('Effect') },
  {
    id: 'filters',
    name: msg('Filters'),
    items: filterGroups.flatMap(({ items }) => items),
    groups: filterGroups,
  },
];

/** The first of the other open photos the person sees, not one only another photo reads. */
export function otherPhoto(photoId: string): string | undefined {
  return usePhotoStore.getState().tabs.find((id) => id !== photoId);
}

/** Whether another photo is open beside this one. */
export const hasOther = (photoId: string) => !!otherPhoto(photoId);

/** What a drag from the sheet carries. */
export const ADD_DRAG_TYPE = 'application/x-toollyst-add';

/** Every item, in the sheet's order: what the search looks through. */
export const ADD_ITEMS: AddItem[] = ADD_TABS.flatMap((tab) => tab.items);

const byId = new Map(ADD_ITEMS.map((item) => [item.id, item]));

/**
 * The item of an id, or, for a whole filter's (kept when it was one tile),
 * what its layer starts as.
 */
export function itemById(id: string): AddItem | undefined {
  if (id.startsWith(SHAPE_ID)) {
    const { photos, activeId } = usePhotoStore.getState();
    const { library } = photos[activeId ?? ''] ?? {};
    const shape = shapesFor(useOwnShapes.getState().shapes, library).find(
      (each) => `${SHAPE_ID}${each.id}` === id,
    );
    return shape && ownShapeItem(shape);
  }
  if (id.startsWith(LIBRARY_ID)) {
    const entries = useSharedLibrary.getState().entries ?? [];
    return libraryItems(
      entries.filter((each) => `${LIBRARY_ID}${each.id}` === id),
    )[0];
  }
  const kind = id.split(':')[1];
  return (
    byId.get(id) ?? (kind ? byId.get(`${id}:${startVariant(kind)}`) : undefined)
  );
}

/** What was added last, the newest first, each once. */
export const recentItems = (): AddItem[] => [
  ...new Map(
    recentIds().flatMap((id) => {
      const item = itemById(id);
      return item ? [[item.id, item] as const] : [];
    }),
  ).values(),
];

/** Adds an item, `here`: only on what is selected, where it can be; notes it as the last one used when something came of it. */
export async function addItem(
  photoId: string,
  item: AddItem,
  at?: DropPoint,
  here = false,
): Promise<boolean> {
  const added = await item.add(photoId, at, here && item.on === 'here');
  if (added) {
    noteRecent(item.id);
    if (!item.screen) showColumnForLayer();
  }
  return added;
}

/** Adds an item by its id, e.g. dropped on the photo at `at`. */
export function addItemById(photoId: string, id: string, at?: DropPoint) {
  const item = itemById(id);
  if (item) void addItem(photoId, item, at);
  return !!item;
}
