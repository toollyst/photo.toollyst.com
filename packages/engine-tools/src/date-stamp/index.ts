import { defineTool } from '@photo/engine';
import { CalendarDaysIcon } from 'lucide-react';

import { todayStamp } from '../labels';

export const dateStamp = defineTool({
  id: 'date-stamp',
  slug: 'date-stamp',
  name: 'Add Date Stamp',
  description:
    'Add an orange film camera date stamp to the corner of a photo, with any date you like.',
  category: 'text',
  icon: CalendarDaysIcon,
  keywords: [
    'date stamp',
    'timestamp',
    'film date',
    'digicam date',
    'date on photo',
  ],
  layers: [
    {
      id: 'stamp',
      kind: 'text',
      props: {
        text: todayStamp(),
        font: 'mono',
        weight: 700,
        size: 5,
        color: '#ff9a3c',
        position: 'bottom-right',
        margin: 4,
        shadow: true,
      },
    },
  ],
  fields: {
    text: { bind: 'stamp.text', label: 'Date', hint: 'Type any date or text.' },
    size: { bind: 'stamp.size' },
    color: { bind: 'stamp.color' },
    position: {
      bind: 'stamp.position',
      options: [
        { value: 'bottom-right', label: 'Bottom right' },
        { value: 'bottom-left', label: 'Bottom left' },
        { value: 'top-right', label: 'Top right' },
        { value: 'top-left', label: 'Top left' },
      ],
    },
  },
  summarize: (values) => String(values.text),
});
