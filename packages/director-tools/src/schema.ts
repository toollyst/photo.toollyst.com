// An element's form as an agent fills it in (docs/ai-and-platform.md §5). The
// engine's prop specs stay the one source: each becomes a Zod type here, so
// the director lists it as JSON Schema and checks every call against it, and
// the engine's own value check still settles what is stored.
//
// The shapes can be held to strictly by a model provider: nothing optional
// (null instead: "leave it as it is"), no maps, nothing recursive. Every
// field says what it is.

import {
  type AnyTool,
  APPEARANCE_DASHES,
  APPEARANCE_PAINTS,
  APPEARANCE_TYPES,
  AREA_OPS,
  BRUSH_BLENDS,
  BRUSH_TEXTURES,
  CANVAS_BLEND_MODES,
  CURVE_CHANNELS,
  DEEPEST_LIST,
  DIRECTIONS,
  DUAL_BLENDS,
  type DualBlend,
  EFFECT_FIELDS,
  type EffectField,
  fieldSpec,
  getLayerSpec,
  LATIN_GAP,
  LINE_BREAKS,
  LINE_CAPS,
  LINE_JOINS,
  LIQUIFY_MODES,
  LISTS,
  lutAsset,
  MAX_ALTERNATE,
  MAX_APPEARANCE_DASHES,
  MAX_APPEARANCE_LENGTH,
  MAX_ARTBOARD_SIDE,
  MAX_CURVE_POINTS,
  MAX_DELAY,
  MAX_DURATION,
  MAX_OUTLINE_WIDTH,
  MAX_WIDTH_SHARE,
  MIN_DELAY,
  MIN_PLACEMENT,
  PARAGRAPH_RANGES,
  PATTERNS,
  type PropSpec,
  parseCube,
  RUB_MODES,
  STROKE_ALIGNS,
  STROKE_SIZE,
  TEXT_ALIGNS,
  TEXT_ALTERNATES,
  TEXT_COMPOSERS,
  TEXT_FIGURES,
  TEXT_LIGATURES,
  TEXTURE_MODES,
  VECTOR_EFFECT_TYPES,
  VIEW_TRACK,
  WIDE_MARKS,
  WIDTH_PROFILES,
} from '@photo/engine';
import { z } from 'zod';

import { holdAsset } from './assets';

const Seconds = z.number().min(0).max(MAX_DURATION);

const Keys = z.array(
  z.object({
    t: Seconds.describe('Seconds.'),
    value: z.number().describe('Its value then.'),
    ease: z
      .enum(['linear', 'smooth', 'hold'])
      .nullable()
      .describe('On to the next key; null straight.'),
  }),
);

/** A track's keyframes, by channel. */
/** A Live Paint face's gradient or pattern: a shape's fill values, checked as they are, named in a few words. */
export const FaceFillInput = z
  .record(z.string(), z.unknown())
  .superRefine((fill, context) => {
    const props = getLayerSpec('shape')?.props ?? {};
    const known = z.strictObject(
      Object.fromEntries(
        Object.entries(props).flatMap(([key, spec]) => {
          const input =
            key.startsWith('fill') && key !== 'fill' ? propInput(spec) : null;
          return input ? [[key, input.optional()]] : [];
        }),
      ),
    );
    for (const { message, path } of known.safeParse(fill).error?.issues ?? []) {
      context.addIssue({ code: 'custom', message, path });
    }
  })
  .describe(
    'A gradient or a pattern in place of the plain color, from it, across the face’s box: a shape’s fill values (help("layer:shape")), such as { fillStyle: "gradient", fillEnd, fillAngle } or { fillStyle: "pattern", fillPattern }.',
  );

export const TrackKeysInput = z.object({
  x: Keys.nullable().describe('Moved across, 0–1 of the picture.'),
  y: Keys.nullable().describe('Moved down, 0–1 of the picture.'),
  scale: Keys.nullable().describe('Scale, %.'),
  rotation: Keys.nullable().describe('Turned, degrees.'),
  opacity: Keys.nullable().describe('Opacity, 0–100.'),
});

/** A layer's track on a video timeline, as the agent gives it. */
const Hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .describe('#rrggbb.');

export const TrackInput = z.object({
  id: z
    .string()
    .describe(
      `A step or layer id; "${VIEW_TRACK}" is the whole picture: pan, zoom, fade from and to the fade color.`,
    ),
  start: Seconds.nullable().describe('When its clip starts; null at 0.'),
  end: Seconds.nullable().describe('When it ends; null at the end.'),
  fadeIn: Seconds.nullable().describe('Seconds it fades in.'),
  fadeOut: Seconds.nullable().describe('Seconds it fades out.'),
  fadeInColor: Hex.nullable().describe(
    'It fades in from this color; null, from what is under it.',
  ),
  fadeOutColor: Hex.nullable().describe(
    'It fades out to this color; null, to what is under it.',
  ),
  keys: TrackKeysInput.nullable().describe('Keyframes by channel; null none.'),
});

const unit = (min: number, max: number, what: string) =>
  z
    .number()
    .describe(`${what}, in parts of the image: ${min} to ${max}.`)
    .min(min)
    .max(max);

/** A side of a layer's box: any size, as a layer past the canvas (RT-139; was 4). */
const boxSide = (what: string) =>
  z
    .number()
    .describe(`${what}, in parts of the image: ${MIN_PLACEMENT} or more.`)
    .min(MIN_PLACEMENT);

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Letters and digits only, lower case: `g:Inter` → `ginter`. */
const bare = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** An option's label says nothing its value does not (`"g:Inter" (Inter)`). */
const repeats = (value: unknown, label: string) =>
  bare(label) !== '' && bare(String(value)).endsWith(bare(label));

/** What of a hint only says how the hand does it on the photo. */
const BY_HAND =
  /(^|(?<=\. ))(Drag the (frame|points)|Or pull the point|Press it first)\b[^.]*\.( |$)/g;

/** What a prop is, for the model: its label, its hint, and what the type cannot say. */
function describe(spec: PropSpec, extra = ''): string {
  const said = spec.hint?.replace(BY_HAND, '').trim();
  const hint = said ? sentence(said) : '';
  return [sentence(spec.label), hint, extra].filter(Boolean).join(' ');
}

/** The text of a `.cube` file an agent may send: a 65-point table, written out long. */
const MAX_CUBE = 16 * 1024 * 1024;

/** Without the fields given as null: what a value keeps is what was set. */
const withoutNulls = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== null),
  ) as { [K in keyof T]: Exclude<T[K], null> };

const percent = (what: string) =>
  z.number().min(0).max(100).optional().describe(what);

/** A color, or one seen through in part, or none. */
const PART = /^(#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?|transparent)$/;

const PaintColor = z.string().regex(/^(#[0-9a-fA-F]{6}|transparent)$/);

const length = (what: string, min = 0) =>
  z
    .number()
    .min(min)
    .max(MAX_APPEARANCE_LENGTH)
    .optional()
    .describe(`${what}, in % of the layer’s unit (its appearance says which).`);

/** One value of a live effect, as the engine's table has it; left out: its default. */
function effectField(field: EffectField): z.ZodType {
  const about =
    field.kind === 'number'
      ? `${field.about}${field.length ? ' % of the shorter side.' : ''} Default ${field.default}.`
      : field.kind === 'list'
        ? field.about
        : `${field.about} Default ${field.default}.`;
  if (field.kind === 'choice') {
    return z
      .enum(field.options as [string, ...string[]])
      .optional()
      .describe(about);
  }
  if (field.kind === 'switch') return z.boolean().optional().describe(about);
  if (field.kind === 'list') {
    return z
      .array(z.number().int().min(1))
      .max(field.most)
      .optional()
      .describe(about);
  }
  // No least or most (±Infinity): as far as asked that way.
  const least = Number.isFinite(field.min)
    ? z.number().min(field.min)
    : z.number();
  const number = Number.isFinite(field.max) ? least.max(field.max) : least;
  return (field.whole ? number.int() : number).optional().describe(about);
}

/** One live effect on an outline (Illustrator's Effect menu), by its type. */
export const EffectInput = z.discriminatedUnion(
  'type',
  VECTOR_EFFECT_TYPES.map((type) =>
    z.object({
      type: z.literal(type),
      ...Object.fromEntries(
        Object.entries(EFFECT_FIELDS[type]).map(([key, field]) => [
          key,
          effectField(field),
        ]),
      ),
      hidden: z.boolean().optional().describe('Kept but not drawn.'),
    }),
  ) as unknown as [
    z.ZodObject<{ type: z.ZodLiteral<string> }>,
    ...z.ZodObject<{ type: z.ZodLiteral<string> }>[],
  ],
);

/**
 * One fill or stroke of an object's appearance (Illustrator's Appearance
 * panel): give only what differs from the defaults.
 */
export const AppearanceEntryInput = z
  .object({
    type: z
      .enum(APPEARANCE_TYPES)
      .describe('"fill" inside, or "stroke" along the outline.'),
    paint: z
      .enum(APPEARANCE_PAINTS)
      .optional()
      .describe('"color" (default), or a gradient across the object.'),
    color: PaintColor.optional().describe(
      'Its color or a gradient’s start: #rrggbb or "transparent"; default #000000.',
    ),
    end: PaintColor.optional().describe('A gradient’s end; default #ffffff.'),
    stops: z
      .array(
        z.object({
          at: z.number().min(0).max(100).describe('Place along it, in %.'),
          color: PaintColor.describe('#rrggbb or "transparent".'),
        }),
      )
      .optional()
      .describe('A gradient’s colors between its ends.'),
    angle: z
      .number()
      .min(0)
      .max(360)
      .optional()
      .describe(
        'A linear gradient’s angle: 0 left to right, 90 (default) down.',
      ),
    opacity: percent('0–100; default 100.'),
    blend: z
      .enum(
        CANVAS_BLEND_MODES.map((mode) => mode.value) as [string, ...string[]],
      )
      .optional()
      .describe(
        'How it mixes with what the object draws under it; default "source-over" (normal).',
      ),
    width: length('A stroke’s width (default 1)'),
    align: z
      .enum(STROKE_ALIGNS)
      .optional()
      .describe(
        'On a closed outline: center (default), inside, outside. Text: center.',
      ),
    dash: z
      .enum(APPEARANCE_DASHES)
      .optional()
      .describe('Default "solid"; "custom" takes dashes.'),
    dashes: z
      .array(z.number().min(0).max(MAX_APPEARANCE_LENGTH))
      .max(MAX_APPEARANCE_DASHES)
      .optional()
      .describe('Custom: dash, gap, dash, gap… in % of the unit.'),
    cap: z.enum(LINE_CAPS).optional().describe('Ends; default round.'),
    join: z.enum(LINE_JOINS).optional().describe('Corners; default round.'),
    miterLimit: z
      .number()
      .min(1)
      .max(500)
      .optional()
      .describe('How far a miter corner reaches, in widths; default 10.'),
    profile: z
      .enum(WIDTH_PROFILES)
      .optional()
      .describe(
        'Width along it; default uniform; "custom" takes widths. Not on text.',
      ),
    widths: z
      .array(
        z.object({
          at: z.number().min(0).max(100).describe('Place along it, in %.'),
          width: z
            .number()
            .min(0)
            .max(MAX_WIDTH_SHARE)
            .describe('Its width there, in % of the width.'),
        }),
      )
      .optional()
      .describe('Width points.'),
    x: length('Moved across', -MAX_APPEARANCE_LENGTH),
    y: length('Moved down', -MAX_APPEARANCE_LENGTH),
    behind: z
      .boolean()
      .optional()
      .describe('Under the object’s own fill and outline.'),
    hidden: z.boolean().optional().describe('Not drawn; kept.'),
    effects: z
      .array(EffectInput)
      .optional()
      .describe(
        'Live effects on this one only, in order, after the object’s; lengths in % of the unit. Not on text.',
      ),
  })
  .describe('One fill or stroke; left out: the default.');

/** Character settings on a text's letters: give only those to set. */
export const CharacterStyleInput = {
  font: z
    .string()
    .optional()
    .describe('A font, as the layer’s `font` takes it (e.g. "g:Inter").'),
  weight: z
    .number()
    .int()
    .min(100)
    .max(900)
    .optional()
    .describe('400 regular, 700 bold, 900 black.'),
  scale: z
    .number()
    .min(0.01)
    .optional()
    .describe('Its size, % of the layer’s.'),
  color: z.string().optional().describe('#rrggbb.'),
  letterSpacing: z
    .number()
    .min(-100)
    .max(1000)
    .optional()
    .describe('Tracking, % of its size.'),
  baselineShift: z
    .number()
    .optional()
    .describe('Raised, % of its size; below 0 lowered.'),
  horizontalScale: z.number().min(0.01).optional().describe('%.'),
  verticalScale: z.number().min(0.01).optional().describe('%.'),
  uppercase: z.boolean().optional().describe('All caps.'),
  smallCaps: z
    .enum(['off', 'small', 'all-small'])
    .optional()
    .describe('Small caps.'),
  underline: z.boolean().optional().describe('Underlined.'),
  strikethrough: z.boolean().optional().describe('Struck through.'),
  italic: z.boolean().optional().describe('Faux italic.'),
  rotation: z
    .number()
    .min(-360)
    .max(360)
    .optional()
    .describe('Each letter turned about its middle, ° counterclockwise.'),
  nudge: z
    .number()
    .min(-1000)
    .max(1000)
    .optional()
    .describe(
      'Moved along the line, % of its size; the letters after stay (Touch Type).',
    ),
  script: z
    .enum(['normal', 'superscript', 'subscript'])
    .optional()
    .describe('Smaller, raised or lowered.'),
  ligatures: z.enum(TEXT_LIGATURES).optional().describe('As the layer’s.'),
  figures: z.enum(TEXT_FIGURES).optional().describe('As the layer’s.'),
  alternates: z.enum(TEXT_ALTERNATES).optional().describe('As the layer’s.'),
  alternate: z
    .number()
    .int()
    .min(0)
    .max(MAX_ALTERNATE)
    .optional()
    .describe(
      'Which alternate form of each letter the font has (Glyphs panel): 1 the first; 0 as it is.',
    ),
  mix: z
    .string()
    .optional()
    .describe(
      'Other fonts for its Latin, numbers, marks …, as the layer’s mix; "" none.',
    ),
  variations: z
    .string()
    .optional()
    .describe(
      'A variable font’s axes, as the layer’s: ""wght" 650, "wdth" 80" (font_axes).',
    ),
  noBreak: z
    .boolean()
    .optional()
    .describe(
      'No Break: these words stay on one line, so a last word never stands alone.',
    ),
};

/** A paragraph's length, in the range the engine keeps (RT-187). */
const paragraphLength = (
  key: keyof typeof PARAGRAPH_RANGES,
  description: string,
) =>
  z
    .number()
    .min(PARAGRAPH_RANGES[key][0])
    .max(PARAGRAPH_RANGES[key][1])
    .optional()
    .describe(description);

/** Paragraph settings, read from a paragraph's first letter. */
export const ParagraphStyleInput = {
  align: z.enum(TEXT_ALIGNS).optional().describe('How its lines line up.'),
  indentLeft: paragraphLength(
    'indentLeft',
    '% of the layer’s size, as the next too.',
  ),
  indentRight: paragraphLength('indentRight', '%.'),
  indentFirst: paragraphLength('indentFirst', 'Its first line more.'),
  spaceBefore: paragraphLength('spaceBefore', '%.'),
  spaceAfter: paragraphLength('spaceAfter', '%.'),
  tabStops: z
    .string()
    .optional()
    .describe(
      'Tab stops, % of the layer’s size from where lines start: "300 left; 600 decimal on ,; 900 right leader .". Past the last, every 300.',
    ),
  hyphenate: z
    .boolean()
    .optional()
    .describe(
      'Words break at line ends with a hyphen (the layer’s hyphenLanguage).',
    ),
  hyphenMinWord: z
    .number()
    .int()
    .min(2)
    .max(25)
    .optional()
    .describe('Letters.'),
  hyphenAfterFirst: z
    .number()
    .int()
    .min(1)
    .max(15)
    .optional()
    .describe('Letters before a break.'),
  hyphenBeforeLast: z
    .number()
    .int()
    .min(1)
    .max(15)
    .optional()
    .describe('Letters after a break.'),
  hyphenLimit: z
    .number()
    .int()
    .min(0)
    .max(25)
    .optional()
    .describe('Hyphens in a row; 0 any.'),
  hyphenZone: paragraphLength('hyphenZone', '% of size.'),
  hangPunctuation: z
    .boolean()
    .optional()
    .describe('Punctuation hangs past the margins.'),
  composer: z
    .enum(TEXT_COMPOSERS)
    .optional()
    .describe('every-line: breaks weighed together, even lines.'),
  breaks: z
    .enum(LINE_BREAKS)
    .optional()
    .describe('Korean breaks between words, or at any letter.'),
  wideMarks: z
    .enum(WIDE_MARKS)
    .optional()
    .describe('Full-width marks: full, half where they meet, half.'),
  latinGap: z
    .number()
    .min(LATIN_GAP[0])
    .max(LATIN_GAP[1])
    .optional()
    .describe('Room between Korean and Latin, % of size.'),
  direction: z
    .enum(DIRECTIONS)
    .optional()
    .describe('rtl runs from the right; auto goes by its first letter.'),
  kashida: z
    .boolean()
    .optional()
    .describe('Justified Arabic drawn longer at its joins (on).'),
  list: z
    .enum(LISTS)
    .optional()
    .describe('A list’s item; its number is counted, never in the text.'),
  listMark: z
    .string()
    .optional()
    .describe(
      'A bullet, or how the first number is written: 1. (1) 01 a. A. i. I. 가. ①',
    ),
  listLevel: z
    .number()
    .int()
    .min(0)
    .max(DEEPEST_LIST)
    .optional()
    .describe('How deep, from 0.'),
  listFrom: z.number().int().min(0).optional().describe('Number it starts at.'),
  hyphenCapitalized: z
    .boolean()
    .optional()
    .describe('Capitalized words break too.'),
  wordSpacingMin: z
    .number()
    .min(0)
    .max(1000)
    .optional()
    .describe(
      'Justification, % of a space: 80/100/133 by default; justified lines take min to max.',
    ),
  wordSpacingDesired: z.number().min(0).max(1000).optional().describe('%.'),
  wordSpacingMax: z.number().min(0).max(1000).optional().describe('%.'),
  letterSpacingMin: z
    .number()
    .min(-100)
    .max(500)
    .optional()
    .describe('Room added between letters, % of a space: 0/0/0.'),
  letterSpacingDesired: z.number().min(-100).max(500).optional().describe('%.'),
  letterSpacingMax: z.number().min(-100).max(500).optional().describe('%.'),
  glyphScalingMin: z
    .number()
    .min(50)
    .max(200)
    .optional()
    .describe('Letters’ width, %: 100/100/100.'),
  glyphScalingDesired: z.number().min(50).max(200).optional().describe('%.'),
  glyphScalingMax: z.number().min(50).max(200).optional().describe('%.'),
};

/**
 * A paint brush, as Photoshop's Brush Settings: give only what differs
 * from a hard round brush (every field may be left out).
 */
export const BrushInput = z
  .object({
    hardness: percent(
      'How much of the tip is solid before its edge fades: 100 hard (the default unless the stroke is soft), 0 all soft.',
    ),
    spacing: z
      .number()
      .min(1)
      .max(1000)
      .optional()
      .describe(
        'Dab to dab, in % of the tip size; 25 by default. Over 100 lays separate dots.',
      ),
    roundness: z
      .number()
      .min(1)
      .max(100)
      .optional()
      .describe('Tip height over width, %: low is a flat calligraphy nib.'),
    angle: z
      .number()
      .min(-360)
      .max(360)
      .optional()
      .describe('Degrees the tip is turned.'),
    aliased: z
      .boolean()
      .optional()
      .describe('A pencil: hard pixels, no smoothing.'),
    opacity: percent(
      'The most paint the stroke lays, however its dabs overlap.',
    ),
    flow: percent(
      'Paint per dab: low flow builds up where dabs overlap, like an airbrush.',
    ),
    sizeJitter: percent('How much each dab’s size varies.'),
    minSize: percent(
      'The smallest a dab gets from jitter, pressure or fade, % of the size.',
    ),
    angleJitter: percent('How much each dab turns.'),
    roundnessJitter: percent('How much each dab flattens.'),
    fade: z
      .number()
      .min(0)
      .max(9999)
      .optional()
      .describe('Dabs over which the tip shrinks to minSize: a tapering end.'),
    pressureSize: z
      .boolean()
      .optional()
      .describe('The stroke’s pressure makes dabs smaller.'),
    pressureOpacity: z
      .boolean()
      .optional()
      .describe('The stroke’s pressure makes dabs lighter.'),
    tilt: percent(
      'How much a leaning pen (the stroke’s tilt) draws the tip out, as a pencil’s side.',
    ),
    taperIn: z
      .number()
      .min(0)
      .max(2000)
      .optional()
      .describe('The stroke grows from nothing over this, % of its size.'),
    taperOut: z
      .number()
      .min(0)
      .max(2000)
      .optional()
      .describe('The stroke thins away over this at its end, % of its size.'),
    follow: z
      .boolean()
      .optional()
      .describe('The tip turns with the stroke’s direction.'),
    scatter: z
      .number()
      .min(0)
      .max(1000)
      .optional()
      .describe('How far dabs stray across the line, % of their size.'),
    scatterBoth: z
      .boolean()
      .optional()
      .describe('Scatter along the line too (Both Axes).'),
    count: z
      .number()
      .int()
      .min(1)
      .max(16)
      .optional()
      .describe('Dabs at each step.'),
    hueJitter: percent('How far each dab’s hue varies.'),
    saturationJitter: percent('How much each dab’s saturation drops.'),
    brightnessJitter: percent('How much each dab darkens.'),
    colorJitter: percent('How far each dab turns toward secondColor.'),
    secondColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional()
      .describe('The background color dabs turn toward, #rrggbb.'),
    purity: z
      .number()
      .min(-100)
      .max(100)
      .optional()
      .describe('The whole stroke’s color purer (up to 100) or greyer.'),
    opacityJitter: percent('How much each dab’s paint varies.'),
    flowJitter: percent('How much each dab’s flow varies.'),
    texture: z
      .enum(BRUSH_TEXTURES as [string, ...string[]])
      .optional()
      .describe(
        'Grain in the paint: noise, canvas weave, rough paper, or a pattern’s (dark cuts).',
      ),
    textureScale: z
      .number()
      .min(0.1)
      .max(100)
      .optional()
      .describe(
        'The texture’s size, % of the picture’s shorter side; 2 by default.',
      ),
    textureDepth: percent('How deep the texture cuts; 50 by default.'),
    textureMode: z
      .enum(TEXTURE_MODES as [string, ...string[]])
      .optional()
      .describe('How the texture meets the paint; multiply by default.'),
    textureInvert: z.boolean().optional().describe('The texture inverted.'),
    textureBrightness: z
      .number()
      .min(-150)
      .max(150)
      .optional()
      .describe('The texture lighter or darker.'),
    textureContrast: z
      .number()
      .min(-50)
      .max(100)
      .optional()
      .describe('The texture’s contrast.'),
    textureEachTip: z
      .boolean()
      .optional()
      .describe('Cut into each dab as laid (Texture Each Tip).'),
    textureDepthJitter: percent('Each tip only: how much its depth varies.'),
    textureMinDepth: percent('Each tip only: the least depth.'),
    noise: z.boolean().optional().describe('Noise in the tip’s soft edge.'),
    wetEdges: z
      .boolean()
      .optional()
      .describe('Paint pools at the edges, as watercolor.'),
    smoothing: percent('Evens out a shaky line.'),
    blend: z
      .enum(BRUSH_BLENDS as [string, ...string[]])
      .optional()
      .describe(
        'How the paint meets paint under it on the layer: behind paints only where it is clear.',
      ),
    pattern: z
      .enum(PATTERNS)
      .optional()
      .describe(
        'Pattern stamp: paints this pattern, fixed to the picture, instead of a plain color.',
      ),
    patternColor: z
      .string()
      .regex(/^(#[0-9a-fA-F]{6}|transparent)$/)
      .optional()
      .describe('The pattern’s color; the stroke’s color by default.'),
    patternBackground: z
      .string()
      .regex(/^(#[0-9a-fA-F]{6}|transparent)$/)
      .optional()
      .describe('Its other color; transparent by default.'),
    patternSize: z
      .number()
      .min(0.5)
      .max(100)
      .optional()
      .describe('One repeat’s width, % of the shorter side; 5 by default.'),
    patternAngle: z
      .number()
      .min(-180)
      .max(180)
      .optional()
      .describe('Degrees the pattern is turned.'),
    mixer: z
      .boolean()
      .optional()
      .describe(
        'Mixer brush: picks up the wet paint under it and mixes it with its color.',
      ),
    wet: percent(
      'Mixer: paint picked up from the canvas; 0 dry, 50 by default.',
    ),
    load: percent(
      'Mixer: how long its color lasts; 100 never runs out, 50 by default.',
    ),
    mix: percent('Mixer: canvas paint over its color; 50 by default.'),
    sampleAll: z
      .boolean()
      .optional()
      .describe('Mixer: picks up from everything under the layer too.'),
    dirty: z
      .boolean()
      .optional()
      .describe('Mixer: keeps what it picked up for the next stroke.'),
    flipX: z
      .boolean()
      .optional()
      .describe('The tip mirrored across (Brush Tip Shape’s Flip X).'),
    flipY: z.boolean().optional().describe('The tip mirrored up and down.'),
    flipXJitter: z
      .boolean()
      .optional()
      .describe('Each dab flipped across at random (shows on a sampled tip).'),
    flipYJitter: z
      .boolean()
      .optional()
      .describe('Each dab flipped up and down at random.'),
    dual: z
      .boolean()
      .optional()
      .describe(
        'Dual brush: a second round tip’s marks along the stroke cut into the first’s.',
      ),
    dualSize: z
      .number()
      .min(1)
      .max(500)
      .optional()
      .describe('Dual: the second tip’s size, % of the brush; 50.'),
    dualSpacing: z
      .number()
      .min(1)
      .max(1000)
      .optional()
      .describe('Dual: its spacing, % of its size; 25.'),
    dualScatter: z
      .number()
      .min(0)
      .max(1000)
      .optional()
      .describe('Dual: how far its dabs stray, % of their size.'),
    dualCount: z
      .number()
      .int()
      .min(1)
      .max(16)
      .optional()
      .describe('Dual: its dabs at each step.'),
    dualBlend: z
      .enum(DUAL_BLENDS as [DualBlend, ...DualBlend[]])
      .optional()
      .describe('Dual: how its marks meet the first tip’s; multiply.'),
  })
  .describe('The brush; leave out what a hard round brush does.');

/** A pen's pressure at each point of a stroke. */
export const PressureInput = z
  .array(z.number().min(0).max(1))
  .describe('Pen pressure 0–1 at each point (one for each x, y pair).');

/** How a pen leans at each point of a stroke. */
export const TiltInput = z
  .array(z.number().min(-1).max(1))
  .describe(
    'How the pen leans at each point, x and y: 0 upright to 1 flat, right and down.',
  );

/**
 * A brush stroke as an agent gives it: where the brush goes and how wide.
 * A prop of strokes, retouching and liquify take it, each adding what it
 * takes besides (`extra`).
 */
export const strokeInput = <T extends z.ZodRawShape>(extra: T) =>
  z.object({
    points: z
      .array(z.number())
      .min(2)
      .describe(
        'Where it goes, as flat x, y pairs in 0–1 of the picture: [x1, y1, x2, y2, …]; one pair, a dot.',
      ),
    size: z
      .number()
      .min(STROKE_SIZE.min)
      .max(STROKE_SIZE.max)
      .describe('Brush width, in % of the picture’s shorter side.'),
    ...extra,
  });

/** A stroke that reaches only colors like the one under the brush. */
export const AUTO_MASK_FIELDS = {
  autoMask: z
    .number()
    .min(1)
    .max(100)
    .nullish()
    .describe('Auto Mask: only colors this near (ΔE); 25 usual.'),
};

/** A mask's: what its auto mask looks at. */
const AUTO_MASK_UNDER = {
  autoMaskUnder: z
    .boolean()
    .nullish()
    .describe('autoMask by what is under it.'),
};

/** Paint's: Photoshop's Sampling: Once and Limits: Contiguous. */
export const SAMPLE_ONCE = {
  sampleOnce: z.boolean().nullish().describe('autoMask by where it began.'),
  contiguous: z.boolean().nullish().describe('autoMask joined to its path.'),
};

/** All of a kept stroke's, a mask's too. */
const MASK_LIKE_FIELDS = {
  ...AUTO_MASK_FIELDS,
  ...SAMPLE_ONCE,
  ...AUTO_MASK_UNDER,
};

/**
 * What a copying brush's stroke holds (`StrokesProp.holds`): left out of
 * the input, a clone set again would lose its source.
 */
const SOURCE_FIELDS = {
  from: z
    .union([
      z.array(z.number()).length(2),
      z.object({
        x: z.number().describe('Across, 0–1.'),
        y: z.number().describe('Down, 0–1.'),
      }),
    ])
    .nullish()
    .describe(
      'x, y the first point copies from; heal without it finds its own.',
    ),
  fromTransform: z
    .object({
      width: z.number().min(-1000).max(1000).describe('Width, %.'),
      height: z.number().min(-1000).max(1000).describe('Height, %.'),
      angle: z.number().min(-360).max(360).describe('Turn, °.'),
    })
    .nullish()
    .describe('The source scaled (%, − flips), turned (°).'),
};

/** What a Liquify stroke holds. */
const WARP_FIELDS = {
  mode: z.enum(LIQUIFY_MODES).nullish().describe('What the brush does.'),
  strength: z
    .number()
    .min(1)
    .max(100)
    .nullish()
    .describe('How strongly, 1–100.'),
};

/** What a stroke that rubs holds. */
const RUB_FIELDS = {
  rub: z
    .enum(RUB_MODES)
    .nullish()
    .describe(
      'smudge (default; with a color, that on the finger), blur, sharpen.',
    ),
  strength: WARP_FIELDS.strength,
};

/** A stroke as the engine keeps it: no nulls, `erase` false, `from` a point. */
function strokeOut(value: Record<string, unknown>): Record<string, unknown> {
  const { from, ...rest } = withoutNulls(value);
  return {
    ...rest,
    erase: rest.erase ?? false,
    ...(Array.isArray(from)
      ? { from: { x: from[0], y: from[1] } }
      : from
        ? { from }
        : {}),
  };
}

/**
 * The Zod type of a prop's value, described, or null for the props an agent
 * does not set: an asset's pixels come from merging or rasterizing (the
 * `layer` tool), never typed.
 */
export function propInput(spec: PropSpec): z.ZodType | null {
  if (spec.told) return null;
  switch (spec.type) {
    case 'number': {
      const unit = spec.unit ? ` ${spec.unit}` : '';
      const low = Number.isFinite(spec.min);
      const high = Number.isFinite(spec.max);
      // No least or most (±Infinity): as far as asked that way.
      const number = z.number();
      const least = low ? number.min(spec.min) : number;
      return (high ? least.max(spec.max) : least).describe(
        describe(
          spec,
          low && high
            ? `${spec.min} to ${spec.max}${unit}.`
            : low
              ? `${spec.min}${unit} or more.`
              : high
                ? `${spec.max}${unit} or less.`
                : `Any number${unit ? `, in${unit}` : ''}.`,
        ),
      );
    }
    case 'boolean':
      return z.boolean().describe(describe(spec));
    case 'select': {
      const labels = spec.options
        .map((option) =>
          repeats(option.value, option.label)
            ? JSON.stringify(option.value)
            : `${JSON.stringify(option.value)} (${option.label})`,
        )
        .join(', ');
      const values = spec.options.map((option) => option.value);
      const own = typeof spec.default === 'number' ? z.number() : z.string();
      const choice: z.ZodType = values.every((v) => typeof v === 'string')
        ? z.enum(values as [string, ...string[]])
        : values.length === 1
          ? z.literal(values[0])
          : z.union(
              values.map((v) => z.literal(v)) as unknown as [
                z.ZodType,
                z.ZodType,
              ],
            );
      return (spec.custom ? z.union([choice, own]) : choice).describe(
        describe(
          spec,
          `One of: ${labels}.${spec.custom ? ` Another ${typeof spec.default} is taken too.` : ''}`,
        ),
      );
    }
    case 'color':
      return z
        .string()
        .regex(
          spec.alpha === 'part'
            ? PART
            : spec.alpha
              ? /^(#[0-9a-fA-F]{6}|transparent)$/
              : /^#[0-9a-fA-F]{6}$/,
        )
        .describe(
          describe(
            spec,
            spec.alpha === 'part'
              ? 'A color as #rrggbb(aa), or "transparent".'
              : spec.alpha
                ? 'A color as #rrggbb, or "transparent".'
                : 'A color as #rrggbb.',
          ),
        );
    case 'text': {
      const most = spec.maxLength ?? 500;
      return (
        Number.isFinite(most) ? z.string().max(most) : z.string()
      ).describe(describe(spec));
    }
    case 'rect':
      return spec.free === 'anywhere'
        ? z
            .object({
              x: z.number().describe('Left edge, 0–1 of the image.'),
              y: z.number().describe('Top edge, 0–1 of the image.'),
              width: z.number().positive().describe('Width, 0–1.'),
              height: z.number().positive().describe('Height, 0–1.'),
            })
            .describe(
              describe(spec, 'An area of the image; it may reach past it.'),
            )
        : spec.free
          ? z
              .object({
                x: unit(-16, 1, 'Left edge'),
                y: unit(-16, 1, 'Top edge'),
                width: unit(MIN_PLACEMENT, 16, 'Width'),
                height: unit(MIN_PLACEMENT, 16, 'Height'),
              })
              .describe(
                describe(spec, 'An area of the image; it may reach past it.'),
              )
          : z
              .object({
                x: unit(0, 1, 'Left edge'),
                y: unit(0, 1, 'Top edge'),
                width: unit(MIN_PLACEMENT, 1, 'Width'),
                height: unit(MIN_PLACEMENT, 1, 'Height'),
              })
              .describe(
                describe(spec, 'An area of the image, kept inside it.'),
              );
    case 'transform':
      return z
        .object({
          x: z.number().describe('Left edge, in image widths.'),
          y: z.number().describe('Top edge, in image heights.'),
          width: boxSide('Width'),
          height: boxSide('Height'),
          rotation: z
            .number()
            .min(-180)
            .max(180)
            .describe('Degrees clockwise about its center.'),
        })
        .describe(
          // Not the hint: it says how to drag the box on the canvas.
          describe(
            { ...spec, hint: undefined },
            'A box on the image: 0,0 is the top left and 1,1 the bottom right. It may reach past the edges. Its flip, skew and bend stay (reshape sets them).',
          ),
        );
    case 'line':
      return z
        .object({
          x1: z.number().min(-1).max(2).describe('Start, across: 0 to 1.'),
          y1: z.number().min(-1).max(2).describe('Start, down: 0 to 1.'),
          x2: z.number().min(-1).max(2).describe('End, across: 0 to 1.'),
          y2: z.number().min(-1).max(2).describe('End, down: 0 to 1.'),
        })
        .describe(describe(spec, 'Two points on the image.'));
    case 'curve': {
      const points = (what: string) =>
        z
          .array(z.number().min(0).max(1))
          .min(4)
          .max(MAX_CURVE_POINTS * 2)
          .describe(
            `${what}: points as flat input, output pairs in 0 to 1, from dark to bright. [0, 0, 1, 1] changes nothing.`,
          );
      return z
        .object(
          Object.fromEntries(
            CURVE_CHANNELS.map((channel) => [
              channel,
              points(
                channel === 'rgb'
                  ? 'All channels together, applied last'
                  : `The ${channel} channel`,
              ),
            ]),
          ),
        )
        .describe(describe(spec, 'A tone curve for each channel.'));
    }
    case 'photos':
      return z
        .array(z.string().min(1).describe('Id of an open photo.'))
        .max(spec.max)
        .describe(
          describe(
            spec,
            `Ids of other open photos, in order, up to ${spec.max}.${spec.selfFirst === false ? '' : ' The photo being edited comes first by itself.'}`,
          ),
        );
    case 'path': {
      const near = z.number().min(-3).max(4);
      const place = spec.free ? z.number() : near;
      const x = place.describe('Across: 0 left, 1 right.');
      const y = place.describe('Down: 0 top, 1 bottom.');
      const point = z
        .object({ x, y })
        .describe('A position in the layer’s box.');
      return z
        .array(
          z
            .object({
              closed: z
                .boolean()
                .describe('True to join the last point back to the first.'),
              points: z
                .array(
                  z
                    .object({
                      x,
                      y,
                      in: point
                        .nullable()
                        .describe(
                          'Curve handle toward the previous point; null for a corner.',
                        ),
                      out: point
                        .nullable()
                        .describe(
                          'Curve handle toward the next point; null for a corner.',
                        ),
                    })
                    .describe(
                      'An anchor point, with its curve handles as positions (not offsets).',
                    ),
                )
                .min(1)
                .describe('The points, in drawing order.'),
            })
            .describe('One continuous line or shape.'),
        )
        .min(1)
        .describe(
          describe(
            spec,
            `${spec.whole ? '' : 'A vector path in 0–1 units of the layer’s box (placement): 0,0 its top left, 1,1 its bottom right. '}Curves are cubic Béziers through the handles.`,
          ),
        );
    }
    case 'strokes':
      return z
        .array(
          strokeInput({
            erase: z
              .boolean()
              .nullish()
              .describe('Takes away what earlier strokes painted.'),
            color: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}$/)
              .nullable()
              .describe('Paint as #rrggbb; null for black. A mask ignores it.'),
            soft: z
              .number()
              .min(0)
              .max(100)
              .nullable()
              .describe('Edge fade, 0 hard (null) to 100 soft.'),
            pressure: PressureInput.nullable().optional(),
            tilt: TiltInput.nullable().optional(),
            // Paint and brush masks: retouching copies or pushes instead.
            ...(spec.holds?.length ? {} : MASK_LIKE_FIELDS),
            brush: BrushInput.nullable()
              .optional()
              .describe(
                'Paint only: a brush (spacing, flow, texture …); null, a plain round one.',
              ),
            ...(spec.holds?.includes('source') ? SOURCE_FIELDS : {}),
            ...(spec.holds?.includes('warp') ? WARP_FIELDS : {}),
            ...(spec.holds?.includes('rub') ? RUB_FIELDS : {}),
          })
            .transform(strokeOut)
            .describe('One brush stroke.'),
        )
        .describe(
          describe(
            spec,
            'Brush strokes in the order painted; later ones go over earlier ones.',
          ),
        );
    case 'lut':
      return z
        .object({
          name: z
            .string()
            .describe('A name for the look, as the person will read it.'),
          cube: z
            .string()
            .min(1)
            .max(MAX_CUBE)
            .describe(
              'The text of a .cube file (a 3D table or 1D curves), as Resolve and Photoshop write it.',
            ),
        })
        .transform(({ name, cube }, check) => {
          try {
            const parsed = parseCube(cube);
            // The file's own table, in floats, held for the edit that
            // names it (`assets.ts`).
            const { id, blob } = lutAsset(parsed);
            holdAsset(id, blob);
            return { name: name || parsed.title, asset: id };
          } catch (error) {
            check.addIssue({
              code: 'custom',
              message: error instanceof Error ? error.message : String(error),
            });
            return z.NEVER;
          }
        })
        .describe(
          describe(
            spec,
            'A color look from a .cube file’s text; kept as the file’s own table.',
          ),
        );
    case 'colors': {
      const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
      return z
        .array(
          z.union([
            hex,
            z.object({
              color: hex.describe('The color kept.'),
              as: z
                .string()
                .regex(/^(#[0-9a-fA-F]{6}|transparent)$/)
                .optional()
                .describe('Drawn as this instead: #rrggbb or "transparent".'),
            }),
          ]),
        )
        .max(spec.most)
        .describe(describe(spec, '#rrggbb, or { color, as }. [] for none.'));
    }
    case 'stops':
      return z
        .array(
          z.object({
            at: z.number().min(0).max(100).describe('Place along it, in %.'),
            color: z
              .string()
              .regex(PART)
              .describe('#rrggbb(aa) or "transparent".'),
          }),
        )
        .describe(
          describe(spec, '[] for two colors. Sorted by place when drawn.'),
        );
    case 'widths':
      return z
        .array(
          z.object({
            at: z.number().min(0).max(100).describe('Place along it, in %.'),
            width: z
              .number()
              .min(0)
              .max(MAX_WIDTH_SHARE)
              .describe('Its width there, in % of the width.'),
            one: z
              .number()
              .min(0)
              .max(MAX_WIDTH_SHARE)
              .optional()
              .describe(
                'How much of `width` is on its right, as the line runs; half of it when left out.',
              ),
          }),
        )
        .describe(describe(spec, '[] for one width.'));
    case 'frames':
      return z
        .array(
          z.object({
            delay: z
              .number()
              .min(MIN_DELAY)
              .max(MAX_DELAY)
              .describe('How long it shows, in ms.'),
            changes: z
              .array(
                z.object({
                  id: z.string().describe('A step id or layer id.'),
                  hidden: z
                    .boolean()
                    .nullable()
                    .describe(
                      'Hidden or shown here; null as the document has it.',
                    ),
                  dx: z
                    .number()
                    .nullable()
                    .describe('Moved across, in 0–1 of the picture.'),
                  dy: z
                    .number()
                    .nullable()
                    .describe('Moved down, in 0–1 of the picture.'),
                  opacity: z
                    .number()
                    .min(0)
                    .max(100)
                    .nullable()
                    .describe('Its opacity here; null as it is.'),
                }),
              )
              .describe('How layers differ from the document in this frame.'),
          }),
        )
        .describe(describe(spec, 'In order; each frame’s changes.'));
    case 'tracks':
      return z.array(TrackInput).describe(describe(spec, 'One a layer.'));
    case 'appearance':
      return z
        .array(AppearanceEntryInput)
        .describe(
          describe(
            spec,
            `Top first; [] for none. Unit: ${spec.of ? 'the picture’s shorter side' : 'the font size'}.`,
          ),
        );
    case 'sets':
      return z
        .array(
          z.object({
            of: z
              .enum(Object.keys(spec.of) as [string, ...string[]])
              .describe('Which kind it is.'),
            values: z
              .record(z.string(), z.unknown())
              .describe('What is set of it; the rest is as by default.'),
          }),
        )
        .superRefine((items, context) => {
          for (const [index, { of, values }] of items.entries()) {
            const { props } = spec.of[of];
            for (const [key, value] of Object.entries(values)) {
              const input = props[key] && propInput(props[key]);
              const said = input
                ? (input.safeParse(value).error?.issues[0].message ?? '')
                : `not a value of ${of}`;
              if (said) {
                context.addIssue({
                  code: 'custom',
                  path: [index, 'values', key],
                  message: said,
                });
              }
            }
          }
        })
        .describe(
          describe(
            spec,
            '[] for none; values: by the same names as the one it has.',
          ),
        );
    case 'effects':
      return z
        .array(EffectInput)
        .describe(describe(spec, 'In order; [] for none.'));
    case 'mesh':
      return z
        .object({
          columns: z.number().int().min(2).describe('Across.'),
          rows: z.number().int().min(2).describe('Down.'),
          points: z
            .array(z.number())
            .describe('x, y per point, rows from top left, 0–1 of the box.'),
        })
        .describe(describe(spec, 'With warp "mesh".'));
    case 'colorMesh':
      return z
        .object({
          columns: z.number().int().min(2).describe('Points across.'),
          rows: z.number().int().min(2).describe('Points down.'),
          points: z
            .array(z.number())
            .describe('x, y per point, rows from top left, 0–1 of the box.'),
          colors: z
            .array(z.string().regex(/^#[0-9a-fA-F]{6}$/))
            .describe('#rrggbb per point.'),
          opacity: z
            .array(z.number().min(0).max(100))
            .optional()
            .describe('0–100 per point; left out, all 100.'),
        })
        .describe(describe(spec, 'The whole mesh.'));
    case 'colorPoints':
      return z
        .array(
          z.object({
            x: z
              .number()
              .min(0)
              .max(1)
              .describe(
                `Across, 0–1 of the ${spec.whole ? 'picture' : 'box'}.`,
              ),
            y: z
              .number()
              .min(0)
              .max(1)
              .describe(`Down, 0–1 of the ${spec.whole ? 'picture' : 'box'}.`),
            color: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/)
              .describe('#rrggbb, or #rrggbbaa.'),
            spread: z
              .number()
              .min(0)
              .max(100)
              .describe('How far it reaches, 0–100.'),
            line: z
              .number()
              .int()
              .min(0)
              .optional()
              .describe(
                'Lines mode: points of the same number join, in order; left out, a point.',
              ),
          }),
        )
        .describe(describe(spec, 'With fillStyle "freeform".'));
    case 'runs':
      return z
        .array(
          z.object({
            start: z
              .number()
              .int()
              .min(0)
              .describe('Its first letter, from 0.'),
            end: z.number().int().min(1).describe('After its last letter.'),
            ...CharacterStyleInput,
            ...ParagraphStyleInput,
            characterStyle: z
              .string()
              .optional()
              .describe('The named style it follows.'),
            paragraphStyle: z
              .string()
              .optional()
              .describe('The paragraph style it follows.'),
            swatch: z.string().optional().describe('The swatch it follows.'),
          }),
        )
        .describe(
          describe(
            spec,
            'Letters count code points; a paragraph takes its settings from its first letter. text_style sets them by words.',
          ),
        );
    case 'paints':
      return z
        .array(
          z.object({
            x: z.number().describe('Across, 0–1 of the box.'),
            y: z.number().describe('Down, 0–1 of the box.'),
            color: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}$/)
              .describe('#rrggbb.'),
            ...(spec.edges
              ? {
                  width: z
                    .number()
                    .min(0)
                    .max(MAX_OUTLINE_WIDTH)
                    .optional()
                    .describe('% of the shorter side; 0 hides it.'),
                }
              : spec.fills
                ? { fill: FaceFillInput.optional() }
                : {}),
          }),
        )
        .describe(
          describe(
            spec,
            spec.edges
              ? 'Each on the edge nearest its point; path_ops paint sets them by a point on the picture.'
              : 'Each fills the face its point is in, the last one wins; path_ops paint sets them by a point on the picture.',
          ),
        );
    case 'pen':
      return z
        .array(
          z.object({
            at: z.number().min(0).max(100).describe('Where, % along the line.'),
            pressure: z
              .number()
              .min(0)
              .max(1)
              .nullable()
              .describe('0 light to 1 hard; null unsaid.'),
            tilt: z
              .number()
              .min(0)
              .max(1)
              .nullable()
              .describe('0 upright, 1 lying flat.'),
            bearing: z
              .number()
              .min(-180)
              .max(180)
              .nullable()
              .describe('Which way it leans, degrees.'),
            rotation: z
              .number()
              .min(-180)
              .max(180)
              .nullable()
              .describe('Its barrel’s turn, degrees.'),
          }),
        )
        .describe(
          describe(
            spec,
            'In order along the line; a brush varying by one of them reads it.',
          ),
        );
    case 'overrides':
      return z
        .array(
          z.object({
            id: z.string().describe('A stepId of the original.'),
            values: z
              .record(z.string(), z.unknown())
              .describe(
                'Its look here by name: fill, stroke, strokeWidth, opacity, blend, appearance …',
              ),
          }),
        )
        .describe(
          describe(
            spec,
            'Only look settings count; [] draws the original as it is.',
          ),
        );
    case 'pins':
      return z
        .array(
          z.object({
            x: z
              .number()
              .describe('Across, 0–1 of the picture; past it is off it.'),
            y: z.number().describe('Down, the same.'),
            blur: z
              .number()
              .min(0)
              .max(100)
              .describe('The blur there, in % of the strength.'),
          }),
        )
        .describe(
          describe(spec, 'Between pins the blur passes smoothly; [] is sharp.'),
        );
    case 'symbols':
      return z
        .array(
          z.object({
            x: z.number().describe('Its middle across, 0–1 of the box.'),
            y: z.number().describe('Down, 0–1 of the box.'),
            size: z
              .number()
              .min(0.1)
              .max(400)
              .describe('Its height, % of the box’s shorter side.'),
            rotation: z.number().nullable().describe('Degrees clockwise.'),
            opacity: z.number().min(0).max(100).nullable().describe('0–100.'),
            tint: z
              .string()
              .regex(/^#[0-9a-fA-F]{6}$/)
              .nullable()
              .describe('Stained toward #rrggbb, its light kept.'),
            tintAmount: z
              .number()
              .min(0)
              .max(100)
              .nullable()
              .describe('0–100.'),
          }),
        )
        .describe(describe(spec, 'paint with symbols sprays and pushes them.'));
    case 'artboards':
      return z
        .array(
          z.object({
            name: z
              .string()
              .min(1)
              .describe('The page’s name, also its file’s.'),
            x: z.number().int().describe('Left, in pixels of the canvas.'),
            y: z.number().int().describe('Top, in pixels of the canvas.'),
            width: z
              .number()
              .int()
              .min(1)
              .max(MAX_ARTBOARD_SIDE)
              .describe('Width in pixels.'),
            height: z
              .number()
              .int()
              .min(1)
              .max(MAX_ARTBOARD_SIDE)
              .describe('Height in pixels.'),
          }),
        )
        .max(spec.max)
        .describe(
          describe(spec, 'Pages in order; [] saves the picture whole.'),
        );
    case 'placements':
      return z
        .array(
          z.object({
            x: z.number().describe('Left, 0–1 of the image width.'),
            y: z.number().describe('Top, 0–1 of the image height.'),
            width: boxSide('Width'),
            height: boxSide('Height'),
            rotation: z.number().min(-180).max(180).describe('Degrees.'),
          }),
        )
        .max(spec.max ?? Number.MAX_SAFE_INTEGER)
        .describe(describe(spec, 'Boxes on the image, in order.'));
    case 'area':
      return z
        .object({
          parts: z
            .array(
              z.object({
                op: z.enum(AREA_OPS).describe('With the parts before it.'),
                shape: z
                  .object({ kind: z.string().describe('What shape.') })
                  .passthrough()
                  .describe('As select_area makes them (get_photo shows).'),
              }),
            )
            .describe('In order.'),
          feather: z
            .number()
            .min(0)
            .optional()
            .describe('Soft edge, % of the shorter side.'),
          invert: z.boolean().optional().describe('All but it.'),
          modify: z
            .array(
              z
                .object({ kind: z.string().describe('What change.') })
                .passthrough(),
            )
            .optional()
            .describe(
              'Changes of the shapes together, in order: expand, contract, border, smooth ({ amount } %), grow, similar ({ tolerance }), edge (as selection’s refine).',
            ),
        })
        .nullable()
        .describe(describe(spec, 'Easier: select_area with `mask`.'));
    // Pixels come from merging or rasterizing (the layer tool), not typed;
    // a face's points from the model (reshape_face).
    case 'asset':
    case 'landmarks':
    // Where a mockup's art lies: reshape's mockup.
    case 'laid':
    // A lens's profile is found from the photo's file: copy_to_all_photos's lens_profile.
    case 'lens':
    // Measured on a photo of white paper: copy_to_all_photos's white_paper.
    case 'flat':
    // What text wraps around comes from the layers above it (Text wrap).
    case 'wraps':
      return null;
  }
}

/** The fields of an element (a layer's tool) an agent can set, by key, in form order. */
export function toolFields(tool: AnyTool): Record<string, z.ZodType> {
  const fields: Record<string, z.ZodType> = {};
  for (const key of Object.keys(tool.fields)) {
    const input = propInput(fieldSpec(tool, key));
    if (input) fields[key] = input;
  }
  return fields;
}

/**
 * An element's whole form as one object: every field, each also taking null for
 * "leave it at its default" (or as it is, when changing a step).
 */
export function toolInput(tool: AnyTool): z.ZodType {
  return z
    .object(
      Object.fromEntries(
        Object.entries(toolFields(tool)).map(([key, input]) => [
          key,
          input.nullable(),
        ]),
      ),
    )
    .describe(`${tool.name}: ${tool.description}`);
}
