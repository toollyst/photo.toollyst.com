import { msg } from '@photo/editor';
import {
  BRUSH_BLENDS,
  BRUSH_TEXTURES,
  type Brush,
  DUAL_BLENDS,
  MADE_TIPS,
  TEXTURE_MODES,
} from '@photo/engine';

/*
 * What of a brush is changed, as people read it: in the order it is laid
 * on the paper (its tip, how that varies, what a pen does, how it strays,
 * its texture, a second tip, its color, its paint, how it mixes).
 */

type Numbers = {
  [K in keyof Brush]-?: NonNullable<Brush[K]> extends number ? K : never;
}[keyof Brush];
type Flags = {
  [K in keyof Brush]-?: NonNullable<Brush[K]> extends boolean ? K : never;
}[keyof Brush];

export type BrushLine =
  | {
      kind: 'number';
      key: Numbers;
      name: string;
      least: number;
      most: number;
      /** As it is where a brush says nothing of it. */
      usual: number;
      unit: string;
      /** Where a slider ends: more can be typed. */
      slides?: number;
      /** Softness is told the other way round than hardness. */
      turned?: true;
      /** It is only for a brush of which this is so. */
      when?: (brush: Brush) => boolean;
    }
  | {
      kind: 'flag';
      key: Flags;
      name: string;
      when?: (brush: Brush) => boolean;
    }
  | {
      kind: 'choice';
      key:
        | 'tip'
        | 'dualTip'
        | 'texture'
        | 'textureMode'
        | 'dualBlend'
        | 'blend';
      name: string;
      options: readonly { value: string; name: string }[];
      /** What it is where a brush says nothing of it. */
      usual: string;
      when?: (brush: Brush) => boolean;
    };

const PERCENT = '%';
const share = (
  key: Numbers,
  name: string,
  more: Partial<Extract<BrushLine, { kind: 'number' }>> = {},
): BrushLine => ({
  kind: 'number',
  key,
  name,
  least: 0,
  most: 100,
  usual: 0,
  unit: PERCENT,
  ...more,
});
const flag = (
  key: Flags,
  name: string,
  when?: (brush: Brush) => boolean,
): BrushLine => ({ kind: 'flag', key, name, ...(when ? { when } : {}) });

/** The round tip, as a choice says it. */
export const ROUND = 'round';

export const TIP_NAMES: Readonly<Record<(typeof MADE_TIPS)[number], string>> = {
  graphite: msg('Pencil point'),
  chalk: msg('Chalk end'),
  wax: msg('Wax'),
  bristles: msg('Bristles'),
  dry: msg('Dry bristles'),
  drop: msg('Water drop'),
  spray: msg('Fine spray'),
  splatter: msg('Splashes'),
  specks: msg('Specks'),
  leaf: msg('Leaf'),
  grass: msg('Blades of grass'),
  cloud: msg('Puff of cloud'),
  smoke: msg('Wisp of smoke'),
  star: msg('Star of light'),
};

const TIPS = [
  { value: ROUND, name: msg('Round') },
  ...MADE_TIPS.map((name) => ({
    value: `made:${name}`,
    name: TIP_NAMES[name],
  })),
];

const BLEND_NAMES: Readonly<Record<string, string>> = {
  normal: msg('Normal'),
  behind: msg('Behind the paint there'),
  multiply: msg('Multiply'),
  screen: msg('Screen'),
  overlay: msg('Overlay'),
  darken: msg('Darken'),
  lighten: msg('Lighten'),
  subtract: msg('Subtract'),
  'color-dodge': msg('Color dodge'),
  'color-burn': msg('Color burn'),
  'linear-burn': msg('Linear burn'),
  'hard-mix': msg('Hard mix'),
  height: msg('High places first'),
  'linear-height': msg('High places first, softly'),
};
const blends = (all: readonly string[]) =>
  all.map((value) => ({ value, name: BLEND_NAMES[value] ?? value }));

const TEXTURE_NAMES: Readonly<Record<string, string>> = {
  noise: msg('Grain'),
  canvas: msg('Canvas weave'),
  paper: msg('Rough paper'),
  dots: msg('Dots'),
  stripes: msg('Stripes'),
  checker: msg('Checker'),
  grid: msg('Grid'),
  diagonal: msg('Diagonal'),
  crosshatch: msg('Crosshatch'),
  zigzag: msg('Zigzag'),
  waves: msg('Waves'),
  bricks: msg('Bricks'),
  triangles: msg('Triangles'),
};
export const NO_TEXTURE = 'none';

const textured = (brush: Brush) => !!brush.texture;
const eachDab = (brush: Brush) => textured(brush) && !!brush.textureEachTip;
const dual = (brush: Brush) => !!brush.dual;
const mixes = (brush: Brush) => !!brush.mixer;
const isRound = (brush: Brush) => !brush.tip;

export type BrushFold = {
  id: string;
  name: string;
  lines: readonly BrushLine[];
};

export const BRUSH_FOLDS: readonly BrushFold[] = [
  {
    id: 'tip',
    name: msg('Tip'),
    lines: [
      {
        kind: 'choice',
        key: 'tip',
        name: msg('Shape'),
        options: TIPS,
        usual: ROUND,
      },
      share('hardness', msg('Softness'), {
        usual: 100,
        turned: true,
        when: isRound,
      }),
      share('spacing', msg('Spacing'), {
        least: 1,
        most: 1000,
        slides: 200,
        usual: 25,
      }),
      share('roundness', msg('Roundness'), { least: 1, usual: 100 }),
      share('angle', msg('Angle'), { least: -180, most: 180, unit: '°' }),
      flag('aliased', msg('Hard pixels')),
      flag('noise', msg('Grain at the soft edge')),
      flag('flipX', msg('Mirrored')),
      flag('flipY', msg('Upside down')),
    ],
  },
  {
    id: 'varies',
    name: msg('How it varies'),
    lines: [
      share('sizeJitter', msg('Size')),
      share('minSize', msg('Thinnest')),
      share('angleJitter', msg('Turning')),
      share('roundnessJitter', msg('Flatness')),
      flag('follow', msg('Turns along the line')),
      share('taperIn', msg('Thin at the start'), {
        most: 2000,
        slides: 600,
      }),
      share('taperOut', msg('Thin at the end'), { most: 2000, slides: 600 }),
      flag('flipXJitter', msg('Mirrored now and then')),
      flag('flipYJitter', msg('Upside down now and then')),
    ],
  },
  {
    id: 'pen',
    name: msg('Pen'),
    lines: [
      flag('pressureSize', msg('Wider when pressed')),
      flag('pressureOpacity', msg('Stronger when pressed')),
      share('tilt', msg('Long when it leans')),
    ],
  },
  {
    id: 'scatter',
    name: msg('Scatter'),
    lines: [
      share('scatter', msg('How far'), { most: 1000, slides: 400 }),
      flag('scatterBoth', msg('Along the line too')),
      {
        kind: 'number',
        key: 'count',
        name: msg('At a time'),
        least: 1,
        most: 16,
        usual: 1,
        unit: '',
      },
    ],
  },
  {
    id: 'texture',
    name: msg('Texture'),
    lines: [
      {
        kind: 'choice',
        key: 'texture',
        name: msg('Paper'),
        usual: NO_TEXTURE,
        options: [
          { value: NO_TEXTURE, name: msg('None') },
          ...BRUSH_TEXTURES.map((value) => ({
            value,
            name: TEXTURE_NAMES[value] ?? value,
          })),
        ],
      },
      share('textureScale', msg('Size'), {
        least: 0.1,
        slides: 20,
        usual: 2,
        when: textured,
      }),
      share('textureDepth', msg('Depth'), { usual: 50, when: textured }),
      {
        kind: 'choice',
        key: 'textureMode',
        name: msg('Meets the paint'),
        options: blends(TEXTURE_MODES),
        usual: 'multiply',
        when: textured,
      },
      share('textureBrightness', msg('Brightness'), {
        least: -150,
        most: 150,
        unit: '',
        when: textured,
      }),
      share('textureContrast', msg('Contrast'), {
        least: -50,
        unit: '',
        when: textured,
      }),
      flag('textureInvert', msg('Light and dark swapped'), textured),
      flag('textureEachTip', msg('In each dab'), textured),
      share('textureDepthJitter', msg('Depth varies'), {
        when: eachDab,
      }),
      share('textureMinDepth', msg('Least depth'), { when: eachDab }),
    ],
  },
  {
    id: 'dual',
    name: msg('Second tip'),
    lines: [
      flag('dual', msg('Cut by a second tip')),
      {
        kind: 'choice',
        key: 'dualTip',
        name: msg('Shape'),
        options: TIPS,
        usual: ROUND,
        when: dual,
      },
      share('dualSize', msg('Size'), {
        least: 1,
        most: 500,
        slides: 200,
        usual: 50,
        when: dual,
      }),
      share('dualSpacing', msg('Spacing'), {
        least: 1,
        most: 1000,
        slides: 200,
        usual: 25,
        when: dual,
      }),
      share('dualScatter', msg('Scatter'), {
        most: 1000,
        slides: 400,
        when: dual,
      }),
      {
        kind: 'choice',
        key: 'dualBlend',
        name: msg('Meets the first'),
        options: blends(DUAL_BLENDS),
        usual: 'multiply',
        when: dual,
      },
      {
        kind: 'number',
        key: 'dualCount',
        name: msg('At a time'),
        least: 1,
        most: 16,
        usual: 1,
        unit: '',
        when: dual,
      },
    ],
  },
  {
    id: 'color',
    name: msg('Color that varies'),
    lines: [
      share('hueJitter', msg('Hue')),
      share('saturationJitter', msg('Saturation')),
      share('brightnessJitter', msg('Brightness')),
      share('purity', msg('Purity'), { least: -100, unit: '' }),
    ],
  },
  {
    id: 'paint',
    name: msg('Paint'),
    lines: [
      share('opacityJitter', msg('Strength varies')),
      share('flowJitter', msg('Flow varies')),
      {
        kind: 'number',
        key: 'fade',
        name: msg('Runs out after'),
        least: 0,
        most: 9999,
        slides: 500,
        usual: 0,
        unit: '',
      },
      flag('wetEdges', msg('Pools at its edges')),
      {
        kind: 'choice',
        key: 'blend',
        name: msg('Meets the paint there'),
        options: blends(BRUSH_BLENDS),
        usual: 'normal',
        when: (brush) => !brush.mixer,
      },
    ],
  },
  {
    id: 'mixer',
    name: msg('Mixing'),
    lines: [
      flag('mixer', msg('Mixes with what is there')),
      share('wet', msg('Picks up'), { usual: 50, when: mixes }),
      share('load', msg('Its own paint lasts'), { usual: 50, when: mixes }),
      share('mix', msg('Share of what is there'), { usual: 50, when: mixes }),
      flag('sampleAll', msg('From all that shows'), mixes),
      flag('dirty', msg('Stays on for the next stroke'), mixes),
    ],
  },
];

/** Whether a fold does anything to a brush: its mark. */
export const isUsed = ({ lines }: BrushFold, brush: Brush): boolean =>
  lines.some(({ key }) => {
    const value = brush[key];
    return value !== undefined && value !== false && value !== 0;
  });
