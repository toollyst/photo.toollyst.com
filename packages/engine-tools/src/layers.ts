import {
  type AnyTool,
  COMMON_PIXEL_PROPS,
  type FormValues,
  getLayerSpec,
  type Lut,
  layerSchema,
  layerSpecs,
  layerTool,
  MASK_PROPS,
  type PropSpec,
  stableStringify,
  type ToolDefinition,
} from '@photo/engine';
import {
  ArrowRightIcon,
  BlendIcon,
  BrushIcon,
  ChartColumnIcon,
  CircleDotIcon,
  CircleIcon,
  DropletIcon,
  FileSlidersIcon,
  FocusIcon,
  HexagonIcon,
  ImageIcon,
  LayersIcon,
  MessageSquareIcon,
  MinusIcon,
  PaintBucketIcon,
  PaletteIcon,
  PenToolIcon,
  RainbowIcon,
  ShapesIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SplineIcon,
  SprayCanIcon,
  SquareIcon,
  SquareStackIcon,
  StarIcon,
  SunMediumIcon,
  SunsetIcon,
  SwatchBookIcon,
  TypeIcon,
} from 'lucide-react';

import { fitName, listChanges, signed } from './labels';

/*
 * Manual layers: an engine layer added by hand, with every setting open.
 * The step is the raw layer tool (`layer:<kind>`); this file only names it,
 * gives it an icon and a one-line summary, and lays out the Add layer menu.
 */

type Look = {
  name: string;
  icon: ToolDefinition['icon'];
  /** What the layer holds, in a word or two. Blend changes follow it. */
  lead?: (values: FormValues) => string;
};

const optionLabel = (spec: PropSpec, value: unknown) =>
  spec.type === 'select'
    ? (spec.options.find((option) => option.value === value)?.label ??
      String(value))
    : String(value);

const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

/** One change as a short label, e.g. `shadows +40`, `Multiply`, `color #ff0000`. */
function change(spec: PropSpec, value: unknown): string {
  switch (spec.type) {
    case 'number':
      return spec.min < 0
        ? signed(lower(spec.label), value)
        : `${lower(spec.label)} ${value}${spec.unit ?? ''}`;
    case 'select':
      return optionLabel(spec, value);
    case 'boolean':
      return value ? lower(spec.label) : `no ${lower(spec.label)}`;
    case 'color':
      return value === 'transparent'
        ? `no ${lower(spec.label)}`
        : `${lower(spec.label)} ${value}`;
    default:
      return lower(spec.label);
  }
}

/** Settings that differ from the layer's defaults, as short labels. */
function changes(
  kind: string,
  values: FormValues,
  only?: Set<string>,
): string[] {
  const spec = getLayerSpec(kind);
  if (!spec) return [];
  return Object.entries(layerSchema(spec)).flatMap(([key, prop]) => {
    if (
      (only && !only.has(key)) ||
      !(key in values) ||
      stableStringify(values[key]) === stableStringify(prop.default)
    ) {
      return [];
    }
    // The mask's kind says enough; its frame, points and strokes are details.
    if (key === 'mask')
      return [`${lower(optionLabel(prop, values[key]))} mask`];
    if (key in MASK_PROPS) return [];
    return [change(prop, values[key])];
  });
}

const LOOKS: Partial<Record<string, Look>> = {
  board: { name: 'Layer', icon: SquareStackIcon },
  paint: {
    name: 'Paint',
    icon: BrushIcon,
    lead: (values) => {
      const count = (values.strokes as unknown[]).length;
      return count === 1 ? '1 stroke' : `${count} strokes`;
    },
  },
  text: { name: 'Text', icon: TypeIcon },
  image: {
    name: 'Image',
    icon: ImageIcon,
    lead: (values) =>
      (values.photos as string[]).length ? 'Placed image' : 'Open an image too',
  },
  path: { name: 'Path', icon: PenToolIcon },
  shape: {
    name: 'Shape',
    icon: SquareIcon,
    lead: (values) => optionLabel(layerSpecs.shape.props.shape, values.shape),
  },
  fill: {
    name: 'Color fill',
    icon: PaintBucketIcon,
    lead: (values) => String(values.color),
  },
  gradient: { name: 'Gradient', icon: SwatchBookIcon },
  adjust: { name: 'Brightness & color', icon: SunMediumIcon },
  tone: { name: 'Highlights & shadows', icon: SunsetIcon },
  levels: { name: 'Levels', icon: ChartColumnIcon },
  curve: { name: 'Curves', icon: SplineIcon },
  lut: {
    name: 'LUT',
    icon: FileSlidersIcon,
    lead: (values) => {
      const { name, data } = values.lut as Lut;
      return data ? fitName(name, 'LUT', 8) : 'No LUT yet';
    },
  },
  hue: { name: 'Hue & saturation', icon: RainbowIcon },
  mixer: { name: 'Color mixer', icon: PaletteIcon },
  filter: { name: 'Filter', icon: SparklesIcon },
  duotone: { name: 'Duotone', icon: BlendIcon },
  blur: { name: 'Blur', icon: DropletIcon },
  sharpen: { name: 'Sharpen', icon: FocusIcon },
  grain: { name: 'Grain', icon: SprayCanIcon },
  vignette: { name: 'Vignette', icon: CircleDotIcon },
};

/** Follow what a layer holds in its summary: how it mixes and where. */
const BLEND_KEYS = new Set([...Object.keys(COMMON_PIXEL_PROPS), 'mask']);

/** One line for the Steps row: what the layer holds, or what it changes. */
function summarize(kind: string, values: FormValues): string {
  // Text reads as itself, like the Add Text tool.
  if (kind === 'text') {
    const first = String(values.text).split('\n')[0];
    return first.trim() ? `“${first}”` : 'No text yet';
  }
  const lead = LOOKS[kind]?.lead;
  if (!lead) return listChanges(changes(kind, values));
  const blend = changes(kind, values, BLEND_KEYS);
  return listChanges([lead(values), ...blend]);
}

/** The raw tool for a layer kind, named for people when it is a manual layer. */
export function manualLayerTool(kind: string): AnyTool | undefined {
  const look = LOOKS[kind];
  return layerTool(kind, look?.icon ?? LayersIcon, {
    name: look?.name,
    summarize: (values) => summarize(kind, values),
  });
}

/** One entry of the Add layer menu: a layer kind, maybe with some settings. */
export type LayerChoice = {
  id: string;
  /** Read under its group's heading, e.g. `Color` under Fill. */
  label: string;
  /** Read on its own, e.g. in ⌘K: `Color fill`. */
  name: string;
  icon: ToolDefinition['icon'];
  toolId: string;
  values?: FormValues;
};

const choice = (
  kind: keyof typeof layerSpecs,
  values?: FormValues,
  label = LOOKS[kind]?.name ?? kind,
  icon = LOOKS[kind]?.icon ?? LayersIcon,
): LayerChoice => ({
  id: values ? `${kind}:${stableStringify(values)}` : kind,
  label,
  name: label,
  icon,
  toolId: `layer:${kind}`,
  values,
});

/**
 * Layers to add by hand, in groups: the Add layer menu in Steps (the first
 * group on top, the rest as submenus), the Layers tab and ⌘K.
 */
export const layerMenu: {
  label: string;
  icon: ToolDefinition['icon'];
  items: LayerChoice[];
}[] = [
  {
    label: 'Text & image',
    icon: LayersIcon,
    items: [
      choice('board', undefined, 'Empty layer'),
      choice('text', { position: 'free' }),
      choice('image'),
    ],
  },
  {
    label: 'Shape',
    icon: ShapesIcon,
    items: [
      choice('shape', { shape: 'rect' }, 'Rectangle', SquareIcon),
      choice('shape', { shape: 'ellipse' }, 'Ellipse', CircleIcon),
      choice(
        'shape',
        { shape: 'line', strokeWidth: 1, stroke: '#ffffff' },
        'Line',
        MinusIcon,
      ),
      choice('shape', { shape: 'polygon', points: 6 }, 'Polygon', HexagonIcon),
      choice('shape', { shape: 'star', points: 5 }, 'Star', StarIcon),
      choice('shape', { shape: 'arrow' }, 'Arrow', ArrowRightIcon),
      choice(
        'shape',
        { shape: 'bubble', radius: 20 },
        'Speech bubble',
        MessageSquareIcon,
      ),
      choice('path', undefined, 'Path', PenToolIcon),
    ],
  },
  {
    label: 'Fill',
    icon: PaintBucketIcon,
    items: [
      { ...choice('fill', undefined, 'Color'), name: 'Color fill' },
      choice('gradient', undefined, 'Gradient'),
    ],
  },
  {
    label: 'Adjustment',
    icon: SlidersHorizontalIcon,
    items: [
      choice('adjust'),
      choice('tone'),
      choice('levels', { auto: false }),
      choice('curve'),
      choice('lut'),
      choice('hue'),
      choice('mixer'),
      choice('filter'),
      choice('duotone'),
    ],
  },
  {
    label: 'Effect',
    icon: SparklesIcon,
    items: [
      choice('blur'),
      choice('sharpen'),
      choice('grain'),
      choice('vignette'),
    ],
  },
];
