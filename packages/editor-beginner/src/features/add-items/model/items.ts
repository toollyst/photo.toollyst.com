import {
  addLayer,
  layerFrame,
  msg,
  type Photo,
  placePictureFromPicker,
  translate,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import {
  type FormValues,
  getLayerSpec,
  type Placement,
  REGION_PROPS,
} from '@photo/engine';
import {
  getTool,
  type LayerChoice,
  layerMenu,
  textPresets,
} from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';
import {
  BrushIcon,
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
} from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/beginner';
import { openImageSize } from '../../../shared/model/image-size';
import { addCameraRaw } from './camera-raw';
import { isElsewhere } from './elsewhere';
import { addFraming } from './framing';
import { addOver } from './over';
import { noteRecent } from './recent';
import { NO_PICTURE, SAMPLES } from './samples';
import { WORDS } from './words';

/** A point on the photo, 0–1 of the picture: where a dragged item lands. */
export type DropPoint = { x: number; y: number };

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
  /** Other words it is found by, commas between, in English. */
  words?: string;
  /** Its layer's own choices, found too. */
  options?: string[];
  /** What must be there first: another open photo, a camera RAW original. */
  needs?: 'photo' | 'raw';
  /** What its tile's small picture is drawn with; its icon without. */
  preview?: { toolId: string; values?: FormValues };
  /** Adds it; whether something is there now. */
  add: (photoId: string, at?: DropPoint) => boolean | Promise<boolean>;
};

export type AddTab = { id: string; name: string; items: AddItem[] };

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
  add: (photoId, at) =>
    addPlaced(
      photoId,
      { toolId: choice.toolId, name: choice.name, values: choice.values },
      squareBox,
      at,
    ),
}));

/** The menu's groups the sheet takes as they are: Fill, Adjustment, Effect. */
const menuItems = (group: string): LayerChoice[] =>
  layerMenu.find(({ label }) => label === group)?.items ?? [];

const kindOf = ({ toolId }: Pick<LayerChoice, 'toolId'>) =>
  toolId.slice('layer:'.length);

/** A tile of the Images tab that puts a menu's layer on top as it is. */
const onTop = (choice: LayerChoice): AddItem => {
  const kind = kindOf(choice);
  return {
    id: `image:${kind}`,
    kind,
    name: choice.name,
    icon: choice.icon,
    draggable: false,
    words: WORDS[kind],
    options: optionsOf(kind),
    add: (photoId) => addOnTop(photoId, choice),
  };
};

const imageItems: AddItem[] = [
  {
    id: 'image:file',
    kind: 'image',
    name: msg('From your files'),
    icon: ImagePlusIcon,
    draggable: false,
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
    words: WORDS.image,
    needs: 'photo',
    add: (photoId, at) => {
      const { order } = usePhotoStore.getState();
      const other = order.find((id) => id !== photoId);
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
    name: msg('Cut out a person'),
    icon: ScissorsIcon,
    draggable: false,
    words: WORDS.cutout,
    add: (photoId) => !!ensurePhotoStep(photoId, PHOTO_LAYERS.cutout),
  },
  // By their full names: the menu says them under its Fill heading.
  ...menuItems('Fill').map((choice) =>
    onTop({ ...choice, name: getTool(choice.toolId)?.name ?? choice.name }),
  ),
  {
    id: 'image:brush',
    kind: 'paint',
    name: msg('Brush'),
    icon: BrushIcon,
    draggable: false,
    words: WORDS.paint,
    add: (photoId) => {
      const added = addOnTop(photoId, {
        toolId: 'layer:paint',
        name: msg('Paint'),
        values: { strokes: [] },
      });
      if (added) useBeginner.getState().setPainting(true);
      return added;
    },
  },
  {
    id: 'image:frame',
    kind: 'border',
    name: msg('Frame'),
    icon: FrameIcon,
    draggable: false,
    words: WORDS.border,
    add: (photoId) =>
      addOnTop(photoId, { toolId: 'layer:border', name: msg('Frame') }),
  },
  ...menuItems('Text & image')
    .filter((choice) => kindOf(choice) === 'board')
    .map(onTop),
  {
    // Opens a screen of its own: the resize, and the upscale in it.
    id: 'image:size',
    kind: 'resize',
    name: msg('Image size'),
    icon: ScalingIcon,
    draggable: false,
    words: WORDS.resize,
    add: (photoId) => {
      openImageSize(photoId);
      return true;
    },
  },
  {
    id: 'image:framing',
    kind: 'framing',
    name: msg('Product photo frame'),
    icon: getTool('layer:framing')?.icon,
    draggable: false,
    words: WORDS.framing,
    add: addFraming,
  },
];

/** Displace moves the photo by another one: alone, by the picture under it. */
const startOf = (
  photoId: string,
  choice: LayerChoice,
): FormValues | undefined =>
  kindOf(choice) === 'displace' && !hasOther(photoId)
    ? { ...choice.values, from: 'under' }
    : choice.values;

/** The menu's adjustments or effects, but those another screen adds. */
const overItems = (group: 'Adjustment' | 'Effect'): AddItem[] =>
  menuItems(group)
    .filter((choice) => !isElsewhere(kindOf(choice)))
    .map((choice) => {
      const kind = kindOf(choice);
      const { toolId, values } = choice;
      return {
        id: `${group.toLowerCase()}:${kind}`,
        kind,
        name: choice.name,
        icon: choice.icon,
        draggable: false,
        words: WORDS[kind],
        options: optionsOf(kind),
        needs: kind === 'match' ? 'photo' : undefined,
        preview: NO_PICTURE.has(kind)
          ? undefined
          : { toolId, values: { ...values, ...SAMPLES[kind] } },
        add: (photoId) =>
          addOver(photoId, { toolId, values: startOf(photoId, choice) }),
      };
    });

/** The photo developed again from its camera data: a feature, not a menu's layer. */
const rawItem: AddItem = {
  id: 'adjustment:raw',
  kind: 'raw',
  name: msg('Camera RAW'),
  icon: getTool('layer:raw')?.icon,
  draggable: false,
  words: WORDS.raw,
  needs: 'raw',
  add: addCameraRaw,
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
  add: (photoId) => addOver(photoId, { toolId: 'layer:colorize' }),
};

/** The Add sheet's tabs. */
export const ADD_TABS: AddTab[] = [
  { id: 'text', name: msg('Text'), items: textItems },
  { id: 'shapes', name: msg('Shapes'), items: shapeItems },
  { id: 'images', name: msg('Images'), items: imageItems },
  {
    id: 'adjustments',
    name: msg('Adjustments'),
    items: [rawItem, ...overItems('Adjustment'), colorizeItem],
  },
  { id: 'effects', name: msg('Effects'), items: overItems('Effect') },
];

/** Whether another photo is open beside this one. */
export const hasOther = (photoId: string) =>
  usePhotoStore.getState().order.some((id) => id !== photoId);

/** What a drag from the sheet carries. */
export const ADD_DRAG_TYPE = 'application/x-toollyst-add';

/** Every item, in the sheet's order: what the search looks through. */
export const ADD_ITEMS: AddItem[] = ADD_TABS.flatMap((tab) => tab.items);

const byId = new Map(ADD_ITEMS.map((item) => [item.id, item]));

export const itemById = (id: string): AddItem | undefined => byId.get(id);

/** Adds an item, and notes it as the last one used when something came of it. */
export async function addItem(
  photoId: string,
  item: AddItem,
  at?: DropPoint,
): Promise<boolean> {
  const added = await item.add(photoId, at);
  if (added) noteRecent(item.id);
  return added;
}

/** Adds an item by its id, e.g. dropped on the photo at `at`. */
export function addItemById(photoId: string, id: string, at?: DropPoint) {
  const item = itemById(id);
  if (item) void addItem(photoId, item, at);
  return !!item;
}
