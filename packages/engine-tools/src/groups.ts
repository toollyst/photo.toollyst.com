import {
  COMMON_PIXEL_PROPS,
  getLayerSpec,
  layerSchema,
  MASK_PROPS,
  REGION_PROPS,
  STYLE_PROPS,
  WRAP_PROPS,
} from '@photo/engine';

/*
 * How a layer's settings are laid out: what people set first on top, the
 * rest in named groups. Only the kinds with many settings of their own say
 * theirs (`GROUPS`, checked by `test/groups.test.ts`); any other kind's are
 * one group, so a new layer needs nothing here.
 */

const msg = (text: string) => text;

export type SettingGroup = {
  /** Its name for what is remembered about it (folded or not). */
  id: string;
  /** Shown over it, and folds it. The top group has none and stays open. */
  label?: string;
  /** Its settings, in order. */
  keys: readonly string[];
  /** Shorter names of settings, their group's name left out ("Reds cyan" → "Cyan"). */
  names?: Readonly<Record<string, string>>;
  /**
   * The layer's own settings, which "Reset values" resets: not where it
   * is, how it blends, where it applies, its mask and its style.
   */
  own: boolean;
  /** Open the first time. */
  open: boolean;
};

type Named = Pick<SettingGroup, 'keys' | 'names'> & { label: string };

/** A kind's own settings: the ones on top, then the named groups. */
type Layout = {
  top: readonly string[] | Named;
  more?: readonly Named[];
  /** Settings that say where it is, with its box. */
  placement?: readonly string[];
  /** What the app made and no one sets by hand: in no group. */
  hidden?: readonly string[];
};

/** Every setting of the kind that starts with one of these and is not in `but`. */
const starting = (
  kind: string,
  starts: readonly string[],
  but: readonly string[] = [],
) =>
  Object.keys(getLayerSpec(kind)?.props ?? {}).filter(
    (key) =>
      starts.some((start) => key.startsWith(start)) && !but.includes(key),
  );

/** A group per part of a range (a color, a tone): the same few settings each. */
const repeated = (
  label: string,
  start: string,
  parts: readonly (readonly [end: string, name: string])[],
): Named => ({
  label,
  keys: parts.map(([end]) => start + end),
  names: Object.fromEntries(parts.map(([end, name]) => [start + end, name])),
});

const INKS = [
  ['Cyan', msg('Cyan')],
  ['Magenta', msg('Magenta')],
  ['Yellow', msg('Yellow')],
  ['Black', msg('Black')],
] as const;
const HSL = [
  ['Hue', msg('Hue')],
  ['Saturation', msg('Saturation')],
  ['Luminance', msg('Luminance')],
] as const;
const RANGE = [
  ['Hue', msg('Hue')],
  ['Saturation', msg('Saturation')],
  ['Lightness', msg('Lightness')],
  ['From', msg('Start at')],
  ['Full', msg('Full from')],
  ['Fades', msg('Full to')],
  ['To', msg('End at')],
] as const;
const LEVELS = [
  ['Black', msg('Black point')],
  ['White', msg('White point')],
  ['Gamma', msg('Midtones')],
  ['OutputBlack', msg('Output black')],
  ['OutputWhite', msg('Output white')],
] as const;
const SOURCES = [
  ['Red', msg('From red')],
  ['Green', msg('From green')],
  ['Blue', msg('From blue')],
  ['Constant', msg('Constant')],
] as const;
const PAIRS = [
  ['Red', msg('Cyan – red')],
  ['Green', msg('Magenta – green')],
  ['Blue', msg('Yellow – blue')],
] as const;

const reds = repeated(msg('Reds'), 'reds', INKS);
const redOutput = repeated(msg('Red output'), 'red', SOURCES);

const NOISE_GRADIENT: Named = {
  label: msg('Noise'),
  keys: [
    'roughness',
    'colorModel',
    'low1',
    'high1',
    'low2',
    'high2',
    'low3',
    'high3',
    'restrict',
    'transparency',
    'seed',
  ],
};

const OUTLINE = [
  'dash',
  'gap',
  'cap',
  'join',
  'miterLimit',
  'strokeAlign',
  'width',
  'arrow',
  'strokeGradient',
];

/** What a drawn shape and a path share after their own groups. */
const drawn = (kind: string): Named[] => [
  {
    label: msg('Fill'),
    keys: starting(kind, ['fill'], ['fill', 'fillStyle', 'fillRule']),
  },
  { label: msg('Outline'), keys: starting(kind, OUTLINE) },
  { label: msg('Brush'), keys: starting(kind, ['brush']) },
  {
    label: msg('Appearance and effects'),
    keys: ['appearance', 'effects'],
  },
  { label: msg('Warp'), keys: starting(kind, ['warp']) },
  { label: msg('3D'), keys: starting(kind, ['threeD']) },
];

/** The layouts: docs/features/editor-features.md has where each comes from. */
const GROUPS: Readonly<Record<string, () => Layout>> = {
  // Its camera data is read from the photo's file, not picked.
  raw: () => ({ top: starting('raw', [''], ['linear']), hidden: ['linear'] }),
  curve: () => ({
    top: ['curve', 'refine', 'free'],
    more: [
      {
        label: msg('Ranges of tones'),
        keys: [
          'highlights',
          'lights',
          'darks',
          'shadows',
          'splitShadows',
          'splitMidtones',
          'splitHighlights',
        ],
      },
    ],
  }),
  levels: () => ({
    top: ['auto', 'perChannel', 'clip', 'black', 'white', 'gamma'],
    more: [
      {
        label: msg('Output'),
        keys: ['outputBlack', 'outputWhite', 'hold'],
      },
      repeated(msg('Red'), 'red', LEVELS),
      repeated(msg('Green'), 'green', LEVELS),
      repeated(msg('Blue'), 'blue', LEVELS),
    ],
  }),
  'hue-saturation': () => ({
    top: ['hue', 'saturation', 'lightness'],
    more: [
      repeated(msg('Reds'), 'reds', RANGE),
      repeated(msg('Yellows'), 'yellows', RANGE),
      repeated(msg('Greens'), 'greens', RANGE),
      repeated(msg('Cyans'), 'cyans', RANGE),
      repeated(msg('Blues'), 'blues', RANGE),
      repeated(msg('Magentas'), 'magentas', RANGE),
    ],
  }),
  'selective-color': () => ({
    top: { ...reds, keys: ['method', ...reds.keys] },
    more: [
      repeated(msg('Yellows'), 'yellows', INKS),
      repeated(msg('Greens'), 'greens', INKS),
      repeated(msg('Cyans'), 'cyans', INKS),
      repeated(msg('Blues'), 'blues', INKS),
      repeated(msg('Magentas'), 'magentas', INKS),
      repeated(msg('Whites'), 'whites', INKS),
      repeated(msg('Neutrals'), 'neutrals', INKS),
      repeated(msg('Blacks'), 'blacks', INKS),
    ],
  }),
  mixer: () => ({
    top: repeated(msg('Red'), 'red', HSL),
    more: [
      repeated(msg('Orange'), 'orange', HSL),
      repeated(msg('Yellow'), 'yellow', HSL),
      repeated(msg('Green'), 'green', HSL),
      repeated(msg('Aqua'), 'aqua', HSL),
      repeated(msg('Blue'), 'blue', HSL),
      repeated(msg('Purple'), 'purple', HSL),
      repeated(msg('Magenta'), 'magenta', HSL),
    ],
  }),
  'color-grading': () => ({
    top: repeated(msg('Midtones'), 'midtones', HSL),
    more: [
      repeated(msg('Shadows'), 'shadows', HSL),
      repeated(msg('Highlights'), 'highlights', HSL),
      repeated(msg('Global'), 'global', HSL),
      { label: msg('Blending'), keys: ['blending', 'balance'] },
    ],
  }),
  'channel-mixer': () => ({
    top: { ...redOutput, keys: ['monochrome', ...redOutput.keys] },
    more: [
      repeated(msg('Green output'), 'green', SOURCES),
      repeated(msg('Blue output'), 'blue', SOURCES),
      { label: msg('Calculation'), keys: ['linear'] },
    ],
  }),
  // The top has no name to leave out of its settings': they keep theirs.
  'color-balance': () => ({
    top: ['midtonesRed', 'midtonesGreen', 'midtonesBlue', 'preserveLuminosity'],
    more: [
      repeated(msg('Shadows'), 'shadows', PAIRS),
      repeated(msg('Highlights'), 'highlights', PAIRS),
    ],
  }),
  text: () => ({
    top: ['text', 'font', 'weight', 'size', 'color', 'align'],
    more: [
      {
        label: msg('Character'),
        keys: [
          'italic',
          'uppercase',
          'smallCaps',
          'ligatures',
          'figures',
          'alternates',
          'mix',
          'variations',
          'runs',
          'baselineShift',
        ],
      },
      {
        label: msg('Paragraph'),
        keys: [
          'lineHeight',
          'letterSpacing',
          'orientation',
          'upright',
          'acrossDigits',
          'tabStops',
        ],
      },
      {
        label: msg('Justification and hyphens'),
        keys: [
          'composer',
          'hangPunctuation',
          'breaks',
          'wideMarks',
          'latinGap',
          'direction',
          'kashida',
          ...starting('text', ['hyphen', 'wordSpacing']),
          ...starting('text', ['letterSpacing'], ['letterSpacing']),
          ...starting('text', ['glyphScaling']),
        ],
      },
      {
        label: msg('Box and path'),
        keys: [
          'fit',
          'path',
          'pathStart',
          'pathEffect',
          'pathFlip',
          'areaPath',
          'frames',
          ...starting('text', ['area'], ['areaPath']),
          'wrapAround',
        ],
      },
      {
        label: msg('Decoration'),
        keys: [
          'outline',
          'outlineWidth',
          'shadow',
          'background',
          'appearance',
          'effects',
          'repeat',
          'angle',
          'gap',
        ],
      },
      { label: msg('Warp'), keys: starting('text', ['warp']) },
    ],
    placement: ['position', 'margin'],
  }),
  shape: () => ({
    top: [
      'shape',
      'points',
      'depth',
      'fillStyle',
      'fill',
      'strokeWidth',
      'stroke',
      'radius',
    ],
    more: [
      {
        label: msg('Corners'),
        keys: [
          'corners',
          ...starting('shape', ['radius'], ['radius']),
          'cornerType',
          'pieStart',
          'pieEnd',
        ],
      },
      ...drawn('shape'),
    ],
  }),
  path: () => ({
    top: ['path', 'fillStyle', 'fill', 'fillRule', 'strokeWidth', 'stroke'],
    more: drawn('path'),
  }),
  sharpen: () => ({
    top: ['amount', 'radius', 'detail', 'masking', 'noise', 'remove', 'angle'],
    more: [
      {
        label: msg('By tone'),
        keys: [
          'threshold',
          'shadowFade',
          'shadowTone',
          'highlightFade',
          'highlightTone',
        ],
      },
    ],
  }),
  'lens-correction': () => ({
    top: [
      'profile',
      'profileDistortion',
      'profileVignetting',
      'upright',
      'guides',
      'distortion',
    ],
    more: [
      {
        label: msg('Transform'),
        keys: [
          'projection',
          'projectionKeeps',
          'vertical',
          'horizontal',
          'rotate',
          'aspect',
          'scale',
          'offsetX',
          'offsetY',
          'constrain',
        ],
      },
      {
        label: msg('Color fringes'),
        keys: ['fringeRed', 'fringeBlue', 'purple', 'green'],
      },
      { label: msg('Vignette'), keys: ['vignette', 'midpoint'] },
      {
        label: msg('White paper'),
        keys: ['flat', 'flatLight', 'flatColor', 'flatKnee'],
      },
    ],
  }),
  tree: () => ({
    top: ['species', 'seed', 'leaves', 'light'],
    more: [
      {
        label: msg('Form'),
        keys: ['branches', 'spread', 'thickness', 'leafSize'],
      },
      {
        label: msg('Coloring'),
        keys: ['colors', 'bark', 'leafFrom', 'leafTo'],
      },
    ],
  }),
  'picture-frame': () => ({
    top: ['style', 'size', 'margin', 'detail', 'light', 'seed'],
    more: [{ label: msg('Coloring'), keys: ['colors', 'color', 'second'] }],
  }),
  flame: () => ({
    top: ['flame', 'path', 'width', 'length', 'tongues', 'direction', 'seed'],
    more: [
      { label: msg('Form'), keys: ['turbulence', 'detail', 'glow'] },
      { label: msg('Coloring'), keys: ['hot', 'color', 'edge'] },
    ],
  }),
  graph: () => ({
    top: [
      'graph',
      'data',
      'colors',
      'design',
      'designFit',
      'designEach',
      'designSlide',
      'designTint',
      'legend',
      'labels',
      'values',
    ],
    more: [
      {
        label: msg('Axis'),
        keys: [
          'prefix',
          'suffix',
          'thousands',
          'axisAuto',
          'axisMin',
          'axisMax',
          'divisions',
          'grid',
        ],
      },
      {
        label: msg('Columns and lines'),
        keys: [
          'columnWidth',
          'clusterWidth',
          'lineWidth',
          'markers',
          'connect',
          'sort',
          'wedgeNames',
        ],
      },
      {
        label: msg('Text and colors'),
        keys: [
          'font',
          'fontSize',
          'textColor',
          'gridColor',
          'background',
          'outline',
          'outlineWidth',
        ],
      },
    ],
  }),
  dimension: () => ({
    top: [
      'dimension',
      'direction',
      'measure',
      'line',
      'arm',
      'unit',
      'scale',
      'precision',
    ],
    more: [
      { label: msg('Numbers'), keys: ['showUnit', 'ppi', 'prefix', 'suffix'] },
      {
        label: msg('Lines'),
        keys: [
          'offset',
          'color',
          'halo',
          'lineWidth',
          'ends',
          'endSize',
          'extensions',
        ],
      },
      {
        label: msg('Text'),
        keys: ['font', 'fontSize', 'textColor', 'textPosition'],
      },
    ],
  }),
  collage: () => ({
    top: ['layout', 'photos', 'cell', 'fit', 'gap', 'padding'],
    more: [
      {
        label: msg('Size and background'),
        keys: ['width', 'radius', 'background'],
      },
    ],
  }),
  body: () => ({
    top: ['shoulders', 'arms', 'waist', 'hips', 'thighs', 'legs'],
    more: [
      { label: msg('Background'), keys: ['points', 'background', 'person'] },
    ],
  }),
  face: () => ({
    top: ['points', 'skin', 'texture', 'eyeSize', 'smile', 'width'],
    more: [
      {
        label: msg('Face shape'),
        keys: ['jawline', 'chin', 'forehead', 'head'],
      },
      {
        label: msg('Eyes'),
        keys: [
          'eyeHeight',
          'eyeWidth',
          'eyeTilt',
          'eyeDistance',
          'eyesApart',
          'rightEyeSize',
          'rightEyeHeight',
          'rightEyeWidth',
          'rightEyeTilt',
        ],
      },
      { label: msg('Nose'), keys: ['noseHeight', 'noseWidth'] },
      {
        label: msg('Mouth'),
        keys: ['upperLip', 'lowerLip', 'mouthWidth', 'mouthHeight'],
      },
      { label: msg('Background'), keys: ['background', 'person'] },
    ],
  }),
  lighting: () => ({
    top: ['light', 'intensity', 'color', 'spread', 'ambience', 'height'],
    more: [{ label: msg('Position'), keys: ['x', 'y', 'toX', 'toY'] }],
  }),
  blur: () => ({
    top: [
      'method',
      'radius',
      'angle',
      'distance',
      'spin',
      'zoom',
      'edges',
      'focalDepth',
      'depthRange',
      'depthFade',
      'focusStrokes',
      'pins',
      'path',
      'centered',
      ...starting('blur', ['smart']),
    ],
    more: [
      {
        label: msg('Center and sharp zone'),
        keys: ['centerX', 'centerY', 'focus', 'fade', 'stretch'],
      },
      {
        label: msg('Lens shape'),
        keys: [
          'blades',
          'curvature',
          'rotation',
          'bokeh',
          'highlights',
          'highlightLevel',
        ],
      },
    ],
  }),
  gradient: () => ({
    top: ['shape', 'gradientType', 'from', 'to', 'stops', 'angle'],
    more: [
      {
        label: msg('Position and mix'),
        keys: ['x', 'y', 'moveX', 'moveY', 'reach', 'mix', 'between'],
      },
      NOISE_GRADIENT,
    ],
  }),
  'gradient-map': () => ({
    top: ['gradientType', 'from', 'to', 'stops', 'reverse', 'between'],
    more: [NOISE_GRADIENT],
  }),
  adjust: () => ({
    top: [
      'exposure',
      'contrast',
      'temperature',
      'tint',
      'vibrance',
      'saturation',
    ],
    more: [
      {
        label: msg('Profile and brightness'),
        keys: ['profile', 'profileAmount', 'brightness'],
      },
    ],
  }),
  'black-white': () => ({
    top: ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'],
    more: [{ label: msg('Tint'), keys: ['tint', 'tintHue', 'tintSaturation'] }],
  }),
  'live-paint': () => ({
    top: ['path', 'fills', 'edges', 'edgeWidth', 'edgeColor', 'gap'],
  }),
  patch: () => ({
    top: ['mode', 'byX', 'byY', 'scaleX', 'scaleY', 'turn', 'sample'],
    more: [
      { label: msg('Color and light'), keys: ['adapt', 'match'] },
      { label: msg('Where it was'), keys: ['fill', 'detail', 'spare', 'seed'] },
      { label: msg('Along a plane'), keys: ['planeTop', 'planeBottom'] },
    ],
    // Another picture's pixels, where the app laid them; all of what a crop cut some off: the crop's own.
    hidden: ['asset', 'lies', 'whole', 'wholeOf'],
  }),
  // How finely it is drawn is that of the time it was made.
  liquify: () => ({
    top: ['amount', 'pinned', 'strokes'],
    hidden: ['sharp'],
  }),
  puppet: () => ({ top: ['mode', 'reach', 'pins'], hidden: ['sharp'] }),
  'perspective-warp': () => ({
    top: ['planes', 'warped'],
    hidden: ['sharp'],
  }),
};

/** The kinds that say their groups. */
export const groupedKinds: readonly string[] = Object.keys(GROUPS);

/** The settings of a kind that are in no group: no form shows them. */
export const hiddenSettings = (kind: string): readonly string[] =>
  GROUPS[kind]?.().hidden ?? [];

const known = new Map<string, readonly SettingGroup[]>();

/** A layer kind's settings in groups, in the order they are shown. */
export function settingGroups(kind: string): readonly SettingGroup[] {
  const made = known.get(kind);
  if (made) return made;
  const spec = getLayerSpec(kind);
  if (!spec) return [];
  const keys = Object.keys(layerSchema(spec));
  const regional = 'scope' in spec.props;
  const wraps = keys.filter((key) => key in WRAP_PROPS);
  const blends = keys.filter((key) => key in COMMON_PIXEL_PROPS);
  const area = keys.filter((key) => regional && key in REGION_PROPS);
  const masks = keys.filter((key) => key in MASK_PROPS);
  const styles = keys.filter((key) => key in STYLE_PROPS);
  const boxes = keys.filter((key) => {
    const prop = spec.props[key];
    return prop?.type === 'transform' && !prop.told;
  });
  const shared = new Set([
    ...wraps,
    ...blends,
    ...area,
    ...masks,
    ...styles,
    ...boxes,
  ]);
  const layout = GROUPS[kind]?.() ?? {
    top: keys.filter((key) => !shared.has(key)),
  };
  const top: Pick<SettingGroup, 'keys' | 'names' | 'label'> =
    'label' in layout.top ? layout.top : { keys: layout.top };
  const own = (group: Named): SettingGroup => ({
    ...group,
    id: group.label,
    own: true,
    open: false,
  });
  const common = (label: string, of: readonly string[]): SettingGroup => ({
    id: label,
    label,
    keys: of,
    own: false,
    open: false,
  });
  const groups = [
    { ...top, id: 'top', own: true, open: true },
    ...(layout.more ?? []).map(own),
    own({ label: msg('Text wrap'), keys: wraps }),
    common(msg('Placement'), [...(layout.placement ?? []), ...boxes]),
    common(msg('Blend'), blends),
    common(msg('Area'), area),
    common(msg('Mask'), masks),
    common(msg('Style'), styles),
  ].filter((group) => group.keys.length);
  known.set(kind, groups);
  return groups;
}
