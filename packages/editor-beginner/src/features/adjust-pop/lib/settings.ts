import { ownStep } from '@photo/doc';
import { msg, type Photo } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  CircleDotIcon,
  ContrastIcon,
  DropletIcon,
  MoonIcon,
  PaletteIcon,
  SunIcon,
  SunMediumIcon,
  ThermometerIcon,
} from 'lucide-react';

import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';

/** Each setting: the photo's layer it belongs to, and its prop. */
export const SETTINGS = [
  {
    id: 'brightness',
    name: msg('Brightness'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.brightness',
    icon: SunIcon,
  },
  {
    id: 'contrast',
    name: msg('Contrast'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.contrast',
    icon: ContrastIcon,
  },
  {
    id: 'highlights',
    name: msg('Highlights'),
    layer: PHOTO_LAYERS.tone,
    path: 'layer.highlights',
    icon: SunMediumIcon,
  },
  {
    id: 'shadows',
    name: msg('Shadows'),
    layer: PHOTO_LAYERS.tone,
    path: 'layer.shadows',
    icon: MoonIcon,
  },
  {
    id: 'temperature',
    name: msg('Warmth'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.temperature',
    icon: ThermometerIcon,
  },
  {
    id: 'tint',
    name: msg('Tint'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.tint',
    icon: DropletIcon,
  },
  {
    id: 'saturation',
    name: msg('Saturation'),
    layer: PHOTO_LAYERS.adjust,
    path: 'layer.saturation',
    icon: PaletteIcon,
  },
  {
    id: 'amount',
    name: msg('Vignette'),
    layer: PHOTO_LAYERS.vignette,
    path: 'layer.amount',
    icon: CircleDotIcon,
  },
] as const;

/** The photo's layers these settings belong to, reset together. */
export const RESET = [
  PHOTO_LAYERS.adjust,
  PHOTO_LAYERS.tone,
  PHOTO_LAYERS.vignette,
];

/** A setting's value: the photo's own layer's, or nothing changed while there is none. */
export function settingValue(photo: Photo, layer: string, id: string): number {
  const step = ownStep(photo, layer);
  const found = step ? getTool(step.toolId) : undefined;
  return found && step ? Number(valuesOf(found, step)[id] ?? 0) : 0;
}
