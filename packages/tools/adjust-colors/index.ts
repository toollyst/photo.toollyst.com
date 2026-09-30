import { defineTool } from '@photo/engine';
import { SunMediumIcon } from 'lucide-react';

const LABELS: Record<string, string> = {
  exposure: 'exposure',
  brightness: 'brightness',
  contrast: 'contrast',
  highlights: 'highlights',
  shadows: 'shadows',
  whites: 'whites',
  blacks: 'blacks',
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
    'Fix a dark, flat or off-color photo with exposure, contrast, highlights, shadows, saturation and white balance sliders.',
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
    'highlights',
    'shadows',
  ],
  layers: [
    { id: 'light', kind: 'adjust' },
    { id: 'tone', kind: 'tone' },
  ],
  fields: {
    exposure: { bind: 'light.exposure' },
    brightness: { bind: 'light.brightness' },
    contrast: { bind: 'light.contrast' },
    highlights: { bind: 'tone.highlights' },
    shadows: { bind: 'tone.shadows' },
    whites: { bind: 'tone.whites' },
    blacks: { bind: 'tone.blacks' },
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
