import {
  addLayer,
  addLayerPreset,
  layerFrame,
  msg,
  type Photo,
  placePictureFromPicker,
  translate,
  usePhotoStore,
} from '@photo/editor';
import type { FormValues, Placement } from '@photo/engine';
import {
  type LayerChoice,
  layerMenu,
  layerPresets,
  textPresets,
} from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';
import {
  BrushIcon,
  ClipboardPasteIcon,
  FrameIcon,
  ImageIcon,
  ImagePlusIcon,
  PaintBucketIcon,
  ScissorsIcon,
  SquareIcon,
  SwatchBookIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';

import { ensurePhotoStep, PHOTO_TOOLS } from '../../../shared/lib/photo-tools';
import { useBeginner } from '../../../shared/model/beginner';

/** A point on the photo, 0–1 of the picture: where a dragged item lands. */
export type DropPoint = { x: number; y: number };

export type AddItem = {
  id: string;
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
  add: (photoId: string, at?: DropPoint) => void;
};

export type AddTab = { id: string; name: string; items: AddItem[] };

/**
 * Before adding: nothing selected, so the new thing gets a layer of its
 * own rather than going onto the selected one (engine-director's
 * `addLayer` puts it on a selected layer).
 */
function fresh(photoId: string): Photo | undefined {
  const store = usePhotoStore.getState();
  store.select(photoId, { kind: 'output' });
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
) {
  const photo = fresh(photoId);
  if (!photo) return;
  addLayer(photo, {
    ...choice,
    values: { ...choice.values, placement: centeredAt(box(photo), at) },
  });
}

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
  name: preset.name,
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
  name: choice.label,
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

const readyItems: AddItem[] = layerPresets.slice(0, 8).map((preset) => ({
  id: `ready:${preset.id}`,
  name: preset.name,
  icon: preset.icon,
  draggable: true,
  add: (photoId) => {
    const photo = fresh(photoId);
    if (photo) addLayerPreset(photo, preset);
  },
}));

const fill = (kind: 'fill' | 'gradient') =>
  layerMenu
    .find((group) => group.label === 'Fill')
    ?.items.find((choice) => choice.toolId === `layer:${kind}`);

const imageItems: AddItem[] = [
  {
    id: 'image:file',
    name: msg('From your files'),
    icon: ImagePlusIcon,
    draggable: false,
    add: (photoId) => {
      const photo = fresh(photoId);
      if (photo) void placePictureFromPicker(photo);
    },
  },
  {
    id: 'image:photo',
    name: msg('Another open photo'),
    icon: ImageIcon,
    draggable: true,
    add: (photoId, at) => {
      const { order } = usePhotoStore.getState();
      const other = order.find((id) => id !== photoId);
      if (!other) {
        toast.add({
          type: 'info',
          title: translate('Open another photo first'),
          description: translate('Then it can go on this one.'),
        });
        return;
      }
      addPlaced(
        photoId,
        {
          toolId: 'layer:image',
          name: msg('Image'),
          values: { photos: [other] },
        },
        squareBox,
        at,
      );
    },
  },
  {
    id: 'image:paste',
    name: msg('Paste'),
    icon: ClipboardPasteIcon,
    draggable: false,
    add: () =>
      toast.add({
        type: 'info',
        title: translate('Press ⌘V to paste a picture'),
        description: translate('It goes on the photo as a layer.'),
      }),
  },
  {
    id: 'image:cutout',
    name: msg('Cut out a person'),
    icon: ScissorsIcon,
    draggable: false,
    add: (photoId) => {
      ensurePhotoStep(photoId, PHOTO_TOOLS.cutout);
    },
  },
  {
    id: 'image:fill',
    name: msg('Color fill'),
    icon: PaintBucketIcon,
    draggable: false,
    add: (photoId) => {
      const choice = fill('fill');
      const photo = fresh(photoId);
      if (photo && choice) addLayer(photo, choice);
    },
  },
  {
    id: 'image:gradient',
    name: msg('Gradient'),
    icon: SwatchBookIcon,
    draggable: false,
    add: (photoId) => {
      const choice = fill('gradient');
      const photo = fresh(photoId);
      if (photo && choice) addLayer(photo, choice);
    },
  },
  {
    id: 'image:brush',
    name: msg('Brush'),
    icon: BrushIcon,
    draggable: false,
    add: (photoId) => {
      const photo = fresh(photoId);
      if (!photo) return;
      addLayer(photo, {
        toolId: 'layer:paint',
        name: msg('Paint'),
        values: { strokes: [] },
      });
      useBeginner.getState().setPainting(true);
    },
  },
  {
    id: 'image:frame',
    name: msg('Frame'),
    icon: FrameIcon,
    draggable: false,
    add: (photoId) => {
      const photo = fresh(photoId);
      if (photo) addLayer(photo, { toolId: 'add-border', name: msg('Frame') });
    },
  },
];

/** The Add sheet's tabs, four by two each. */
export const ADD_TABS: AddTab[] = [
  { id: 'text', name: msg('Text'), items: textItems },
  { id: 'shapes', name: msg('Shapes'), items: shapeItems },
  { id: 'ready-made', name: msg('Ready-made'), items: readyItems },
  { id: 'images', name: msg('Images'), items: imageItems },
];

/** What a drag from the sheet carries. */
export const ADD_DRAG_TYPE = 'application/x-toollyst-add';

/** Adds an item by its id, e.g. dropped on the photo at `at`. */
export function addItemById(photoId: string, id: string, at?: DropPoint) {
  for (const tab of ADD_TABS) {
    const item = tab.items.find((each) => each.id === id);
    if (item) {
      item.add(photoId, at);
      return true;
    }
  }
  return false;
}
