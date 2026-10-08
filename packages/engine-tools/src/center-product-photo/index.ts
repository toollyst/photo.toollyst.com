import { defineTool, prop } from '@photo/engine';
import { PackageIcon } from 'lucide-react';

/**
 * Main-image sizes from each marketplace's own help pages (checked
 * 2026-10-08). Amazon: a pure white background, the product 85% of the
 * image (the 7.5% margin), 1000+ px on the longest side for zoom; it names
 * no shape, so a square at 2000 px. Etsy: width and height 2000 px or more,
 * the first photo landscape or square. Naver Smartstore: 1000 × 1000 px.
 * Small photos are not blown up (Amazon asks not to).
 */
const MARKETS = [
  { id: 'amazon', label: 'Amazon · 2000×2000', width: 2000, height: 2000 },
  { id: 'etsy', label: 'Etsy · 2667×2000', width: 2667, height: 2000 },
  {
    id: 'smartstore',
    label: 'Naver Smartstore · 1000×1000',
    width: 1000,
    height: 1000,
  },
] as const;

const marketOf = (id: unknown) => MARKETS.find((market) => market.id === id);

export const centerProductPhoto = defineTool({
  id: 'center-product-photo',
  slug: 'center-product-photo',
  name: 'Center Product Photo',
  description:
    'Center the product in a square or any ratio with the same margin on every side, at the size Amazon, Etsy or Naver Smartstore asks for. AI finds the product on your device.',
  category: 'edit',
  icon: PackageIcon,
  keywords: [
    'product photo',
    'center product',
    'white background',
    'margin',
    'padding',
    'amazon',
    'etsy',
    'smartstore',
    'marketplace',
    'ecommerce',
  ],
  layers: [
    { id: 'frame', kind: 'framing' },
    { id: 'size', kind: 'resize', props: { mode: 'scale', scale: 100 } },
  ],
  fields: {
    market: {
      prop: prop.select({
        label: 'Size',
        default: 'photo',
        options: [
          { value: 'photo', label: 'No resize' },
          ...MARKETS.map((market) => ({
            value: market.id,
            label: market.label,
          })),
        ],
      }),
      apply: (value, set) => {
        const market = marketOf(value);
        if (!market) return;
        set('frame.aspect', `${market.width}:${market.height}`);
        set('size.mode', 'exact');
        set('size.fill', 'stretch');
        set('size.width', market.width);
        set('size.height', market.height);
        set('size.enlarge', false);
      },
    },
    aspect: {
      bind: 'frame.aspect',
      visible: (values) => !marketOf(values.market),
    },
    margin: { bind: 'frame.margin' },
    align: { bind: 'frame.align' },
    background: { bind: 'frame.background' },
  },
  knobs: { market: {}, aspect: {}, margin: {} },
  summarize: (values, t) => {
    const market = marketOf(values.market);
    const shape = market
      ? t(market.label).split(' · ')[0]
      : values.aspect === 'keep'
        ? t('Same as photo')
        : String(values.aspect);
    return t('{shape} · {margin}% margin', {
      shape,
      margin: Number(values.margin),
    });
  },
});
