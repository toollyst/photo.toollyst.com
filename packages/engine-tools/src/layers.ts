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
  STYLE_PROPS,
  STYLE_SWITCHES,
  type Stroke,
  stableStringify,
  type ToolDefinition,
  type Translate,
} from '@photo/engine';
import {
  ActivityIcon,
  ApertureIcon,
  ArrowRightIcon,
  ArrowRightLeftIcon,
  AudioWaveformIcon,
  BandageIcon,
  BlendIcon,
  BoxIcon,
  BrickWallIcon,
  BrushCleaningIcon,
  BrushIcon,
  ChartColumnBigIcon,
  ChartColumnIcon,
  ChartScatterIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleIcon,
  ClapperboardIcon,
  CloudIcon,
  CodeXmlIcon,
  CombineIcon,
  ContrastIcon,
  CrosshairIcon,
  DropletIcon,
  EclipseIcon,
  ExpandIcon,
  FileSlidersIcon,
  FilmIcon,
  FilterIcon,
  FishIcon,
  FlameIcon,
  FlaskConicalIcon,
  FlipHorizontal2Icon,
  FocusIcon,
  FrameIcon,
  GalleryHorizontalEndIcon,
  GalleryHorizontalIcon,
  GalleryThumbnailsIcon,
  GalleryVerticalEndIcon,
  GlobeIcon,
  Grid2x2Icon,
  Grid3x3Icon,
  GripIcon,
  HexagonIcon,
  ImageIcon,
  LampIcon,
  Layers2Icon,
  LayersIcon,
  Link2Icon,
  Maximize2Icon,
  MessageSquareIcon,
  MinusIcon,
  MoveHorizontalIcon,
  MusicIcon,
  PaintBucketIcon,
  PaintbrushVerticalIcon,
  PaintRollerIcon,
  PaletteIcon,
  PencilIcon,
  PenToolIcon,
  PersonStandingIcon,
  PipetteIcon,
  PointerIcon,
  RainbowIcon,
  Repeat2Icon,
  ReplaceIcon,
  RowsIcon,
  RulerDimensionLineIcon,
  ScaleIcon,
  ScanBoxIcon,
  ScanEyeIcon,
  ScanFaceIcon,
  ScanIcon,
  ScissorsIcon,
  ScissorsLineDashedIcon,
  ShapesIcon,
  ShellIcon,
  SlidersHorizontalIcon,
  SparkleIcon,
  SparklesIcon,
  SplineIcon,
  SprayCanIcon,
  SquareIcon,
  SquareStackIcon,
  StampIcon,
  StarIcon,
  SunIcon,
  SunMediumIcon,
  SunMoonIcon,
  SunsetIcon,
  SwatchBookIcon,
  ThermometerSunIcon,
  TreePineIcon,
  TvIcon,
  TypeIcon,
  VibrateIcon,
  VibrateOffIcon,
  WandSparklesIcon,
  WavesIcon,
  WaypointsIcon,
  ZapIcon,
} from 'lucide-react';

import { fitName, listChanges, shownNumber, signed } from './labels';

/*
 * Manual layers: an engine layer added by hand, with every setting open.
 * The step is the raw layer tool (`layer:<kind>`); this file only names it,
 * gives it an icon and a one-line summary, and lays out the Add layer menu.
 */

type Look = {
  name: string;
  icon: ToolDefinition['icon'];
  /** What the layer holds, in a word or two. Blend changes follow it. */
  lead?: (values: FormValues, t: Translate) => string;
  /**
   * What it does with nothing changed from its defaults, for a layer that
   * acts even then (an upscale doubles): never "No change".
   */
  does?: (values: FormValues, t: Translate) => string;
};

const optionLabel = (spec: PropSpec, value: unknown) =>
  spec.type === 'select'
    ? (spec.options.find((option) => option.value === value)?.label ??
      String(value))
    : String(value);

/**
 * A label inside a line: "Opacity" reads "opacity". Only English is
 * lowered; a translated label is said as it is.
 */
function lower(label: string, t: Translate) {
  const said = t(label);
  return said === label ? label.charAt(0).toLowerCase() + label.slice(1) : said;
}

/** One change as a short label, e.g. `shadows +40`, `Multiply`, `color #ff0000`. */
function change(spec: PropSpec, value: unknown, t: Translate): string {
  const label = lower(spec.label, t);
  switch (spec.type) {
    case 'number':
      return spec.min < 0
        ? signed(label, value)
        : `${label} ${shownNumber(Number(value))}${spec.unit ?? ''}`;
    case 'select':
      return t(optionLabel(spec, value));
    case 'boolean':
      return value ? label : t('no {label}', { label });
    case 'color':
      return value === 'transparent'
        ? t('no {label}', { label })
        : `${label} ${value}`;
    default:
      return label;
  }
}

/** Settings that differ from the layer's defaults, as short labels. */
function changes(
  kind: string,
  values: FormValues,
  t: Translate,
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
    if (key === 'mask') {
      const mask = lower(optionLabel(prop, values[key]), t);
      return [t('{kind} mask', { kind: mask })];
    }
    if (key in MASK_PROPS) return [];
    // A face's points are where it is, not a change.
    if (prop.type === 'landmarks' || prop.type === 'laid') return [];
    // A style says which effects are on; their settings are details.
    if (
      key in STYLE_PROPS &&
      !(STYLE_SWITCHES as readonly string[]).includes(key)
    ) {
      return [];
    }
    return [change(prop, values[key], t)];
  });
}

/** How many strokes a brush layer holds: `3 strokes`. */
const strokeCount = (values: FormValues, t: Translate) => {
  const count = (values.strokes as unknown[]).length;
  return count === 1 ? t('1 stroke') : t('{count} strokes', { count });
};

/** What each way of rubbing is called. */
const RUBS: Record<NonNullable<Stroke['rub']>, string> = {
  smudge: 'Smudge',
  blur: 'Blur',
  sharpen: 'Sharpen',
};

const LOOKS: Partial<Record<string, Look>> = {
  board: { name: 'Layer', icon: SquareStackIcon },
  raw: { name: 'Camera RAW', icon: ApertureIcon },
  canvas: {
    name: 'Canvas size',
    icon: ExpandIcon,
    lead: (values) => `${values.width} × ${values.height} px`,
  },
  artboards: {
    name: 'Artboards',
    icon: GalleryHorizontalEndIcon,
    lead: (values, t) => {
      const count = (values.boards as unknown[]).length;
      return count === 1 ? t('1 artboard') : t('{count} artboards', { count });
    },
  },
  animation: {
    name: 'Animation',
    icon: FilmIcon,
    lead: (values, t) => {
      const count = (values.frames as unknown[]).length;
      return count === 1 ? t('1 frame') : t('{count} frames', { count });
    },
  },
  timeline: {
    name: 'Video timeline',
    icon: ClapperboardIcon,
    lead: (values, t) =>
      t('{seconds} s video', { seconds: Number(values.duration) }),
  },
  paint: { name: 'Paint', icon: BrushIcon, lead: strokeCount },
  clone: { name: 'Clone stamp', icon: StampIcon, lead: strokeCount },
  heal: { name: 'Healing brush', icon: BandageIcon, lead: strokeCount },
  inpaint: {
    name: 'Content-aware fill',
    icon: WandSparklesIcon,
    lead: (values, t) =>
      values.mask === 'none' ? t('No area yet') : t('Filled from around'),
  },
  patch: {
    name: 'Patch',
    icon: BandageIcon,
    lead: (values, t) =>
      values.mask === 'none' ? t('No area yet') : t('Patched from elsewhere'),
  },
  dodge: {
    name: 'Dodge & burn',
    icon: SunMoonIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs.dodge.props.mode, values.mode)),
  },
  rub: {
    name: 'Rubbing',
    icon: PointerIcon,
    lead: (values, t) => {
      const modes = new Set(
        (values.strokes as Stroke[])
          .filter(({ erase }) => !erase)
          .map((stroke) => stroke.rub ?? 'smudge'),
      );
      return [...modes].map((mode) => t(RUBS[mode])).join(', ');
    },
  },
  text: { name: 'Text', icon: TypeIcon },
  image: {
    name: 'Image',
    icon: ImageIcon,
    lead: (values, t) =>
      (values.photos as string[]).length
        ? t('Placed image')
        : t('Open an image too'),
  },
  path: { name: 'Path', icon: PenToolIcon },
  face: { name: 'Face', icon: ScanFaceIcon },
  body: { name: 'Body shape', icon: PersonStandingIcon },
  liquify: {
    name: 'Liquify',
    icon: WavesIcon,
    lead: (values, t) => {
      const count = (values.strokes as unknown[]).length;
      return count === 1 ? t('1 stroke') : t('{count} strokes', { count });
    },
  },
  puppet: {
    name: 'Puppet warp',
    icon: PersonStandingIcon,
    lead: (values, t) => {
      const count = (values.pins as unknown[]).length;
      return count === 1 ? t('1 pin') : t('{count} pins', { count });
    },
  },
  'perspective-warp': {
    name: 'Perspective warp',
    icon: BoxIcon,
    lead: (values, t) => {
      const count = (values.planes as unknown[]).length;
      return count === 1 ? t('1 plane') : t('{count} planes', { count });
    },
  },
  video: {
    name: 'Video',
    icon: FilmIcon,
    lead: (values, t) =>
      t('{seconds} s video', {
        seconds: Math.round(Number(values.length) * 10) / 10,
      }),
  },
  audio: {
    name: 'Audio',
    icon: MusicIcon,
    lead: (values, t) =>
      t('{seconds} s sound', {
        seconds: Math.round(Number(values.length) * 10) / 10,
      }),
  },
  bitmap: {
    name: 'Pixels',
    icon: Grid3x3Icon,
    lead: (_values, t) => t('Kept as pixels'),
  },
  shape: {
    name: 'Shape',
    icon: SquareIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs.shape.props.shape, values.shape)),
  },
  graph: {
    name: 'Graph',
    icon: ChartColumnBigIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs.graph.props.graph, values.graph)),
  },
  dimension: {
    name: 'Dimension',
    icon: RulerDimensionLineIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs.dimension.props.dimension, values.dimension)),
  },
  fill: {
    name: 'Color fill',
    icon: PaintBucketIcon,
    lead: (values) => String(values.color),
  },
  gradient: { name: 'Gradient', icon: SwatchBookIcon },
  'gradient-mesh': { name: 'Gradient mesh', icon: Grid3x3Icon },
  'live-paint': {
    name: 'Live paint',
    icon: PaintBucketIcon,
    lead: (values, t) => {
      const count = (values.fills as unknown[]).length;
      return count === 1
        ? t('1 face painted')
        : t('{count} faces painted', { count });
    },
  },
  pattern: {
    name: 'Pattern fill',
    icon: BrickWallIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs.pattern.props.pattern, values.pattern)),
  },
  adjust: { name: 'Brightness & color', icon: SunMediumIcon },
  tone: { name: 'Highlights & shadows', icon: SunsetIcon },
  balance: { name: 'White balance', icon: ThermometerSunIcon },
  match: { name: 'Match color', icon: ReplaceIcon },
  levels: { name: 'Levels', icon: ChartColumnIcon },
  curve: { name: 'Curves', icon: SplineIcon },
  lut: {
    name: 'LUT',
    icon: FileSlidersIcon,
    lead: (values, t) => {
      const { name, asset } = values.lut as Lut;
      return asset ? fitName(name, 'LUT', 8) : t('No LUT yet');
    },
  },
  hue: { name: 'Hue & saturation', icon: RainbowIcon },
  'hue-saturation': { name: 'Hue by color range', icon: RainbowIcon },
  'brightness-contrast': { name: 'Brightness & contrast', icon: SunIcon },
  mixer: { name: 'Color mixer', icon: PaletteIcon },
  presence: { name: 'Texture & clarity', icon: SparkleIcon },
  'color-grading': { name: 'Color grading', icon: CircleDashedIcon },
  posterize: { name: 'Posterize', icon: Grid2x2Icon },
  'few-colors': { name: 'Few colors', icon: SwatchBookIcon },
  equalize: { name: 'Equalize', icon: ChartColumnIcon },
  exposure: { name: 'Exposure', icon: ApertureIcon },
  'hdr-toning': { name: 'HDR toning', icon: SunMoonIcon },
  threshold: { name: 'Threshold', icon: ContrastIcon },
  'gradient-map': { name: 'Gradient map', icon: PaintRollerIcon },
  'color-balance': { name: 'Color balance', icon: ScaleIcon },
  'photo-filter': { name: 'Photo filter', icon: ApertureIcon },
  'channel-mixer': { name: 'Channel mixer', icon: CombineIcon },
  instance: { name: 'Linked copy', icon: Link2Icon },
  symbols: { name: 'Sprayed copies', icon: SparklesIcon },
  repeat: {
    name: 'Repeat',
    icon: Repeat2Icon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs.repeat.props.mode, values.mode)),
  },
  calibration: { name: 'Calibration', icon: FlaskConicalIcon },
  'assign-profile': {
    name: 'Assign profile',
    icon: PaletteIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs['assign-profile'].props.space, values.space)),
  },
  'convert-profile': {
    name: 'Convert to profile',
    icon: PaletteIcon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs['convert-profile'].props.space, values.space)),
  },
  displace: { name: 'Displace', icon: VibrateIcon },
  offset: { name: 'Offset', icon: ArrowRightLeftIcon },
  shear: { name: 'Shear', icon: WaypointsIcon },
  custom: { name: 'Custom filter', icon: GripIcon },
  'apply-image': {
    name: 'Apply image',
    icon: Layers2Icon,
    lead: (values, t) =>
      t(optionLabel(layerSpecs['apply-image'].props.channel, values.channel)),
  },
  'black-white': { name: 'Black & white', icon: EclipseIcon },
  'selective-color': { name: 'Selective color', icon: PipetteIcon },
  'point-color': { name: 'Point color', icon: CrosshairIcon },
  filter: { name: 'Filter', icon: SparklesIcon },
  duotone: { name: 'Duotone', icon: BlendIcon },
  blur: { name: 'Blur', icon: DropletIcon },
  'lens-correction': { name: 'Lens correction', icon: ScanIcon },
  'wide-angle': {
    name: 'Adaptive wide angle',
    icon: FishIcon,
    lead: (values, t) => {
      const count = ['lines', 'horizontals', 'verticals'].reduce(
        (sum, key) => sum + (values[key] as unknown[]).length,
        0,
      );
      return count === 1 ? t('1 line') : t('{count} lines', { count });
    },
  },
  'perspective-crop': { name: 'Perspective crop', icon: ScanBoxIcon },
  'red-eye': { name: 'Red eye', icon: ScanEyeIcon },
  trim: { name: 'Trim', icon: ScissorsLineDashedIcon },
  'content-aware-scale': {
    name: 'Content-aware scale',
    icon: MoveHorizontalIcon,
  },
  distort: { name: 'Distort', icon: GlobeIcon },
  stylize: { name: 'Stylize', icon: ShellIcon },
  'svg-filter': { name: 'SVG filter', icon: CodeXmlIcon },
  gallery: { name: 'Filter gallery', icon: GalleryThumbnailsIcon },
  pixelate: { name: 'Pixelate', icon: Grid3x3Icon },
  halftone: { name: 'Halftone', icon: ChartScatterIcon },
  sketch: { name: 'Pencil sketch', icon: PencilIcon },
  glitch: { name: 'Glitch', icon: ZapIcon },
  mirror: { name: 'Mirror', icon: FlipHorizontal2Icon },
  median: { name: 'Median', icon: FilterIcon },
  deinterlace: { name: 'De-interlace', icon: RowsIcon },
  ntsc: { name: 'NTSC colors', icon: TvIcon },
  matting: { name: 'Matting', icon: BrushCleaningIcon },
  clouds: { name: 'Clouds', icon: CloudIcon },
  flame: { name: 'Flame', icon: FlameIcon },
  tree: { name: 'Tree', icon: TreePineIcon },
  'picture-frame': { name: 'Picture frame', icon: FrameIcon },
  'lens-flare': { name: 'Lens flare', icon: SunIcon },
  lighting: { name: 'Lighting effects', icon: LampIcon },
  stack: { name: 'Merge photos', icon: GalleryVerticalEndIcon },
  panorama: { name: 'Panorama', icon: GalleryHorizontalIcon },
  'high-pass': { name: 'High pass', icon: ActivityIcon },
  sharpen: { name: 'Sharpen', icon: FocusIcon },
  'noise-reduction': { name: 'Noise reduction', icon: SparkleIcon },
  grain: { name: 'Grain', icon: SprayCanIcon },
  decontaminate: { name: 'Decontaminate colors', icon: SparkleIcon },
  'light-wrap': { name: 'Light wrap', icon: SunIcon },
  'cast-shadow': { name: 'Cast shadow', icon: SunsetIcon },
  'match-grain': { name: 'Match grain', icon: SprayCanIcon },
  'match-focus': { name: 'Match focus', icon: FocusIcon },
  harmonize: {
    name: 'Harmonize',
    icon: BlendIcon,
    does: (values, t) =>
      change(layerSpecs.harmonize.props.strength, values.strength, t),
  },
  vignette: { name: 'Vignette', icon: CircleDotIcon },
  cutout: {
    name: 'Cutout',
    icon: ScissorsIcon,
    does: (values, t) =>
      change(layerSpecs.cutout.props.background, values.background, t),
  },
  framing: {
    name: 'Center subject',
    icon: FrameIcon,
    does: (values, t) =>
      change(layerSpecs.framing.props.aspect, values.aspect, t),
  },
  upscale: {
    name: 'Upscale',
    icon: Maximize2Icon,
    does: (values, t) =>
      change(layerSpecs.upscale.props.factor, values.factor, t),
  },
  colorize: {
    name: 'Colorize',
    icon: PaintbrushVerticalIcon,
    does: (values, t) =>
      values.auto === false ? t('Focal points') : t('Auto color image'),
  },
  deblur: {
    name: 'Shake reduction',
    icon: VibrateOffIcon,
    does: (values, t) =>
      change(layerSpecs.deblur.props.strength, values.strength, t),
  },
  denoise: {
    name: 'AI noise reduction',
    icon: AudioWaveformIcon,
    does: (values, t) =>
      change(layerSpecs.denoise.props.strength, values.strength, t),
  },
};

/** Follow what a layer holds in its summary: how it mixes and where. */
const BLEND_KEYS = new Set([...Object.keys(COMMON_PIXEL_PROPS), 'mask']);

/** One line for the Steps row: what the layer holds, or what it changes. */
function summarize(kind: string, values: FormValues, t: Translate): string {
  // Text reads as itself, like the Add Text tool.
  if (kind === 'text') {
    const first = String(values.text).split('\n')[0];
    return first.trim() ? `“${first}”` : t('No text yet');
  }
  const look = LOOKS[kind];
  const lead = look?.lead;
  if (!lead) {
    const changed = changes(kind, values, t);
    if (!changed.length && look?.does) return look.does(values, t);
    return listChanges(changed, t);
  }
  const blend = changes(kind, values, t, BLEND_KEYS);
  return listChanges([lead(values, t), ...blend], t);
}

/** The raw tool for a layer kind, named for people when it is a manual layer. */
export function manualLayerTool(kind: string): AnyTool | undefined {
  const look = LOOKS[kind];
  return layerTool(kind, look?.icon ?? LayersIcon, {
    name: look?.name,
    summarize: (values, t) => summarize(kind, values, t),
  });
}

/** One entry of the Add layer menu: a layer kind, maybe with some settings. */
export type LayerChoice = {
  id: string;
  /** Read under its group's heading, e.g. `Color` under Fill. */
  label: string;
  /** Read on its own, e.g. by an agent: `Color fill`. */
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
 * Layers to add by hand, in groups (the first group on top): what an
 * agent's `help("elements")` lists.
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
      choice('pattern', undefined, 'Pattern'),
    ],
  },
  {
    label: 'Adjustment',
    icon: SlidersHorizontalIcon,
    items: [
      choice('adjust'),
      choice('tone'),
      choice('presence'),
      choice('lens-correction'),
      choice('wide-angle'),
      choice('balance'),
      choice('exposure'),
      choice('brightness-contrast'),
      choice('levels', { auto: false }),
      choice('curve'),
      choice('lut'),
      choice('hue'),
      choice('hue-saturation'),
      choice('mixer'),
      choice('color-grading'),
      choice('posterize'),
      choice('few-colors'),
      choice('equalize'),
      choice('hdr-toning'),
      choice('threshold'),
      choice('gradient-map'),
      choice('color-balance'),
      choice('photo-filter'),
      choice('match'),
      choice('channel-mixer'),
      choice('apply-image'),
      choice('calibration'),
      choice('black-white'),
      choice('selective-color'),
      choice('point-color'),
      choice('filter'),
      choice('duotone'),
    ],
  },
  {
    label: 'Effect',
    icon: SparklesIcon,
    items: [
      choice('blur'),
      choice('distort'),
      choice('displace'),
      choice('offset'),
      choice('shear'),
      choice('custom'),
      choice('stylize'),
      choice('svg-filter'),
      choice('gallery'),
      choice('sketch'),
      choice('pixelate'),
      choice('halftone'),
      choice('glitch'),
      choice('mirror'),
      choice('median'),
      choice('deinterlace'),
      choice('ntsc'),
      choice('matting'),
      choice('clouds'),
      choice('flame'),
      choice('tree'),
      choice('picture-frame'),
      choice('lens-flare'),
      choice('lighting'),
      choice('sharpen'),
      choice('noise-reduction'),
      choice('high-pass'),
      choice('grain'),
      choice('vignette'),
      choice('repeat'),
    ],
  },
];
