import type { PHOTO_FILTERS } from '../../adjust/channels';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const FILTER_LABELS: Record<keyof typeof PHOTO_FILTERS, string> = {
  'warming-85': 'Warming filter (85)',
  'warming-lba': 'Warming filter (LBA)',
  'warming-81': 'Warming filter (81)',
  'cooling-80': 'Cooling filter (80)',
  'cooling-lbb': 'Cooling filter (LBB)',
  'cooling-82': 'Cooling filter (82)',
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  cyan: 'Cyan',
  blue: 'Blue',
  violet: 'Violet',
  magenta: 'Magenta',
  sepia: 'Sepia',
  'deep-red': 'Deep red',
  'deep-blue': 'Deep blue',
  'deep-emerald': 'Deep emerald',
  'deep-yellow': 'Deep yellow',
  underwater: 'Underwater',
};

export const photoFilter = defineLayer({
  kind: 'photo-filter',
  label: 'Photo filter',
  description:
    'Puts a colored lens filter over the photo, like a warming or cooling filter on a camera.',
  role: 'pixel',
  keepsScene: true,
  props: {
    filter: prop.select({
      label: 'Filter',
      default: 'warming-85',
      options: [
        ...Object.entries(FILTER_LABELS).map(([value, label]) => ({
          value,
          label,
        })),
        { value: 'custom', label: 'Custom color' },
      ],
    }),
    color: prop.color({
      label: 'Color',
      default: '#ec8a00',
      visible: (values) => values.filter === 'custom',
    }),
    density: prop.number({
      label: 'Density',
      hint: 'How strong the filter is.',
      default: 25,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    preserveLuminosity: prop.boolean({
      label: 'Preserve luminosity',
      hint: 'Keeps the photo as bright as it was; off, the filter darkens it like a real one.',
      default: true,
    }),
  },
});
