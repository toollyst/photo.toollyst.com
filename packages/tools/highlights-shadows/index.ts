import { defineTool } from '@photo/engine';
import { SunsetIcon } from 'lucide-react';

export const highlightsShadows = defineTool({
  id: 'highlights-shadows',
  slug: 'highlights-shadows',
  name: 'Highlights & Shadows',
  description:
    'Bring back detail in a bright sky or a dark face without changing the rest of the photo.',
  category: 'adjust',
  icon: SunsetIcon,
  keywords: [
    'highlights',
    'shadows',
    'whites',
    'blacks',
    'backlit',
    'overexposed',
    'underexposed',
    'recover',
    'dynamic range',
  ],
  // Starts with a gentle recovery of both ends, so an opened photo shows it.
  layers: [
    { id: 'tone', kind: 'tone', props: { highlights: -40, shadows: 40 } },
  ],
  fields: {
    highlights: { bind: 'tone.highlights' },
    shadows: { bind: 'tone.shadows' },
    whites: { bind: 'tone.whites' },
    blacks: { bind: 'tone.blacks' },
  },
  summarize: (values) => {
    const changed = Object.entries(values)
      .filter(([, value]) => value !== 0)
      .map(([key, value]) => `${key} ${Number(value) > 0 ? '+' : ''}${value}`);
    return changed.join(' · ') || 'No change';
  },
});
