import { type OwnValue, ownStep } from '@photo/doc';
import { msg, type Photo } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';

/** Each setting: the photo's layer it belongs to, and its prop. */
export const SETTINGS = [
  {
    id: 'brightness',
    name: msg('Brightness'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.brightness',
  },
  {
    id: 'contrast',
    name: msg('Contrast'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.contrast',
  },
  {
    id: 'highlights',
    name: msg('Highlights'),
    layer: PHOTO_LAYERS.tone,
    path: 'layer.highlights',
  },
  {
    id: 'shadows',
    name: msg('Shadows'),
    layer: PHOTO_LAYERS.tone,
    path: 'layer.shadows',
  },
  {
    id: 'temperature',
    name: msg('Warmth'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.temperature',
  },
  {
    id: 'tint',
    name: msg('Tint'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.tint',
  },
  {
    id: 'saturation',
    name: msg('Saturation'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.saturation',
  },
  {
    id: 'amount',
    name: msg('Vignette'),
    layer: PHOTO_LAYERS.vignette,
    path: 'layer.amount',
  },
] as const;

/** What the settings start at, reset together. */
export const RESET: OwnValue[] = SETTINGS.map(({ id, layer }) => ({
  toolId: layer,
  key: id,
  value: 0,
}));

/** A setting's value: the photo's own layer's, or nothing changed while there is none. */
export function settingValue(photo: Photo, layer: string, id: string): number {
  const step = ownStep(photo, layer);
  const found = step ? getTool(step.toolId) : undefined;
  return found && step ? Number(valuesOf(found, step)[id] ?? 0) : 0;
}
