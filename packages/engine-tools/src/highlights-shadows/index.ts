import { defineTool } from '@photo/engine';
import { SunsetIcon } from 'lucide-react';

import { listChanges, signed } from '../labels';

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
  // The keys read as their own labels: highlights, shadows, whites, blacks.
  summarize: (values, t) =>
    listChanges(
      Object.entries(values)
        .filter(([, value]) => value !== 0)
        .map(([key, value]) => signed(t(key), value)),
      t,
    ),
});
