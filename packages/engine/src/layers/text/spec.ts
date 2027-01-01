import { identityWarp } from '../../core/place/placement';
import { WARP_STYLES } from '../../core/place/warp-styles';
import { readsFromRight } from '../../core/text/scripts';
import {
  LATIN_GAP,
  PARAGRAPH_DEFAULTS as P,
  PARAGRAPH_RANGES,
} from '../../core/text/text-runs';
import { prop } from '../../schema';
import { appearanceProp } from '../appearance';
import { defineLayer } from '../define';
import { effectsProp } from '../effects-prop';
import { ANCHOR_OPTIONS } from '../options';
import { anchoredBox, textAspect } from './boxes';
import { MOST_CELLS } from './flow';
import { GOOGLE_FONT, GOOGLE_FONTS } from './fonts';
import { HYPHEN_LANGUAGES } from './hyphenation';
import { isOnPath, MAX_ACROSS_DIGITS } from './layout';
import { PATH_EFFECTS } from './plan';
import { textVector } from './vector';

const tiled = (values: Record<string, unknown>) => values.repeat === true;
const single = (values: Record<string, unknown>) => values.repeat !== true;
/** Placed by hand: the box on the photo sets where it goes and how big it is. */
const free = (values: Record<string, unknown>) =>
  single(values) && values.position === 'free';
/** Wrapped in its box at a set size, rather than filling the box. */
const wrapped = (values: Record<string, unknown>) =>
  free(values) && values.fit === 'wrap';
/** Set along a path in its box (`path`), one line at its size. */
const onPath = isOnPath;
const hyphenating = (values: Record<string, unknown>) =>
  single(values) && values.hyphenate === true;

/** One of Photoshop's Justification settings, %. */
const spacing = (
  label: string,
  value: number,
  min: number,
  max: number,
  hint?: string,
) =>
  prop.number({
    label,
    ...(hint ? { hint } : {}),
    default: value,
    min,
    max,
    step: 1,
    unit: '%',
    visible: single,
  });
/** Wrapped lines across, which can run inside a shape and on into more boxes. */
const flowing = (values: Record<string, unknown>) =>
  wrapped(values) && !onPath(values) && values.orientation !== 'vertical';
/** In lines or columns, not on a path. */
const lined = (values: Record<string, unknown>) =>
  single(values) && !onPath(values);
const fromRightIn = (values: Record<string, unknown>) =>
  values.direction === 'rtl' || readsFromRight(String(values.text ?? ''));
const vertical = (values: Record<string, unknown>) =>
  values.orientation === 'vertical';
const warped = (values: Record<string, unknown>) =>
  lined(values) &&
  values.warp !== 'none' &&
  values.warp !== 'mesh' &&
  values.warp !== 'perspective';
const meshed = (values: Record<string, unknown>) =>
  lined(values) && (values.warp === 'mesh' || values.warp === 'perspective');

/** Photoshop's Warp Text styles, by their names there. */
export const WARP_LABELS: Record<(typeof WARP_STYLES)[number], string> = {
  arc: 'Arc',
  'arc-lower': 'Arc lower',
  'arc-upper': 'Arc upper',
  arch: 'Arch',
  bulge: 'Bulge',
  'shell-lower': 'Shell lower',
  'shell-upper': 'Shell upper',
  flag: 'Flag',
  wave: 'Wave',
  fish: 'Fish',
  rise: 'Rise',
  fisheye: 'Fisheye',
  inflate: 'Inflate',
  squeeze: 'Squeeze',
  twist: 'Twist',
};

/** Illustrator's Type on a Path effects. */
const PATH_EFFECT_LABELS: Record<(typeof PATH_EFFECTS)[number], string> = {
  rainbow: 'Rainbow',
  skew: 'Skew',
  ribbon: '3D ribbon',
  stair: 'Stair step',
  gravity: 'Gravity',
};

const DEVICE = 'This device';

export const TEXT_FONTS = [
  { value: 'sans', label: 'Sans', group: DEVICE },
  { value: 'serif', label: 'Serif', group: DEVICE },
  { value: 'mono', label: 'Mono', group: DEVICE },
  { value: 'impact', label: 'Impact', group: DEVICE },
  { value: 'hand', label: 'Handwritten', group: DEVICE },
  { value: 'rounded', label: 'Rounded', group: DEVICE },
  // Google Fonts, loaded the first time text uses one (fonts.ts).
  ...GOOGLE_FONTS.map(({ family, kind }) => ({
    value: `${GOOGLE_FONT}${family}`,
    label: family,
    group: kind,
  })),
];

export const TEXT_POSITIONS = [
  ...ANCHOR_OPTIONS,
  { value: 'free', label: 'Anywhere' },
] as const;

export const text = defineLayer({
  kind: 'text',
  label: 'Text',
  description:
    'Writes text on the image: captions, memes, watermarks and date stamps. Uses fonts the device already has.',
  role: 'pixel',
  content: true,
  vector: textVector,
  overlay: true,
  handles: {
    type: 'transform',
    prop: 'placement',
    aspect: textAspect,
    anchor: { prop: 'position', free: 'free', box: anchoredBox },
  },
  props: {
    text: prop.text({
      label: 'Text',
      default: 'Your text',
      multiline: true,
      // A story that runs through threaded boxes, pages of it: no most
      // (Illustrator has none); laying it out grows with its letters.
      maxLength: Number.POSITIVE_INFINITY,
    }),
    font: prop.select({
      label: 'Font',
      hint: 'Or any Google font, g:<its name>; an installed one, l:<its PostScript name>; a font file the photo holds, a:<its id>.',
      default: 'sans',
      options: TEXT_FONTS,
      custom: true,
      search: true,
      preview: 'font',
    }),
    mix: prop.text({
      label: 'Fonts mixed in',
      hint: 'Other fonts for some kinds of letters beside the font’s Korean: latin, digits, marks, wide (full-width marks), hanja, kana, each a font with its weight, size %, rise % and width %: latin "g:Inter" size 105 rise -2; digits "g:Roboto". Numbers not said are as the Latin, marks as the letter they belong to.',
      default: '',
      maxLength: Number.POSITIVE_INFINITY,
      placeholder: 'latin "g:Inter" size 105',
      visible: single,
    }),
    weight: prop.select({
      label: 'Weight',
      hint: 'A family without it draws its nearest.',
      default: 700,
      options: [
        { value: 100, label: 'Thin' },
        { value: 200, label: 'Extra Light' },
        { value: 300, label: 'Light' },
        { value: 400, label: 'Regular' },
        { value: 500, label: 'Medium' },
        { value: 600, label: 'Semibold' },
        { value: 700, label: 'Bold' },
        { value: 800, label: 'Extra Bold' },
        { value: 900, label: 'Black' },
      ],
    }),
    italic: prop.boolean({
      label: 'Italic',
      hint: "The font's own italics; slanted when it has none.",
      default: false,
    }),
    // Photoshop takes 0.01–1296 pt, Illustrator 0.1–1296 pt, at any
    // resolution: against the picture, no end either way (RT-139). The
    // least draws 3 px on a 300,000 px side.
    size: prop.number({
      of: 'short',
      label: 'Size',
      hint: 'A share of the shorter side of the image.',
      default: 8,
      min: 0.001,
      max: Number.POSITIVE_INFINITY,
      sliderMin: 1,
      sliderMax: 40,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: (values) => !free(values) || wrapped(values) || onPath(values),
    }),
    color: prop.color({ label: 'Color', default: '#ffffff' }),
    uppercase: prop.boolean({ label: 'All caps', default: false }),
    smallCaps: prop.select({
      label: 'Small caps',
      hint: 'Small capital letters: the font’s own where it has them, else made from its capitals.',
      default: 'off',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'small', label: 'Small caps' },
        { value: 'all-small', label: 'All small caps' },
      ],
    }),
    ligatures: prop.select({
      label: 'Ligatures',
      hint: 'Letters drawn as one where the font joins them, like fi and fl. Off and Discretionary need a Google font.',
      default: 'standard',
      options: [
        { value: 'standard', label: 'Standard' },
        { value: 'off', label: 'Off' },
        { value: 'discretionary', label: 'Discretionary' },
      ],
    }),
    figures: prop.select({
      label: 'Figures',
      hint: 'How digits are drawn, where the font has the forms: lining (cap height) or oldstyle (like lowercase), proportional or all the same width for tables. Needs a Google font.',
      default: 'default',
      options: [
        { value: 'default', label: 'Default' },
        { value: 'lining', label: 'Lining' },
        { value: 'oldstyle', label: 'Oldstyle' },
        { value: 'tabular', label: 'Tabular lining' },
        { value: 'tabular-oldstyle', label: 'Tabular oldstyle' },
      ],
    }),
    alternates: prop.select({
      label: 'Alternates',
      hint: 'Other forms of letters the font has. Needs a Google font.',
      default: 'none',
      options: [
        { value: 'none', label: 'None' },
        { value: 'salt', label: 'Stylistic alternates' },
        { value: 'swsh', label: 'Swash' },
        { value: 'ss01', label: 'Stylistic set 1' },
        { value: 'ss02', label: 'Stylistic set 2' },
        { value: 'ss03', label: 'Stylistic set 3' },
        { value: 'ss04', label: 'Stylistic set 4' },
        { value: 'ss05', label: 'Stylistic set 5' },
      ],
    }),
    variations: prop.text({
      label: 'Variable font axes',
      hint: 'A variable font’s axes, as "wght" 650, "wdth" 80: weight, width, slant, optical size or its own. Needs a font file or an installed font that varies.',
      default: '',
      maxLength: Number.POSITIVE_INFINITY,
      placeholder: '"wght" 650, "wdth" 80',
    }),
    align: prop.select({
      label: 'Align',
      hint: 'How the lines line up. Auto follows where the text sits.',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' },
        { value: 'justify', label: 'Justify, last line left' },
        { value: 'justify-center', label: 'Justify, last line centered' },
        { value: 'justify-right', label: 'Justify, last line right' },
        { value: 'justify-all', label: 'Justify all lines' },
      ],
    }),
    runs: prop.runs({
      label: 'Styled ranges',
      hint: 'Settings on parts of the text: a font, size, color, underline and more on some letters; align, indents and space on some paragraphs.',
      default: [],
      visible: single,
    }),
    tabStops: prop.text({
      label: 'Tab stops',
      hint: 'Where a tab takes the letters after it, each a place (% of the font size from where lines start), left, center, right or decimal, and what fills the room before it: "300 left; 600 decimal; 900 right leader .". Past the last, a stop every three font sizes.',
      default: '',
      maxLength: Number.POSITIVE_INFINITY,
      visible: single,
    }),
    composer: prop.select({
      label: 'Composer',
      hint: 'How lines break: Single-line fills each line in turn; Every-line weighs the whole paragraph’s breaks together, for even lines and fewer hyphens.',
      default: 'single-line',
      options: [
        { value: 'single-line', label: 'Single-line' },
        { value: 'every-line', label: 'Every-line' },
      ],
      visible: wrapped,
    }),
    hangPunctuation: prop.boolean({
      label: 'Roman hanging punctuation',
      hint: 'Quotes, commas, periods, hyphens, dashes, colons and semicolons at a line’s edge hang past the margin, so the letters line up.',
      default: P.hangPunctuation,
      visible: wrapped,
    }),
    breaks: prop.select({
      label: 'Korean line breaks',
      hint: 'Where Korean breaks into lines: between words, or at any letter, so the lines fill. No line starts with a closing mark or ends with an opening one either way.',
      default: 'words',
      options: [
        { value: 'words', label: 'Between words' },
        { value: 'letters', label: 'Any letter' },
      ],
      visible: wrapped,
    }),
    wideMarks: prop.select({
      label: 'Full-width marks',
      hint: 'How wide 「」（）、。 are set: a full square, half where they meet each other, a space or a line’s end, or half everywhere.',
      default: 'full',
      options: [
        { value: 'full', label: 'Full width' },
        { value: 'trim', label: 'Half where they meet' },
        { value: 'half', label: 'All half' },
      ],
      visible: lined,
    }),
    latinGap: prop.number({
      label: 'Between Korean and Latin',
      hint: 'Room added where Korean, Japanese or Chinese letters touch Latin letters or numbers, % of the size.',
      default: P.latinGap,
      min: LATIN_GAP[0],
      max: LATIN_GAP[1],
      step: 1,
      unit: '%',
      visible: lined,
    }),
    direction: prop.select({
      label: 'Paragraph direction',
      hint: 'Which side its lines start from: by the first letters, or the left, or the right, as Arabic and Hebrew do.',
      default: 'auto',
      options: [
        { value: 'auto', label: 'By its letters' },
        { value: 'ltr', label: 'From the left' },
        { value: 'rtl', label: 'From the right' },
      ],
      visible: lined,
    }),
    kashida: prop.boolean({
      label: 'Kashida',
      hint: 'Justified Arabic is drawn longer where its letters join, rather than with wider spaces.',
      default: P.kashida,
      visible: (values) => lined(values) && fromRightIn(values),
    }),
    hyphenate: prop.boolean({
      label: 'Hyphenate',
      hint: 'Words break at the end of a line with a hyphen, where the language’s rules allow.',
      default: P.hyphenate,
      visible: single,
    }),
    hyphenLanguage: prop.select({
      label: 'Language',
      hint: 'Whose rules words break by.',
      default: 'en-us',
      options: HYPHEN_LANGUAGES,
      visible: hyphenating,
    }),
    hyphenMinWord: prop.number({
      label: 'Words longer than',
      default: P.hyphenMinWord,
      min: 2,
      max: 25,
      step: 1,
      visible: hyphenating,
    }),
    hyphenAfterFirst: prop.number({
      label: 'After first',
      default: P.hyphenAfterFirst,
      min: 1,
      max: 15,
      step: 1,
      visible: hyphenating,
    }),
    hyphenBeforeLast: prop.number({
      label: 'Before last',
      default: P.hyphenBeforeLast,
      min: 1,
      max: 15,
      step: 1,
      visible: hyphenating,
    }),
    hyphenLimit: prop.number({
      label: 'Hyphen limit',
      hint: 'The most lines in a row that end with a hyphen; 0 any.',
      default: P.hyphenLimit,
      min: 0,
      max: 25,
      step: 1,
      visible: hyphenating,
    }),
    // To Photoshop's 8640 pt on any type (RT-187); the slider as it was.
    hyphenZone: prop.number({
      label: 'Hyphenation zone',
      hint: 'Lines not justified break a word only when more room than this is left at their end, as a share of the font size.',
      default: P.hyphenZone,
      min: PARAGRAPH_RANGES.hyphenZone[0],
      max: PARAGRAPH_RANGES.hyphenZone[1],
      sliderMin: 0,
      sliderMax: 1000,
      step: 10,
      unit: '%',
      visible: hyphenating,
    }),
    hyphenCapitalized: prop.boolean({
      label: 'Hyphenate capitalized words',
      default: P.hyphenCapitalized,
      visible: hyphenating,
    }),
    wordSpacingMin: spacing('Word spacing, minimum', P.wordSpacingMin, 0, 1000),
    wordSpacingDesired: spacing(
      'Word spacing',
      P.wordSpacingDesired,
      0,
      1000,
      'The room between words, as a share of a space. Justified lines take between the minimum and the maximum.',
    ),
    wordSpacingMax: spacing('Word spacing, maximum', P.wordSpacingMax, 0, 1000),
    letterSpacingMin: spacing(
      'Letter spacing, minimum',
      P.letterSpacingMin,
      -100,
      500,
    ),
    letterSpacingDesired: spacing(
      'Letter spacing, justified',
      P.letterSpacingDesired,
      -100,
      500,
      'Room added between letters, as a share of a space. Justified lines take between the minimum and the maximum.',
    ),
    letterSpacingMax: spacing(
      'Letter spacing, maximum',
      P.letterSpacingMax,
      -100,
      500,
    ),
    glyphScalingMin: spacing(
      'Glyph scaling, minimum',
      P.glyphScalingMin,
      50,
      200,
    ),
    glyphScalingDesired: spacing(
      'Glyph scaling',
      P.glyphScalingDesired,
      50,
      200,
      'How wide the letters are drawn. Justified lines take between the minimum and the maximum.',
    ),
    glyphScalingMax: spacing(
      'Glyph scaling, maximum',
      P.glyphScalingMax,
      50,
      200,
    ),
    lineHeight: prop.number({
      label: 'Line spacing',
      hint: 'Distance between lines, per line of text.',
      default: 1.2,
      min: 0.7,
      max: 3,
      step: 0.05,
      unit: '×',
      slider: true,
    }),
    // Photoshop's and Illustrator's tracking: −1000–10,000 thousandths of
    // an em (RT-139; was −10–60). The slider runs −10–60 as it did.
    letterSpacing: prop.number({
      label: 'Letter spacing',
      hint: 'Room between letters, as a share of the font size.',
      default: 0,
      min: -100,
      max: 1000,
      sliderMin: -10,
      sliderMax: 60,
      step: 1,
      unit: '%',
      slider: true,
    }),
    orientation: prop.select({
      label: 'Direction',
      hint: 'Vertical type: columns top to bottom, right to left, as in Korean, Chinese and Japanese books.',
      default: 'horizontal',
      options: [
        { value: 'horizontal', label: 'Horizontal type' },
        { value: 'vertical', label: 'Vertical type' },
      ],
      visible: lined,
    }),
    upright: prop.boolean({
      label: 'Upright Latin',
      hint: 'Latin letters and digits stand upright in vertical text, rather than lie on their side.',
      default: false,
      visible: (values) => lined(values) && vertical(values),
    }),
    acrossDigits: prop.number({
      label: 'Digits across',
      hint: 'Vertical text: a run of up to this many digits sits across its column in one em (tate-chu-yoko); 0 leaves them as they are.',
      default: 0,
      min: 0,
      max: MAX_ACROSS_DIGITS,
      step: 1,
      visible: (values) => lined(values) && vertical(values),
    }),
    position: prop.select({
      label: 'Position',
      hint: 'Anywhere lets you drag the text on the photo, resize it and turn it.',
      default: 'bottom',
      options: TEXT_POSITIONS,
      visible: single,
    }),
    placement: prop.transform({
      label: 'Box',
      hint: 'Drag it on the photo. The corners resize the text, the round handle turns it.',
      reads: true,
      default: { x: 0.2, y: 0.4, width: 0.6, height: 0.2, rotation: 0 },
      visible: free,
    }),
    fit: prop.select({
      label: 'In the box',
      hint: 'Fill: the text grows to fill its box. Wrap: the text keeps its size and breaks into lines at the box’s width, like a paragraph.',
      default: 'fill',
      options: [
        { value: 'fill', label: 'Fill the box' },
        { value: 'wrap', label: 'Wrap lines' },
      ],
      visible: (values) => free(values) && !onPath(values),
    }),
    path: prop.path({
      label: 'Path',
      hint: 'The line the text runs along, in its box: put text on a path layer to set it. Empty sets the text in lines.',
      default: [],
      visible: onPath,
    }),
    areaPath: prop.path({
      label: 'Area shape',
      hint: 'The shape wrapped lines run inside, in its box: put text in a shape to set it. Empty runs them across the whole box.',
      default: [],
      visible: flowing,
    }),
    frames: prop.placements({
      label: 'Threaded boxes',
      hint: 'More boxes the text runs on into, in order, once its own is full.',
      default: [],
      visible: flowing,
    }),
    areaColumns: prop.number({
      label: 'Columns',
      hint: 'Illustrator’s Area Type Options: the box cut into this many columns, the lines flowing through them.',
      default: 1,
      min: 1,
      max: MOST_CELLS,
      step: 1,
      visible: wrapped,
    }),
    areaRows: prop.number({
      label: 'Rows',
      default: 1,
      min: 1,
      max: MOST_CELLS,
      step: 1,
      visible: wrapped,
    }),
    areaGutter: prop.number({
      label: 'Gutter',
      hint: 'The room between columns and rows, as a share of the font size.',
      default: 150,
      min: 0,
      max: 2000,
      step: 10,
      unit: '%',
      visible: (values) =>
        wrapped(values) &&
        (Number(values.areaColumns) > 1 || Number(values.areaRows) > 1),
    }),
    areaInset: prop.number({
      label: 'Inset spacing',
      hint: 'How far in from the box’s edges the lines keep, as a share of the font size.',
      default: 0,
      min: 0,
      max: 2000,
      step: 10,
      unit: '%',
      visible: wrapped,
    }),
    areaFlow: prop.select({
      label: 'Text flow',
      hint: 'Down each column first, or across each row.',
      default: 'columns',
      options: [
        { value: 'columns', label: 'By columns' },
        { value: 'rows', label: 'By rows' },
      ],
      visible: (values) =>
        wrapped(values) &&
        Number(values.areaColumns) > 1 &&
        Number(values.areaRows) > 1,
    }),
    areaAlign: prop.select({
      label: 'Align',
      hint: 'Where the lines sit in each box: from the top, in the middle, at the bottom, or spread to fill it.',
      default: 'top',
      options: [
        { value: 'top', label: 'Top' },
        { value: 'center', label: 'Center' },
        { value: 'bottom', label: 'Bottom' },
        { value: 'justify', label: 'Justify' },
      ],
      visible: wrapped,
    }),
    areaBaseline: prop.select({
      label: 'First baseline',
      hint: 'How far below each box’s top its first line sits: by the letters’ ascent, a capital’s or an x’s height, the leading, the em box, or a fixed distance.',
      default: 'ascent',
      options: [
        { value: 'ascent', label: 'Ascent' },
        { value: 'cap-height', label: 'Cap height' },
        { value: 'leading', label: 'Leading' },
        { value: 'x-height', label: 'x height' },
        { value: 'em-box', label: 'Em box height' },
        { value: 'fixed', label: 'Fixed' },
      ],
      visible: (values) => wrapped(values) && values.orientation !== 'vertical',
    }),
    areaBaselineMin: prop.number({
      label: 'Min',
      hint: 'The first baseline never nearer the top than this, as a share of the font size.',
      default: 0,
      min: 0,
      max: 2000,
      step: 10,
      unit: '%',
      visible: (values) => wrapped(values) && values.orientation !== 'vertical',
    }),
    wrapAround: prop.wraps({
      label: 'Wrapped around',
      hint: 'The layers with Text wrap on, as the document finds them.',
      default: [],
      max: 50,
      visible: () => false,
    }),
    pathStart: prop.number({
      label: 'Start on path',
      hint: 'Where along the path the text begins.',
      default: 0,
      min: 0,
      max: 100,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: onPath,
    }),
    pathEffect: prop.select({
      label: 'Path effect',
      hint: 'How letters stand on the path: turned with it (Rainbow), slanted, level, upright, or pointing at its middle.',
      default: 'rainbow',
      options: PATH_EFFECTS.map((value) => ({
        value,
        label: PATH_EFFECT_LABELS[value],
      })),
      visible: onPath,
    }),
    pathFlip: prop.boolean({
      label: 'Flip',
      hint: 'Runs the text the other way, on the other side of the path.',
      default: false,
      visible: onPath,
    }),
    // Any shift (RT-139; was ±100%), the slider where it was.
    baselineShift: prop.number({
      label: 'Baseline shift',
      hint: 'Raises the letters off the path, or lowers them below zero, as a share of the font size.',
      default: 0,
      min: Number.NEGATIVE_INFINITY,
      max: Number.POSITIVE_INFINITY,
      sliderMin: -100,
      sliderMax: 100,
      step: 1,
      unit: '%',
      slider: true,
      visible: onPath,
    }),
    warp: prop.select({
      label: 'Warp',
      hint: 'Bends the text as a whole, as Photoshop’s Warp Text does. It stays text you can edit.',
      default: 'none',
      options: [
        { value: 'none', label: 'None' },
        ...WARP_STYLES.map((value) => ({ value, label: WARP_LABELS[value] })),
        { value: 'mesh', label: 'Mesh' },
        { value: 'perspective', label: 'Perspective' },
      ],
      visible: lined,
    }),
    warpMesh: prop.mesh({
      label: 'Envelope mesh',
      hint: 'Its points, in 0–1 of the box: move them to bend what is in it. In perspective, its four corners.',
      default: identityWarp(3, 3),
      visible: meshed,
    }),
    warpAxis: prop.select({
      label: 'Warp axis',
      default: 'horizontal',
      options: [
        { value: 'horizontal', label: 'Horizontal' },
        { value: 'vertical', label: 'Vertical' },
      ],
      visible: warped,
    }),
    warpBend: prop.number({
      label: 'Bend',
      default: 50,
      min: -100,
      max: 100,
      unit: '%',
      slider: true,
      visible: warped,
    }),
    warpHorizontal: prop.number({
      label: 'Horizontal distortion',
      hint: 'Above zero the right side grows, below zero the left.',
      default: 0,
      min: -100,
      max: 100,
      unit: '%',
      slider: true,
      visible: warped,
    }),
    warpVertical: prop.number({
      label: 'Vertical distortion',
      hint: 'Above zero the bottom grows, below zero the top.',
      default: 0,
      min: -100,
      max: 100,
      unit: '%',
      slider: true,
      visible: warped,
    }),
    margin: prop.number({
      of: 'short',
      label: 'Margin',
      hint: 'Space from the edge, as a share of the shorter side.',
      default: 5,
      min: 0,
      max: 45,
      step: 0.5,
      unit: '%',
      slider: true,
      visible: (values) => single(values) && !free(values),
    }),
    outline: prop.color({
      label: 'Outline',
      default: 'transparent',
      alpha: true,
    }),
    outlineWidth: prop.number({
      label: 'Outline width',
      default: 12,
      min: 1,
      max: 40,
      unit: '%',
      slider: true,
      visible: (values) => values.outline !== 'transparent',
    }),
    shadow: prop.boolean({ label: 'Shadow', default: false }),
    appearance: appearanceProp(),
    effects: { ...effectsProp(), visible: (values) => values.repeat !== true },
    background: prop.color({
      label: 'Box behind text',
      default: 'transparent',
      alpha: true,
      visible: single,
    }),
    repeat: prop.boolean({
      label: 'Repeat across the image',
      hint: 'Tiles the text, like a watermark.',
      default: false,
    }),
    angle: prop.number({
      label: 'Angle',
      default: -30,
      min: -90,
      max: 90,
      unit: '°',
      slider: true,
      visible: tiled,
    }),
    gap: prop.number({
      label: 'Spacing',
      default: 80,
      min: 10,
      max: 400,
      unit: '%',
      slider: true,
      visible: tiled,
    }),
  },
});
