// The lookup (docs/desktop-strategy.md §1, item 2): a short list of tools
// is enough to start, and everything else is asked for when needed, in
// short exact text. The methods come from the server's own registry, the
// elements from the engine's layers and the Add layer menu, so whatever is
// added to either is found here without a word changed.

import {
  type Tool,
  type ToolContext,
  textResult,
  tool,
} from '@photo/director-mcp';
import {
  type AnyTool,
  BRUSH_KEYS,
  DASH_KEYS,
  getLayerSpec,
  MASK_PROPS,
  NOISE_FILL_KEYS,
  PATTERN_FILL_KEYS,
  RADIAL_FILL_KEYS,
  STYLE_PROPS,
  THREE_D_KEYS,
  WRAP_PROPS,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import {
  elementDetail,
  elementGroups,
  engineLayers,
  MODEL_NOTE,
} from '../catalogue';
import { BODY_WORDS } from '../document/people/body';
import { FACE_WORDS } from '../document/people/face';
import { toolFields } from '../schema';
import { camel, formLines, methodHelp, scriptTools, sdkIndex } from './sdk';

/** The most a search says at once. */
const MOST = 30;

/** The most topics one call gives. */
const SEVERAL = 4;

const ZONE_WORDS = {
  canvas:
    'changes the canvas (crop, size, turn): it goes first, whatever is added after',
  layer: 'a layer',
  export: 'an export setting: it goes last',
};

/**
 * Values the same on every layer that takes them, so a layer's page only
 * names them and a topic of their own says them: where a mask is (for
 * each kind of mask), and a layer style's effects.
 */
type Fold = {
  topic: string;
  keys: string[];
  /** What they are, after their names on a layer's page. */
  what: string;
  /** The topic's first line. */
  intro: string;
  /** How a layer's page names them, when listing them all is too long. */
  names?: string;
  /** The one element it is part of (its id); none: any that takes the keys. */
  of?: string;
};

const FOLDS: Fold[] = [
  {
    topic: 'masks',
    keys: Object.keys(MASK_PROPS).filter((key) => key !== 'mask'),
    what: 'where the mask is',
    intro:
      'A layer shows only where its mask is: set mask (on the layer’s own page) to the kind, and the values for that kind:',
  },
  {
    topic: 'styles',
    keys: Object.keys(STYLE_PROPS),
    what: 'the layer’s style',
    intro:
      'A layer’s style, as Photoshop’s layer effects drawn from what is on it: photo.setValues({ stepId: layerId, values }) with an effect’s switch (styleShadow, styleGlow, styleInnerShadow, styleInnerGlow, styleStroke, styleOverlay) true and its values; each effect has its blend and the shadows and glows a contour. Second shadows, strokes and overlays go in styleMore: [{ of: "styleStroke", values: { styleStrokeWidth: 3 } }]; …Hidden keeps an effect without drawing it. styleFill (Fill opacity) fades what is on the layer but not its effects. Lengths are % of the picture’s shorter side:',
  },
  {
    topic: 'strokes',
    keys: [
      ...DASH_KEYS,
      'dashAlign',
      'cap',
      'join',
      'miterLimit',
      'strokeAlign',
      'arrowStart',
      'arrowEnd',
      'arrowSize',
      'arrowEndSize',
      'strokeGradient',
      'strokeGradientEnd',
      'strokeGradientStops',
      'strokeGradientAngle',
      'strokeGradientBetween',
      'widthProfile',
      'widthPoints',
    ],
    names:
      'dash1, gap1, dash2, gap2, dash3, gap3, dashAlign, cap, join, miterLimit, strokeAlign, arrowStart, arrowEnd, arrowSize, arrowEndSize, strokeGradient…, widthProfile, widthPoints',
    what: 'the outline’s dashes, ends, corners, place, arrowheads, gradient and width along it',
    intro:
      'A shape’s or path’s outline (strokeWidth > 0), as Illustrator’s Stroke panel: dash "custom" with dash1, gap1… (% of the picture’s shorter side), ends, corners, inside or outside a closed one, arrowheads on an open line, a gradient from stroke to strokeGradientEnd within, along or across it, a width that changes along it:',
  },
  {
    topic: 'appearance',
    keys: ['appearance'],
    what: 'more fills and strokes (Illustrator’s Appearance)',
    intro:
      'More fills and strokes on a shape, path or text, over its own or behind them, each its own paint, opacity, blend, move and live effects: photo.setValues({ stepId, values: { appearance: [...] } }) sets the list, top first (the top drawn last); get_photo with the stepId reads it:',
  },
  {
    topic: 'effects',
    keys: [
      'effects',
      'warp',
      'warpAxis',
      'warpBend',
      'warpHorizontal',
      'warpVertical',
      'warpMesh',
      'warpShape',
      'warpWithin',
      'warpPins',
      'warpPuppet',
      'warpAppearance',
    ],
    what: 'live effects, envelope',
    intro:
      'Live effects on a shape or path (Illustrator’s Effect menu), applied in order: photo.setValues({ stepId, values: { effects: [{ type: "round", radius: 2 }, …] } }). Envelope Distort: warp a style, or "mesh" with warpMesh (text: a style only), or "object" (combineShapes op "envelope" sets warpShape), or "puppet" (reshape pins sets warpPins); warpAppearance bends the stroke too. pathOps action "expand" bakes both into paths:',
  },
  {
    topic: 'brushes',
    keys: [...BRUSH_KEYS],
    names: 'brush…',
    what: 'the outline’s brush',
    intro:
      'A shape’s or path’s outline (strokeWidth > 0, its width the brush’s size) drawn with a brush: brushType "calligraphic" (an oval nib), "scatter" (copies of a layer), "art" (a layer bent along it), "pattern" (a layer’s tiles along it, corner, start and end tiles), "bristle" (paint). brushArt and the tiles are a layer’s stepId or groupId, usually a hidden one: edit it and every brushed outline follows. pathOps "expand" or "outline_stroke" bakes it into paths:',
  },
  {
    topic: 'patterns',
    keys: [...PATTERN_FILL_KEYS],
    names: 'fillPattern…',
    what: 'a pattern fill',
    intro:
      'A shape or closed path filled with a pattern (Illustrator’s pattern swatch): fillStyle "pattern", fill its color, then:',
  },
  {
    topic: 'wrap',
    keys: Object.keys(WRAP_PROPS),
    names: 'textWrap…',
    what: 'text wrap',
    intro:
      'Illustrator’s Text Wrap: area text (position "free", fit "wrap") under a layer with textWrap on flows around it, or inside it; photo.layer({ id, action: "wrap" }) turns it on:',
  },
  {
    topic: 'radial',
    keys: [...RADIAL_FILL_KEYS],
    names:
      'fillBetween, fillPoints, fillCenter…, fillRadius, fillRound, fillFocus…',
    what: 'gradient fills',
    intro:
      'A shape’s or closed path’s freeform gradient (fillStyle "freeform": fillPoints, colors anywhere in the box blending by nearness) or one from a middle: fillStyle "radial" (from fill out to fillEnd; fillRound keeps it a circle), "reflected" (the same both ways along fillAngle), "angle" (round the middle from fillAngle) or "diamond" (squares turned to fillAngle); fillBetween on any gradient:',
  },
  {
    topic: '3d',
    keys: THREE_D_KEYS,
    names: 'threeD…',
    what: '3D',
    intro:
      'A shape or path as a 3D object (Illustrator’s 3D and Materials): threeD "plane", "extrude" (threeDDepth, % of the shorter side; threeDTwist, threeDTaper, threeDBevel…), "revolve" (around its left edge; an open path as the profile) or "inflate" (puffed threeDDepth high, threeDVolume round, threeDBothSides), turned by X, Y and Z, perspective, one light; its fill is the material; threeDArt (a layer’s id, usually hidden) is mapped on its front, or round a revolve’s side (Map Art), threeDArtScale, threeDArtX, threeDArtY; threeDSideArt on one side of an extrusion (threeDSide: 1 the right one, on clockwise), as a box’s. layer "rasterize" bakes it:',
  },
  {
    topic: 'corners',
    keys: [
      'corners',
      'radiusTopLeft',
      'radiusTopRight',
      'radiusBottomRight',
      'radiusBottomLeft',
      'cornerType',
      'pieStart',
      'pieEnd',
    ],
    names: 'corners, radius…, cornerType, pie…',
    what: 'live corners, pie',
    intro:
      'A shape’s live corners and pie (Photoshop’s Properties, Illustrator’s Live Shapes): radius rounds every corner of a rectangle, polygon or star; corners "each" gives a rectangle’s four their own; cornerType cuts them round, hollowed or straight; an ellipse from pieStart to pieEnd is a pie:',
  },
  {
    topic: 'noise',
    keys: NOISE_FILL_KEYS,
    names: 'fillGradient…',
    what: 'a noise gradient fill',
    intro:
      'A shape’s or closed path’s gradient (fillStyle "gradient", "radial", "reflected", "angle" or "diamond") as Photoshop’s noise gradient: fillGradientType "noise" ("solid" runs through its colors; fill, fillEnd and fillStops are left alone), and:',
  },
  {
    topic: 'paragraph',
    of: 'layer:text',
    keys: [
      'wordSpacingMin',
      'wordSpacingDesired',
      'wordSpacingMax',
      'letterSpacingMin',
      'letterSpacingDesired',
      'letterSpacingMax',
      'glyphScalingMin',
      'glyphScalingDesired',
      'glyphScalingMax',
      'hyphenate',
      'hyphenMinWord',
      'hyphenAfterFirst',
      'hyphenBeforeLast',
      'hyphenLimit',
      'hyphenZone',
      'hyphenCapitalized',
      'hyphenLanguage',
      'tabStops',
      'composer',
      'hangPunctuation',
      'breaks',
      'wideMarks',
      'latinGap',
      'direction',
      'kashida',
    ],
    names:
      'wordSpacing…, letterSpacing…, glyphScaling…, hyphen…, tabStops, composer, hangPunctuation, breaks, wideMarks, latinGap, direction, kashida',
    what: 'justification, hyphens, tabs, Korean, Arabic',
    intro:
      'Text’s justification, hyphenation and tab stops (Photoshop’s Paragraph panel), on the layer or a paragraph (photo.textStyle):',
  },
  {
    topic: 'opentype',
    of: 'layer:text',
    keys: [
      'mix',
      'ligatures',
      'smallCaps',
      'figures',
      'alternates',
      'variations',
    ],
    what: 'mixed fonts, OpenType, font axes',
    intro:
      'Fonts mixed into a text’s (Illustrator’s Composite Fonts), its OpenType features and a variable font’s axes (fontAxes lists a font’s), on the layer or part of it (photo.textStyle):',
  },
  {
    topic: 'area-type',
    of: 'layer:text',
    keys: [
      'areaPath',
      'frames',
      'areaInset',
      'areaRows',
      'areaColumns',
      'areaGutter',
      'areaFlow',
      'areaAlign',
      'areaBaseline',
      'areaBaselineMin',
    ],
    names: 'areaPath, frames, area…',
    what: 'area type: a shape, threaded boxes, columns',
    intro:
      'Area type (Illustrator’s): wrapping text (position "free", fit "wrap") inside a shape (photo.layer action "in_shape" sets areaPath), on through more boxes (action "thread" sets frames), in rows and columns:',
  },
  {
    topic: 'type-on-path',
    of: 'layer:text',
    keys: ['pathStart', 'pathFlip', 'pathEffect', 'baselineShift'],
    names: 'path…, baselineShift',
    what: 'type on a path',
    intro:
      'Text along its path (Illustrator’s Type on a Path; photo.layer action "on_path" puts it on a shape’s or path’s outline, setting path):',
  },
  {
    topic: 'vertical',
    of: 'layer:text',
    keys: ['upright', 'acrossDigits'],
    what: 'vertical type',
    intro: 'Vertical text (orientation "vertical"):',
  },
  {
    topic: 'runs',
    of: 'layer:text',
    keys: ['runs'],
    what: 'styles on part of the text; photo.textStyle sets them',
    intro:
      'Styles on part of the text (Photoshop’s Character and Paragraph panels): photo.textStyle({ stepId, at, set }) picks letters by place or words and sets them; the runs it keeps:',
  },
];

/** A fold's values, from a layer that takes them. */
function foldHelp({ topic, keys, intro, of }: Fold): string {
  // Its element, or the layer that takes the most of them (a symbol set
  // takes a brush's artwork only); the first of those.
  let taker: AnyTool | undefined = of ? getTool(of) : undefined;
  let most = taker ? keys.length : 0;
  for (const { kind } of taker ? [] : engineLayers()) {
    const each = getTool(`layer:${kind}`);
    if (!each) continue;
    const fields = toolFields(each);
    if (!(keys[0] in fields)) continue;
    const taken = keys.filter((key) => key in fields).length;
    if (taken > most) [taker, most] = [each, taken];
    if (taken === keys.length) break;
  }
  if (!taker) return `No layer takes ${topic}.`;
  const { input, defaults } = elementDetail(taker);
  return [
    intro,
    ...formLines(input, defaults, (key) => keys.includes(key)),
  ].join('\n');
}

/** One of an element's fields in full: a long list of choices, all of it. */
function fieldHelp(found: AnyTool, key: string): string {
  const { input, defaults } = elementDetail(found);
  const lines = formLines(input, defaults, (each) => each === key);
  return lines.length
    ? [`${found.id}:`, ...lines].join('\n')
    : `${found.id} takes no ${key}.`;
}

/** An element, with the fields it takes. */
function elementHelp(found: AnyTool): string {
  const detail = elementDetail(found);
  const folds = FOLDS.filter((fold) => !fold.of || fold.of === found.id)
    .map((fold) => ({
      ...fold,
      named: fold.keys.filter((key) => key in detail.defaults),
    }))
    .filter((fold) => fold.named.length);
  const folded = new Set(folds.flatMap((fold) => fold.named));
  const lines = [
    `${found.id} — ${found.name}: ${found.description}`,
    `Add: photo.addLayer({ toolId: "${found.id}", values, layerId }). It is ${ZONE_WORDS[detail.zone]}.`,
    'Change: photo.setValues({ stepId, values, props }).',
    Object.keys(detail.defaults).length
      ? 'values (left out: the default after = when added, as it was when set):'
      : 'It has no values to set.',
    ...formLines(
      detail.input,
      detail.defaults,
      (key) => !folded.has(key),
      (key) => `${found.id}.${key}`,
    ),
    ...folds.map(
      (fold) =>
        `  ${fold.names ?? fold.named.join(', ')}: ${fold.what}; help("${fold.topic}").`,
    ),
  ];
  if (detail.combinesPhotos) {
    lines.push(
      'It brings in other open photos: its photos field starts with the others, in order.',
    );
  }
  if (detail.heavy) lines.push(MODEL_NOTE);
  return lines.join('\n');
}

function elementsHelp(): string {
  return [
    'Elements, as the Add sheet has them: photo.addLayer({ toolId, values, layerId }). Text, images, shapes and fills go on a layer of their own (or layerId’s); adjustments change everything under them. help("layer:<kind>") for the fields.',
    ...elementGroups().map(
      (group) =>
        `${group.label}: ${group.items
          .map(
            (item) =>
              `${item.name} = ${item.toolId}${item.values ? ` ${JSON.stringify(item.values)}` : ''}`,
          )
          .join(', ')}`,
    ),
    'Every engine layer is an element too: help("layers").',
  ].join('\n');
}

function layersHelp(): string {
  return [
    'Every engine layer, as an element with all its props as values (help("layer:<kind>") for them). Opacity, blend and mask come with every layer that draws.',
    ...engineLayers().map(
      (layer) => `  layer:${layer.kind} — ${layer.label}: ${layer.description}`,
    ),
  ].join('\n');
}

/** Words a search skips: they say nothing about which method or element. */
const SKIP = new Set(
  'a an and as at by do for from how i in into is it its me my of on or the this to with'.split(
    ' ',
  ),
);

/** Lowercase words of a topic, for a search. */
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9:]+/)
    .filter((word) => word.length > 1 && !SKIP.has(word));

/** Whether a word in a text is the asked one, or the same word grown ("spot", "spots"). */
const same = (word: string, asked: string) =>
  word === asked ||
  (asked.length >= 3 && word.startsWith(asked)) ||
  (word.length >= 4 && asked.startsWith(word));

type Searchable = {
  line: string;
  /** What `help` gives in full for it. */
  id: string;
  /** Its words: in its name, its title, what it says, most telling first. */
  fields: readonly [string[], string[], string[]];
};

/** Everything a topic can name, a line each, for a search. */
function searchable(tools: readonly Tool[]): Searchable[] {
  return [
    ...scriptTools(tools).map((each) => ({
      line: `method photo.${camel(each.name)} — ${each.title}`,
      id: camel(each.name),
      fields: [
        wordsOf(`${each.name.replace(/_/g, ' ')} ${each.name}`),
        wordsOf(each.title),
        wordsOf(each.description),
      ] as const,
    })),
    ...engineLayers().map(({ kind, label, description }) => ({
      line: `element layer:${kind} — ${label}: ${description}`,
      id: `layer:${kind}`,
      fields: [
        wordsOf(`${kind.replace(/-/g, ' ')} layer:${kind}`),
        wordsOf(label),
        wordsOf(description),
      ] as const,
    })),
  ];
}

/** Weight of a word found in a name, a title, or what it says. */
const WEIGHTS = [3, 2, 1] as const;

/**
 * How well an entry answers the words: each word counts once, for the most
 * telling place it is found.
 */
function scoreOf({ fields }: Searchable, words: string[]): number {
  let score = 0;
  for (const asked of words) {
    const at = fields.findIndex((field) =>
      field.some((word) => same(word, asked)),
    );
    if (at >= 0) score += WEIGHTS[at];
  }
  return score;
}

/** A best match this far ahead of the next is given in full with the list. */
const CLEARLY = 1.5;

/** Words, searched: the matches, and the best in full when it clearly is. */
async function searchHelp(
  asked: string,
  context: ToolContext,
): Promise<string> {
  const words = wordsOf(asked);
  const scored = searchable(context.tools())
    .map((entry) => ({ entry, score: scoreOf(entry, words) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) {
    return `Nothing is called or about "${asked}". help() lists the methods and the topics.`;
  }
  // Only what is near the best: a word in passing is no answer.
  const [best, next] = scored;
  const near = scored.filter(({ score }) => score * 2 >= best.score);
  const list = [
    `For "${asked}" (help("<id or method>") for one in full):`,
    ...near.slice(0, MOST).map(({ entry }) => `  ${entry.line}`),
    ...(near.length > MOST ? [`  … ${near.length - MOST} more`] : []),
  ].join('\n');
  if (next && best.score < next.score * CLEARLY) return list;
  return `${list}\n\n${await topicHelp(best.entry.id, context)}`;
}

/** What a topic names: a method, an element, a list of them, or a search. */
async function topicHelp(
  topic: string | null,
  context: ToolContext,
): Promise<string> {
  const tools = context.tools();
  const asked = topic?.trim() ?? '';
  if (!asked) return sdkIndex(tools);
  // Several at once, in one turn: "layer:text, layer:shape, newCanvas".
  const several = asked.split(',').map((each) => each.trim());
  if (several.length > 1 && several.every(Boolean)) {
    const pages = await Promise.all(
      several.slice(0, SEVERAL).map((each) => topicHelp(each, context)),
    );
    return [
      ...pages,
      ...(several.length > SEVERAL
        ? [`Only the first ${SEVERAL} topics are given at once.`]
        : []),
    ].join('\n\n');
  }
  const key = asked.toLowerCase();

  const method = scriptTools(tools).find(
    (each) => each.name === asked || camel(each.name) === asked,
  );
  if (method) {
    // A method may share its name with an element (transform).
    return getLayerSpec(key)
      ? `${methodHelp(method)}\nAlso the element: help("layer:${key}").`
      : methodHelp(method);
  }

  switch (key.replace(/[\s_]+/g, '-')) {
    case 'elements':
      return elementsHelp();
    case 'layers':
    case 'kinds':
      return layersHelp();
    case 'mask':
    case 'masks':
      return foldHelp(FOLDS[0]);
    case 'style':
    case 'styles':
    case 'layer-style':
    case 'layer-styles':
      return foldHelp(FOLDS[1]);
    case 'stroke':
    case 'strokes':
    case 'outline':
    case 'outlines':
      return foldHelp(FOLDS[2]);
    case 'appearance':
    case 'appearances':
    case 'fills':
      return foldHelp(FOLDS[3]);
    case 'effects':
    case 'effect':
    case 'envelope':
      return foldHelp(FOLDS[4]);
    case 'brush':
    case 'brushes':
      return foldHelp(FOLDS[5]);
    // Not "pattern": that is the pattern fill layer's page.
    case 'patterns':
    case 'pattern-fills':
      return foldHelp(FOLDS[6]);
    case 'wrap':
    case 'text-wrap':
      return foldHelp(FOLDS[7]);
    case 'radial':
    case 'radial-fill':
    case 'freeform':
    case 'reflected':
    case 'diamond':
    case 'gradients':
      return foldHelp(FOLDS[8]);
    case '3d':
    case 'three-d':
    case 'extrude':
    case 'revolve':
    case 'inflate':
      return foldHelp(FOLDS[9]);
    case 'corners':
    case 'corner':
    case 'pie':
    case 'live-shapes':
      return foldHelp(FOLDS[10]);
    case 'noise':
    case 'noise-gradient':
      return foldHelp(FOLDS[11]);
    case 'face':
    case 'faces':
      return `${FACE_WORDS}\nThe face layer's values: help("layer:face").`;
    case 'bodies':
      return `${BODY_WORDS}\nThe body layer's values: help("layer:body").`;
  }
  const fold = FOLDS.find((each) => each.topic === key.replace(/[\s_]+/g, '-'));
  if (fold) return foldHelp(fold);
  const field = /^(layer:[\w-]+)\.(\w+)$/.exec(asked);
  const holder = field && getTool(field[1]);
  if (holder && field) return fieldHelp(holder, field[2]);
  const found =
    getTool(asked) ?? (getLayerSpec(key) && getTool(`layer:${key}`));
  if (found) return elementHelp(found);

  return searchHelp(asked, context);
}

/** The `help` tool: everything else, asked for when it is needed. */
export const helpTool = tool({
  name: 'help',
  title: 'Look up a method, element or field',
  description:
    'What the listed tools don’t show, briefly. help(): run’s `photo` methods (every action); help("addLayer"): a method’s arguments; help("elements" | "layers" | "masks" | "styles" | "faces"): what can be added, how-tos; help("layer:text"): an element’s values and defaults; other words search; several: help("layer:text, newCanvas").',
  scope: 'read',
  readOnly: true,
  input: z
    .object({
      topic: z
        .string()
        .nullable()
        .describe(
          'A method, an id, a list’s name, or words; null for the methods.',
        ),
    })
    .describe('What to look up.'),
  run: async ({ topic }, context) =>
    textResult(await topicHelp(topic, context)),
});
