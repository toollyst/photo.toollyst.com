import { defineTool, prop } from '@photo/engine';
import { Grid3x3Icon } from 'lucide-react';

const SHAPES: Record<string, [number, number] | null> = {
  '1:1': [1, 1],
  '4:5': [4, 5],
  '3:4': [3, 4],
  keep: null,
};

export const gridSplit = defineTool({
  id: 'grid-split',
  slug: 'grid-split',
  name: 'Split Image into Grid',
  description:
    'Cut one photo into a grid of tiles, such as a 3 × 3 Instagram profile grid, and download them numbered in order.',
  category: 'combine',
  icon: Grid3x3Icon,
  keywords: [
    'instagram grid',
    'grid maker',
    '3x3',
    'split image',
    'tiles',
    'puzzle feed',
  ],
  layers: [
    { id: 'crop', kind: 'crop' },
    { id: 'cut', kind: 'split', props: { columns: 3, rows: 3 } },
  ],
  fields: {
    columns: { bind: 'cut.columns' },
    rows: { bind: 'cut.rows' },
    shape: {
      prop: prop.select({
        label: 'Tile shape',
        hint: 'Instagram profiles show tiles as 3:4. Keep the photo’s shape to split it as it is.',
        default: '1:1',
        options: [
          { value: '1:1', label: '1:1' },
          { value: '4:5', label: '4:5' },
          { value: '3:4', label: '3:4' },
          { value: 'keep', label: 'Keep shape' },
        ],
      }),
      apply: (value, set, values) => {
        const shape = SHAPES[String(value)];
        const columns = Math.round(Number(values.columns));
        const rows = Math.round(Number(values.rows));
        set(
          'crop.aspect',
          shape ? `${columns * shape[0]}:${rows * shape[1]}` : 'free',
        );
      },
    },
    area: {
      bind: 'crop.area',
      hint: 'Drag the frame to choose the part of the photo to split.',
    },
  },
  summarize: (values, t) =>
    t('{columns} × {rows} tiles', {
      columns: values.columns as number,
      rows: values.rows as number,
    }),
});
