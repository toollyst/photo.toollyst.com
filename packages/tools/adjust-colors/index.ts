import { defineTool } from '@photo/engine';
import { SunMediumIcon } from 'lucide-react';

const LABELS: Record<string, string> = {
  exposure: 'exposure',
  brightness: 'brightness',
  contrast: 'contrast',
  saturation: 'saturation',
  vibrance: 'vibrance',
  temperature: 'warmth',
  tint: 'tint',
};

export const adjustColors = defineTool({
  id: 'adjust-colors',
  slug: 'adjust-colors',
  name: 'Adjust Light & Color',
  description:
    'Fix a dark, flat or off-color photo with exposure, contrast, saturation and white balance sliders.',
  category: 'adjust',
  icon: SunMediumIcon,
  keywords: [
    'brightness',
    'contrast',
    'saturation',
    'exposure',
    'white balance',
    'warmth',
    'vibrance',
  ],
  layers: [{ id: 'light', kind: 'adjust' }],
  fields: {
    exposure: { bind: 'light.exposure' },
    brightness: { bind: 'light.brightness' },
    contrast: { bind: 'light.contrast' },
    saturation: { bind: 'light.saturation' },
    vibrance: { bind: 'light.vibrance' },
    temperature: { bind: 'light.temperature' },
    tint: { bind: 'light.tint' },
  },
  summarize: (values) => {
    const changed = Object.entries(values)
      .filter(([, value]) => value !== 0)
      .map(
        ([key, value]) =>
          `${LABELS[key] ?? key} ${Number(value) > 0 ? '+' : ''}${value}`,
      );
    return changed.join(' · ') || 'No change';
  },
});
