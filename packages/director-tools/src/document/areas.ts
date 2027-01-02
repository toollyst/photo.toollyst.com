// Area selections and clipping masks as tools (docs/desktop-strategy.md F2):
// selecting part of the picture (marquee, lasso, subject, magic wand, a
// layer's shape), changing the selection, and using it (a mask, a fill, a
// cut, a copy); clipping layers by another. Each works an edit out from the
// photo as the calls before it left it and hands it to the window, as every
// edit does; pixels the window draws (a mask, a cut) come first.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  type AreaChange,
  type AreaUses,
  areaBox,
  areaJob,
  areaUses,
  autoEdgeOf,
  BITMAP_TOOL,
  type Brushed,
  brushArea,
  brushFlow,
  type CalcSource,
  calculations,
  cleanEdgeFlow,
  clearArea,
  clipSourceId,
  clipTo,
  copyFlow,
  cropToSelectionFlow,
  deleteChannel,
  type Edit,
  edgeGround,
  eraseFlow,
  eraseSelectedFlow,
  type FlowProblem,
  featherArea,
  fillFlow,
  hairNow,
  hasBlankBottom,
  invertArea,
  layHereFlow,
  loadChannel,
  magneticLassoFlow,
  maskedLayerFlow,
  maskFlow,
  maskPartFlow,
  maskShape,
  maskStepOf,
  modifyArea,
  type NotOnlyBelow,
  onlyBelow,
  type PhotoDocument,
  type PhotoPorts,
  patternFlow,
  pickFlow,
  releaseClip,
  removeBackgroundFlow,
  renameChannel,
  saveChannel,
  selectArea,
  selectionPathFlow,
  setOnlyBelow,
  strokeSelectionFlow,
  thingsCalled,
  transformSelection,
  USUAL_MARGIN,
} from '@photo/doc';
import {
  AREA_CHANNELS,
  AREA_RESHAPES,
  type Area,
  type AreaModify,
  type AreaShape,
  areaModelItems,
  BLEND_MODES,
  CALC_BLENDS,
  EDGE_BRUSHES,
  EDGE_VALUES,
  getLayerSpec,
  isOver,
  MAX_SKEW,
  type NamedBox,
  type NamedThing,
  normalizeAreaShape,
  OBJECT_TAKES,
  type ObjectTake,
  PATTERNS,
  PERSON_PARTS,
  type PersonPart,
  RANGE_PRESETS,
  type Size,
  type Stroke,
} from '@photo/engine';
import { z } from 'zod';

import type { ModelsDeps } from '../models/provider';
import { strokeInput } from '../schema';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, type HandOver, preparedOr } from './hand-over';
import { maskToChange } from './mask-said';
import {
  type EdgeAsked,
  edgeAsked,
  featherMask,
  invertMask,
  MASK_ACTIONS,
  refinedOf,
  refineLayer,
  reshapeMask,
  selectionToMask,
  thinMask,
  transformMask,
  workOnMask,
} from './mask-work';
import { haveModels } from './models';
import { find, Ids, PhotoId, photoOf, pictureAspectIn } from './target';

const BLENDS = BLEND_MODES.map((mode) => mode.value) as [string, ...string[]];

/**
 * A pattern fill's values for Edit › Fill: a built-in pattern in `color`,
 * or what the pattern fill layer `pattern` draws (Define Pattern's).
 */
function patternValues(
  document: PhotoDocument,
  pattern: string,
  color: string | null,
): Record<string, unknown> {
  if ((PATTERNS as readonly string[]).includes(pattern)) {
    return { pattern, ...(color ? { color } : {}) };
  }
  const step = document.steps.find(
    (each) => each.id === pattern && each.toolId === 'layer:pattern',
  );
  if (!step) {
    throw new Error(
      `${pattern} is no pattern: ${PATTERNS.join(', ')}, or a pattern fill layer's stepId.`,
    );
  }
  const keys = Object.keys(getLayerSpec('pattern')?.props ?? {});
  return Object.fromEntries(
    keys.flatMap((key) =>
      key in step.values ? [[key, step.values[key]]] : [],
    ),
  );
}

const StrokeInput = strokeInput({
  erase: z.boolean().nullable().describe('True takes away.'),
}).describe('A stroke.');

/** An outline's edge from the input: smooth unless it says not. */
const edgeOf = (antialias: boolean | null | undefined) =>
  antialias === false ? ({ antialias } as const) : {};

const strokesOf = (
  strokes: { points: number[]; size: number; erase: boolean | null }[] | null,
): Stroke[] =>
  (strokes ?? []).map(({ erase, ...stroke }) => ({
    ...stroke,
    erase: erase === true,
  }));

/** What a brush makes of a shape's strokes, one after another on what is selected; null for any other shape. */
const brushedBy = (shape: AreaShape, change: AreaChange): Brushed | null =>
  shape.kind !== 'paint' && isOver(shape)
    ? {
        brush: shape.kind,
        strokes: shape.strokes,
        change,
        ...(shape.from ? { from: shape.from } : {}),
      }
    : null;

/** A shape from select_area's flat input; throws saying what is missing. */
function shapeOf(input: {
  kind: string;
  xy: number[] | null;
  tolerance: number | null;
  contiguous: boolean | null;
  layerId: string | null;
  range: (typeof RANGE_PRESETS)[number] | null;
  colors: string[] | null;
  strokes: { points: number[]; size: number; erase: boolean | null }[] | null;
  channel: (typeof AREA_CHANNELS)[number] | null;
  people: { person: number | null; parts: PersonPart[] | null } | null;
  words?: string | null;
  /** Those called so, found already. */
  things?: NamedBox[];
  take?: ObjectTake | null;
  antialias?: boolean | null;
}): AreaShape {
  const xy = (least: number): number[] => {
    if (input.xy && input.xy.length >= least) return input.xy;
    throw new Error(`A ${input.kind} selection needs xy (${least}+ numbers).`);
  };
  const from = input.layerId ? { from: input.layerId } : {};
  const edge = edgeOf(input.antialias);
  switch (input.kind) {
    case 'all':
      return { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } };
    case 'rect': {
      const [x, y, width, height] = xy(4);
      return { kind: 'rect', rect: { x, y, width, height } };
    }
    case 'ellipse': {
      const [x, y, width, height] = xy(4);
      return { kind: 'ellipse', rect: { x, y, width, height }, ...edge };
    }
    case 'linear': {
      const [x1, y1, x2, y2] = xy(4);
      return { kind: 'linear', line: { x1, y1, x2, y2 } };
    }
    case 'radial': {
      const [x, y, width, height] = xy(4);
      return {
        kind: 'radial',
        rect: { x, y, width, height },
        feather: input.tolerance ?? 50,
      };
    }
    case 'lasso': {
      const flat = xy(6);
      const points = [];
      for (let i = 0; i + 1 < flat.length; i += 2) {
        points.push({ x: flat[i], y: flat[i + 1] });
      }
      return { kind: 'lasso', path: [{ closed: true, points }], ...edge };
    }
    case 'subject':
      return { kind: 'subject', ...from };
    case 'sky':
      return { kind: 'sky', ...from };
    case 'people': {
      const person = input.people?.person;
      return {
        kind: 'people',
        // get_scene numbers people from 1, the leftmost.
        person: person ? person - 1 : null,
        parts: input.people?.parts?.length ? input.people.parts : ['person'],
        ...from,
      };
    }
    case 'object': {
      const strokes = strokesOf(input.strokes);
      const at = input.xy;
      if (at ? at.length !== 2 && at.length !== 4 : !strokes.length) {
        throw new Error(
          'An object selection needs xy, a point [x, y] or a box [x, y, w, h], or strokes.',
        );
      }
      const [x, y, width, height] = at ?? [];
      const shape = normalizeAreaShape({
        kind: 'object',
        ...(at?.length === 2
          ? { at: { x, y }, take: input.take }
          : {
              ...(at ? { rect: { x, y, width, height } } : {}),
              // Brushed in a box, all at once in it; with none, each stroke finds its thing.
              ...(strokes.length ? { strokes } : {}),
              ...(at ? {} : { over: true }),
            }),
        ...from,
      });
      if (!shape) throw new Error('That box or those strokes hold nothing.');
      return shape;
    }
    case 'named':
      return {
        kind: 'named',
        words: input.words ?? '',
        boxes: input.things ?? [],
        ...from,
      };
    case 'depth': {
      const [near, far] = input.xy ?? [0, 50];
      return {
        kind: 'depth',
        near,
        far: far ?? 100,
        feather: input.tolerance ?? 10,
        ...from,
      };
    }
    case 'color': {
      const [x, y] = xy(2);
      return {
        kind: 'color',
        x,
        y,
        tolerance: input.tolerance ?? 32,
        contiguous: input.contiguous ?? true,
        ...from,
      };
    }
    case 'range': {
      const [low, high] = input.xy ?? [0, 100];
      return {
        kind: 'range',
        select: input.range ?? (input.colors?.length ? 'sampled' : 'skin'),
        colors: input.colors ?? [],
        fuzziness: input.tolerance ?? 40,
        low,
        high: high ?? 100,
        ...from,
      };
    }
    case 'focus':
      return { kind: 'focus', range: input.tolerance ?? 50, ...from };
    case 'channel':
      return {
        kind: 'channel',
        channel: input.channel ?? 'luminosity',
        ...from,
      };
    case 'quick':
    case 'paint': {
      if (!input.strokes?.length) {
        throw new Error(`A ${input.kind} selection needs strokes.`);
      }
      const strokes = strokesOf(input.strokes);
      return input.kind === 'quick'
        ? { kind: 'quick', strokes, over: true, ...from }
        : { kind: 'paint', strokes };
    }
    default:
      if (!input.layerId) throw new Error('A layer selection needs layerId.');
      return { kind: 'layer', id: input.layerId };
  }
}

/** A change from selection's input. */
function changeOf(
  action: (typeof CHANGES)[number],
  amount: number | null,
): AreaModify {
  switch (action) {
    case 'grow':
    case 'similar':
      return { kind: action, tolerance: amount ?? 32 };
    default:
      if (!amount) throw new Error(`Give the amount to ${action} by.`);
      return { kind: action, amount };
  }
}

const CHANGES = [...AREA_RESHAPES, 'grow', 'similar'] as const;

/** The values of an edge refined, all of them left as they are unless given. */
const EdgeInput = z
  .object({
    radius: z.number().min(0).optional().describe('As amount.'),
    specks: z
      .number()
      .min(0)
      .optional()
      .describe('Smaller pieces and holes go.'),
    even: z.number().min(0).optional().describe('Jagged edges evened.'),
    contrast: z.number().min(0).max(100).optional(),
    hair: z
      .boolean()
      .optional()
      .describe(
        'A model finds hair, fur, veils along it (in place of radius); find strokes reach farther. Slow.',
      ),
    move: z.number().optional().describe('Out +, in −.'),
    decontaminate: z
      .number()
      .min(0)
      .max(100)
      .optional()
      .describe('The old background taken from its colors, once a mask.'),
    strokes: z
      .array(
        z.object({
          brush: z
            .enum(EDGE_BRUSHES)
            .describe(
              'find: the edge found again under it, farther each time (3 at most); add; take; back: as it was first.',
            ),
          size: z.number().positive().describe('Width.'),
          points: z
            .array(z.number())
            .min(2)
            .describe('x, y in turn, 0–1 of the image.'),
        }),
      )
      .optional()
      .describe('Painted on it, after those before.'),
    clear: z.boolean().optional().describe('First back as it was.'),
  })
  .catchall(z.unknown());

type EdgeInput = z.infer<typeof EdgeInput>;

/** What `refine` once took that means something else now. */
const RENAMED = { smooth: 'even', shift: 'move' } as const;

/** The values given to refine an edge with; those that suit how it was selected when none is. */
function refinedBy(
  amount: number | null,
  given: EdgeInput | null,
  area: Area,
  frame: Size,
): { values: EdgeAsked; auto: boolean } {
  for (const [old, now] of Object.entries(RENAMED)) {
    if (given && old in given) {
      throw new Error(
        `refine.${old} (a share of the radius) is now ${now}, a length: % of the image’s shorter side.`,
      );
    }
  }
  const values: EdgeAsked = {};
  if (amount !== null) values.radius = amount;
  for (const key of [...EDGE_VALUES, 'decontaminate'] as const) {
    const value = given?.[key];
    if (value !== undefined) values[key] = value;
  }
  if (given?.strokes?.length) values.strokes = given.strokes;
  if (given?.clear) values.clear = true;
  if (given?.hair !== undefined) values.hair = given.hair;
  return Object.keys(values).length
    ? { values, auto: false }
    : { values: autoEdgeOf(area, frame), auto: true };
}

/** Hair is found along all of an edge: a box of it alone is refined by its values. */
function noHairIn({ hair }: EdgeAsked) {
  if (hair !== undefined) {
    throw new Error('refine.hair is of the whole edge: leave out box.');
  }
}

/** A Pixels step by its id, or the one on a layer given by its group id. */
function pixelsStep(photo: PhotoDocument, id: string): string {
  const on = photo.steps.filter(
    (step) =>
      step.toolId === BITMAP_TOOL && (step.id === id || step.groupId === id),
  );
  if (on.length !== 1) {
    throw new Error(
      `${id} is not a Pixels layer: delete works on pixels. Rasterize it first (layer, action "rasterize").`,
    );
  }
  return on[0].id;
}

/** Why what is selected can't be used where it would be. */
const HELD: Record<NonNullable<AreaUses['erase']['held']>, string> = {
  locked: 'That layer is locked: unlock it first (layer).',
  hidden: 'That layer is hidden: show it first (set_hidden).',
  blank:
    'There is no photo here, only layers: give the layer (ids), or select one the selection is on.',
  unmaskable: 'A part of that layer can’t be hidden: it takes no mask.',
};

/** Why a layer can't be for the one under it only. */
const NOT_BELOW: Record<NotOnlyBelow, string> = {
  correction: 'What is right under it is a correction, not a thing.',
  several: 'The layer right under it holds several things.',
  through: 'The layer right under it passes through to what is under that.',
  moved: 'The layer right under it is bent or placed as one picture.',
  locked: 'The layer is locked: unlock it first (layer).',
  masked: 'It has a mask of its own: take that out to go by brightness.',
};

const NOTHING =
  'Nothing is selected, or nothing is left of it: select_area first.';

/** Why nothing was erased or kept, by what the flow found. */
const notErased = ({ problem }: FlowProblem): string =>
  problem === 'too-wide'
    ? 'That is more than half of the photo, and it is filled from the rest: background takes away all but the selection, or fill it with a color.'
    : problem === 'masked'
      ? 'That layer shows by how light another is (clip with brightness), so no part of it can be hidden: release that first.'
      : problem === 'held'
        ? 'The photo’s cutout is locked or hidden: unlock it or show it first.'
        : NOTHING;

/** Whether a shape keeps something of what is found, so the picture is asked before it is selected (`pickFlow`). */
const isAsked = (shape: AreaShape): boolean =>
  shape.kind === 'color' ||
  shape.kind === 'named' ||
  (shape.kind === 'object' && (!!shape.at || isOver(shape))) ||
  (shape.kind === 'people' && shape.person !== null);

export function areaTools(deps: Editing & WindowPorts & ModelsDeps): Tool[] {
  const helpers = editHelpers(deps);
  /** Hands an edit over, saying what changed and the area after. */
  const edit: HandOver = (context, photoId, make, more, options) =>
    helpers.edit(context, photoId, make, more, { ...options, area: true });

  /**
   * What the selection is used on, as the editor tells it for a hand: the
   * layer `id`, or by where the selection is.
   */
  const usesOf = async (
    context: ToolContext,
    document: PhotoDocument,
    ports: PhotoPorts,
    { id, photo }: { id?: string; photo: boolean },
  ): Promise<AreaUses> => {
    if (!document.area) throw new Error(NOTHING);
    const { frame } = ports;
    const at = id ? find(document, id) : null;
    const told = areaBox(document.area, frame);
    const job = told === undefined ? areaJob(document) : null;
    return areaUses(
      at
        ? {
            ...document,
            selection:
              at.kind === 'group'
                ? { kind: 'group', groupId: at.group.id }
                : { kind: 'step', stepId: at.step.id },
          }
        : document,
      {
        box: told === undefined ? job && (await ports.areaBounds(job)) : told,
        frame,
        aim: at ? 'layer' : photo ? 'photo' : 'auto',
        blank: await hasBlankBottom(document, ports),
        pictureAspect: pictureAspectIn(deps.photos(context).photos),
      },
    );
  };

  /** What is called so in the photo, from left to right, once its models are here. */
  const called = async (
    context: ToolContext,
    photoId: string | null,
    words: string,
    layerId?: string | null,
  ): Promise<NamedThing[]> => {
    await haveModels(deps, context, ['names'], 'Nothing was looked for');
    const { photo } = photoOf(deps, context, photoId);
    return thingsCalled(
      photo.document,
      { words, ...(layerId ? { from: layerId } : {}) },
      deps.ports(context, photo.id),
    );
  };

  /** The things to select, those that aren't asked for left out. */
  const thingsOf = async (
    context: ToolContext,
    photoId: string | null,
    {
      words,
      which,
      layerId,
    }: {
      words?: string | null;
      which?: number[] | null;
      layerId: string | null;
    },
  ): Promise<NamedBox[]> => {
    if (!words?.trim()) throw new Error('A named selection needs words.');
    const things = await called(context, photoId, words, layerId);
    if (!things.length) {
      throw new Error(
        `Nothing called ${words} was found: the selection is as it was.`,
      );
    }
    const missing = which?.find((each) => each > things.length);
    if (missing) {
      throw new Error(
        `There is no thing ${missing}: ${things.length} found. find_things numbers them.`,
      );
    }
    return things.map(({ box }, i) =>
      !which?.length || which.includes(i + 1) ? box : { ...box, off: true },
    );
  };

  const nothing = (): never => {
    throw new Error(NOTHING);
  };

  return [
    tool({
      name: 'select_area',
      title: 'Select part of the picture',
      description:
        'Selects an area, as the marquee, lasso, Select Subject, Sky, People and Objects, Depth Range, magic wand, Color Range, Focus Area, Quick Selection, Quick Mask and gradients do, to use with `selection`; or, with `mask`, builds a layer’s live mask (Lightroom). Positions are 0–1 of the picture. Models download when first used (models says how large). An object at a point and one person are looked for before this returns, about 15 seconds the first time on a slow device: give a script timeoutSeconds 60; what was found is kept, so a call that ran out of time goes on where it was. Returns the selection.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          kind: z
            .enum([
              'rect',
              'ellipse',
              'linear',
              'radial',
              'lasso',
              'magnetic',
              'subject',
              'sky',
              'people',
              'object',
              'named',
              'depth',
              'color',
              'range',
              'focus',
              'quick',
              'paint',
              'channel',
              'layer',
              'all',
            ])
            .describe(
              'magnetic: the Magnetic Lasso, along edges near the points. linear: all in at [x1, y1], none at [x2, y2]. radial: an ellipse fading out at its edge. subject, sky, people (and their parts), object (at a point or in a box xy, or brushed), named (every thing called `words`), depth (a range of near to far): found by models on the device. color: pixels like the one at xy. range: Color Range, soft. focus: what is sharp. quick: brushed, runs to the edges, up to 7 brush widths off a stroke. paint: painted by hand. channel: a color channel’s light, soft (the bright parts). layer: where layerId draws.',
            ),
          how: z
            .enum(['replace', 'add', 'subtract', 'intersect'])
            .describe('With what is selected already.'),
          xy: z
            .array(z.number())
            .min(2)
            .nullable()
            .describe(
              'rect, ellipse, radial, object: [x, y, w, h]; object also a point [x, y]. linear: [x1, y1, x2, y2]. lasso, magnetic: [x1, y1, x2, y2, …]. color: [x, y]. range luminance: [low, high] 0–100. depth: [near, far], 0 the nearest, 100 the farthest.',
            ),
          tolerance: z
            .number()
            .min(0)
            .max(255)
            .nullable()
            .describe(
              'color: 0–255, null for 32. range: fuzziness 0–200, null for 40. focus: 0–100 how soft still counts, null for 50. radial: % of the way that fades, null for 50. depth: how far past near and far it fades, null for 10. magnetic: how far off an edge pulls, % of the shorter side, null for 1.',
            ),
          contiguous: z
            .boolean()
            .nullable()
            .describe('color: joined to the point only; null for true.'),
          layerId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'layer: whose shape. magnetic, subject, sky, people, object, named, depth, color, range, focus, quick: look at it alone.',
            ),
          range: z
            .enum(RANGE_PRESETS)
            .nullable()
            .describe(
              'range: sampled (colors), a color family, highlights, midtones, shadows, luminance (xy) or skin.',
            ),
          colors: z
            .array(z.string().regex(/^#[0-9a-fA-F]{6}$/))
            .nullable()
            .describe('range sampled: the colors to select.'),
          strokes: z
            .array(StrokeInput)
            .nullable()
            .describe('quick, paint, object: the brush strokes.'),
          channel: z
            .enum(AREA_CHANNELS)
            .nullable()
            .describe('channel: red, green, blue or luminosity (null).'),
          people: z
            .object({
              person: z
                .number()
                .int()
                .min(1)
                .nullable()
                .describe(
                  'From get_scene (people): 1 is the leftmost; null everyone.',
                ),
              parts: z
                .array(z.enum(PERSON_PARTS))
                .nullable()
                .describe('Null: the whole person.'),
            })
            .nullable()
            .describe('people: who, and which parts.'),
          take: z
            .enum(OBJECT_TAKES)
            .nullable()
            .optional()
            .describe(
              'object at a point: part (a shirt), middle, or whole (who wears it); null for the likeliest.',
            ),
          words: z
            .string()
            .min(1)
            .nullable()
            .optional()
            .describe('named: what they are called, "red umbrella", "의자".'),
          which: z
            .array(z.number().int().min(1))
            .nullable()
            .optional()
            .describe('named: these only, as find_things numbers them.'),
          antialias: z
            .boolean()
            .nullable()
            .optional()
            .describe(
              'ellipse, lasso, magnetic: false for a hard edge, each pixel all in or all out; null for a smooth one.',
            ),
          mask: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'A layer (stepId or layerId): into its live mask, as Lightroom’s masks, instead of the selection. What is found is kept as it is now, with what it was found by (selection, find_again, finds it anew); of the photo under text, a shape or a picture laid on it, it stays there as that moves. Subject, object, color … look at layerId if given, else what a picture draws, else what shows under the layer.',
            ),
          sampleAll: z
            .boolean()
            .nullable()
            .optional()
            .describe(
              'With mask, on a picture: Photoshop’s Sample All Layers, look at what shows under the layer, not what it draws (to put it behind someone in the photo).',
            ),
          follows: z
            .boolean()
            .nullable()
            .optional()
            .describe(
              'With mask: true finds it anew whenever the picture under it changes, a model’s run each time; so does another layer named (layerId).',
            ),
        })
        .describe('The shape, and how it combines.'),
      run: async (
        { photoId, how, mask, sampleAll, follows, ...input },
        context,
      ) => {
        if (input.kind === 'magnetic') {
          if (mask) throw new Error('A live mask takes no magnetic shape.');
          const { photo } = photoOf(deps, context, photoId);
          const flat = input.xy ?? [];
          const points = [];
          for (let i = 0; i + 1 < flat.length; i += 2) {
            points.push({ x: flat[i], y: flat[i + 1] });
          }
          const ready = preparedOr(
            await magneticLassoFlow(
              photo.document,
              {
                points,
                ...(input.tolerance !== null ? { width: input.tolerance } : {}),
                ...(input.layerId ? { from: input.layerId } : {}),
                ...edgeOf(input.antialias),
                change: how,
              },
              deps.ports(context, photo.id),
            ),
            () =>
              'A magnetic selection needs xy (6+ numbers), and layerId a layer when given.',
          );
          return edit(context, photo.id, ready.make);
        }
        const asked = shapeOf(
          input.kind === 'named'
            ? { ...input, things: await thingsOf(context, photoId, input) }
            : input,
        );
        if (mask) {
          const { photo } = photoOf(deps, context, photoId);
          const { document } = photo;
          const own = maskToChange(document, mask);
          // Another layer's picture or shape is followed: it has no answer of its own to keep.
          const named =
            input.kind === 'layer' ||
            (!!input.layerId &&
              maskStepOf(document, input.layerId)?.id !== own.stepId);
          if (!follows && !named) {
            await haveModels(
              deps,
              context,
              areaModelItems({
                parts: [{ op: 'add', shape: asked }],
                feather: 0,
                invert: false,
              }),
              'Nothing was masked',
            );
            const ready = preparedOr(
              await maskPartFlow(
                document,
                {
                  id: mask,
                  op: how,
                  shape: asked,
                  ...(input.layerId
                    ? { lookIn: 'layer' as const }
                    : typeof sampleAll === 'boolean'
                      ? { lookIn: sampleAll ? 'under' : 'layer' }
                      : {}),
                },
                deps.ports(context, photo.id),
              ),
              () => 'Nothing was found there: the mask is as it was.',
            );
            return edit(context, photo.id, ready.make);
          }
        }
        if (!mask && isAsked(asked)) {
          await haveModels(
            deps,
            context,
            areaModelItems({
              parts: [{ op: 'add', shape: asked }],
              feather: 0,
              invert: false,
            }),
            'Nothing was selected',
          );
          const { photo } = photoOf(deps, context, photoId);
          const ports = deps.ports(context, photo.id);
          const strokes = brushedBy(asked, how);
          const ready = preparedOr(
            strokes
              ? await brushFlow(photo.document, strokes, ports)
              : await pickFlow(photo.document, asked, how, ports),
            ({ problem }) =>
              problem === 'empty'
                ? 'Nothing was found there: the selection is as it was.'
                : 'Nothing is selected to subtract from or intersect with.',
          );
          return edit(context, photo.id, ready.make);
        }
        return edit(context, photoId, (photo): Edit<unknown> | null => {
          const shape = asked;
          if (!mask) {
            const strokes = brushedBy(shape, how);
            return strokes
              ? brushArea(photo, strokes)
              : selectArea(photo, shape, how);
          }
          const made = maskShape(photo, mask, shape, how, {
            sampleAll: sampleAll ?? false,
          });
          if (!made) {
            throw new Error(
              `${mask} took no part: give a layer that takes a mask and isn’t locked, and layers named that exist (not its own).`,
            );
          }
          return made;
        });
      },
    }),
    tool({
      name: 'find_things',
      title: 'Find things by name',
      description:
        'Where the things called `words` (Korean or English) are, found by a model on the device: a number for each (1 the leftmost; select_area named takes them), its box (0–1 of the photo) and how sure it is. Changes nothing. The photo is looked at once, several seconds; other words after that are quick.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          words: z.string().min(1).describe('"cup", "빨간 우산".'),
        })
        .describe('What to look for.'),
      run: async ({ photoId, words }, context) => {
        const things = await called(context, photoId, words);
        const told = (value: number) => Math.round(value * 1000) / 1000;
        return jsonResult({
          things: things.map(({ box, sure }, i) => ({
            thing: i + 1,
            box: {
              x: told(box.x),
              y: told(box.y),
              width: told(box.width),
              height: told(box.height),
            },
            sure: Math.round(sure * 100) / 100,
          })),
          ...(things.length
            ? {}
            : { note: `Nothing called ${words} was found.` }),
        });
      },
    }),
    tool({
      name: 'channels',
      title: 'Alpha channels',
      description:
        'Select › Save and Load Selection: save the selection as a channel (name) or into one (id, how), load one as the selection or into it (how), rename or delete it. get_photo lists the channels.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum(['save', 'load', 'rename', 'delete'])
            .describe('What to do.'),
          id: z
            .string()
            .min(1)
            .nullable()
            .describe('The channel; for save, one to save into (null: new).'),
          name: z.string().min(1).nullable().describe('save, rename.'),
          how: z
            .enum(['replace', 'add', 'subtract', 'intersect'])
            .nullable()
            .describe('load, save into: with what is there (null: replace).'),
        })
        .describe('The channel and what to do.'),
      run: async ({ photoId, action, id, name, how }, context) =>
        edit(context, photoId, (photo): Edit<unknown> | null => {
          const change = how ?? 'replace';
          if (action === 'save') {
            if (!photo.area) {
              throw new Error('Nothing is selected: select_area first.');
            }
            return saveChannel(photo, {
              ...(name ? { name } : {}),
              ...(id ? { into: id } : {}),
              change,
            });
          }
          if (!id || !photo.channels?.some((channel) => channel.id === id)) {
            throw new Error(
              'Give the id of a saved channel; get_photo lists them.',
            );
          }
          if (action === 'load') return loadChannel(photo, id, change);
          if (action === 'rename') {
            if (!name) throw new Error('rename needs a name.');
            return renameChannel(photo, id, name);
          }
          return deleteChannel(photo, id);
        }),
    }),
    tool({
      name: 'calculations',
      title: 'Calculations',
      description:
        'Image › Calculations: one mask blended onto another into a new saved channel (returns its id) or the selection. Each source: "red", "green", "blue", "luminosity" (the light of what shows, or of layer `…From`), "selection", or a saved channel id; `…Invert` flips it.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          source: z.string().min(1).describe('The source, blended on top.'),
          sourceFrom: z
            .string()
            .min(1)
            .nullable()
            .describe('A color source’s layer (null: what shows).'),
          sourceInvert: z.boolean().nullable().describe('null: false.'),
          onto: z.string().min(1).describe('The base.'),
          ontoFrom: z.string().min(1).nullable().describe('As sourceFrom.'),
          ontoInvert: z.boolean().nullable().describe('null: false.'),
          blend: z.enum(CALC_BLENDS).describe('The blending mode.'),
          opacity: z
            .number()
            .min(0)
            .max(100)
            .nullable()
            .describe('% (null: 100).'),
          into: z
            .enum(['channel', 'selection'])
            .nullable()
            .describe('null: a new channel.'),
          name: z
            .string()
            .min(1)
            .nullable()
            .describe('The new channel’s (null: the next Alpha).'),
        })
        .describe('The two sources and how to blend them.'),
      run: async (input, context) =>
        edit(context, input.photoId, (photo) => {
          const sourceOf = (
            name: string,
            from: string | null,
            invert: boolean | null,
          ): CalcSource => {
            const flip = invert ? { invert: true } : {};
            if ((AREA_CHANNELS as readonly string[]).includes(name)) {
              return {
                channel: name as (typeof AREA_CHANNELS)[number],
                ...(from ? { from } : {}),
                ...flip,
              };
            }
            if (name === 'selection') {
              if (!photo.area) {
                throw new Error('Nothing is selected: select_area first.');
              }
              return { selection: true, ...flip };
            }
            if (!photo.channels?.some((channel) => channel.id === name)) {
              throw new Error(
                `"${name}" is no color channel, "selection" or saved channel id; get_photo lists the channels.`,
              );
            }
            return { saved: name, ...flip };
          };
          return calculations(photo, {
            source: sourceOf(
              input.source,
              input.sourceFrom,
              input.sourceInvert,
            ),
            onto: sourceOf(input.onto, input.ontoFrom, input.ontoInvert),
            blend: input.blend,
            opacity: input.opacity ?? 100,
            into: input.into ?? 'channel',
            ...(input.name ? { name: input.name } : {}),
          });
        }),
    }),
    tool({
      name: 'selection',
      title: 'Edit the selection',
      description:
        'feather, expand, contract, border, smooth (amount, % of the short side); grow, similar (amount: tolerance 0–255); refine: Select and Mask, lengths in % of the short side, kept as values that change alone (amount: the radius the edge is found again in; `refine`: the rest; neither: what suits how it was selected). expand … refine only in `box` if given (a roof edge small, a tree line large); transform: Transform Selection, its edge not its pixels (transform); invert, deselect; crop: Image › Crop, the canvas cut to the box round it (layers stay); mask: the mask of layers (ids); fill: a color, or `pattern`, on a new layer (a path when outlines), `blend` and `opacity` as Edit › Fill; stroke: Edit › Stroke, a line amount px wide in color along its edge (location); path: Make Work Path, its edge as a path layer of few points, off it by at most amount px (1), a thin line in color; delete: from a Pixels layer (ids); erase: taken away as the editor’s Erase: off a layer, hidden by its mask (it can be shown again); off the photo, filled from around it; background: all but the selection taken away, off a layer or the photo; adjust: a new Adjust layer that changes only the selection (set_values its stepId): it lies over the layer aimed at, so it changes that layer and all under it there; copy: to a new Pixels layer, from what shows or one layer (ids); new_layer: what shows, whole, on a new layer on top with the selection as its mask (to change later); clean_edge: only the old background’s color taken from along its edge, over what shows. mask, new_layer and clean_edge take refine’s decontaminate (clean_edge: 100 when it is 0). With `layer`, a layer’s mask instead: feather, expand … refine, invert; density (amount, %: how much it hides); transform: it (or its `part`) alone, the layer staying; untie: it stays as the layer moves, tie: it goes along again; mask puts what is selected in it (how); off, on: all of it, or a `part` (its number in get_photo’s mask), kept; change_part: how it is combined, xy, its soft edge (amount); find_again: the part found anew in the picture as it is now, with other `values`; take_out: a part, or all of it; select: the mask as the selection.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum([
              'feather',
              'density',
              ...CHANGES,
              'refine',
              'transform',
              'invert',
              'deselect',
              'crop',
              'mask',
              'fill',
              'stroke',
              'path',
              'delete',
              'erase',
              'background',
              'adjust',
              'copy',
              'new_layer',
              'clean_edge',
              ...MASK_ACTIONS,
            ])
            .describe('What to do.'),
          ids: Ids(
            'The layers; one for delete and copy, and for erase, background and adjust the layer aimed at.',
          ).nullable(),
          amount: z
            .number()
            .min(0)
            .max(255)
            .nullable()
            .describe('How much, as the action says.'),
          refine: EdgeInput.nullable().describe(
            'refine: only what is to change.',
          ),
          box: z
            .array(z.number())
            .length(4)
            .nullish()
            .describe(
              'expand … refine: only in x, y, width, height (0–1), fading in at its edge.',
            ),
          layer: z
            .string()
            .nullish()
            .describe(
              'A layer (stepId or layerId): its mask instead of the selection.',
            ),
          part: z
            .number()
            .int()
            .min(1)
            .nullish()
            .describe('With layer: which part, 1 the first in get_photo.'),
          how: z
            .enum(['replace', 'add', 'subtract', 'intersect'])
            .nullish()
            .describe('change_part; mask with layer: null adds.'),
          xy: z
            .array(z.number())
            .min(4)
            .nullish()
            .describe('change_part: where it goes, as in select_area.'),
          values: z
            .object({
              tolerance: z.number().min(0).max(255).optional(),
              contiguous: z.boolean().optional(),
              fuzziness: z.number().min(0).max(200).optional(),
              near: z.number().min(0).max(100).optional(),
              far: z.number().min(0).max(100).optional(),
              feather: z.number().min(0).max(100).optional(),
              take: z.enum(OBJECT_TAKES).optional(),
              parts: z.array(z.enum(PERSON_PARTS)).optional(),
            })
            .nullish()
            .describe('find_again: what it is found by, where it changes.'),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/)
            .nullable()
            .describe('fill, stroke: #rrggbb.'),
          pattern: z
            .string()
            .min(1)
            .nullish()
            .describe(
              `fill: a pattern instead of a color, in \`color\`: ${PATTERNS.join(', ')}, or a pattern fill layer's stepId (Define Pattern's).`,
            ),
          blend: z
            .enum(BLENDS)
            .nullish()
            .describe('fill: its mode; null for normal.'),
          opacity: z
            .number()
            .min(0)
            .max(100)
            .nullish()
            .describe('fill: 0–100; null for 100.'),
          on: z
            .enum(['auto', 'photo'])
            .nullish()
            .describe(
              'erase, background, adjust without ids: null or "auto": the selected layer where the selection is on it, else the photo; "photo": the photo, under all laid on it.',
            ),
          by: z
            .enum(['model', 'texture', 'smooth', 'photo', 'reflection'])
            .nullish()
            .describe(
              'erase off the photo: what fills it ("smooth": a plain wall, paper or sky runs on; "photo": what `photos` show there; "reflection": itself, less what a glass shows over it); null: the remove model.',
            ),
          photos: z
            .array(z.string())
            .nullish()
            .describe('by "photo": open photos of the same scene, by id.'),
          margin: z
            .number()
            .min(0)
            .max(20)
            .nullish()
            .describe(
              `erase off the photo: how far past the edge it fills, % of the short side; null: ${USUAL_MARGIN}.`,
            ),
          location: z
            .enum(['inside', 'center', 'outside'])
            .nullish()
            .describe('stroke: where the line is; null for center.'),
          transform: z
            .object({
              x: z.number().min(-2).max(2).optional(),
              y: z.number().min(-2).max(2).optional(),
              scaleX: z.number().min(-1000).max(1000).optional(),
              scaleY: z.number().min(-1000).max(1000).optional(),
              rotate: z.number().min(-360).max(360).optional(),
              skewX: z.number().min(-MAX_SKEW).max(MAX_SKEW).optional(),
              skewY: z.number().min(-MAX_SKEW).max(MAX_SKEW).optional(),
              origin: z
                .object({ x: z.number(), y: z.number() })
                .optional()
                .describe('0–1; default its middle.'),
            })
            .nullish()
            .describe(
              'transform: move x, y (0–1 of the image), scale %, degrees clockwise.',
            ),
        })
        .describe('The action, and what it needs.'),
      run: async (
        {
          photoId,
          action,
          ids,
          amount,
          color,
          refine,
          transform,
          box,
          layer,
          location,
          pattern,
          blend,
          opacity,
          on,
          by,
          photos,
          margin,
          part,
          how,
          xy,
          values: asked,
        },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const { document } = photo;
        const ports = deps.ports(context, photo.id);
        const working = { deps, context, photo, ports, edit };
        const say = () => NOTHING;
        const [x, y, width, height] = box ?? [];
        const within = box ? { x, y, width, height } : undefined;
        if (layer) {
          switch (action) {
            case 'invert':
              return invertMask(working, layer);
            case 'feather':
              if (amount === null) throw new Error('Give the amount.');
              return featherMask(working, layer, amount);
            case 'density':
              if (amount === null) throw new Error('Give the amount.');
              return thinMask(
                working,
                layer,
                Math.max(0, Math.min(100, amount)),
              );
            case 'transform':
              return transformMask(
                working,
                layer,
                part,
                transform ?? nothing(),
              );
            case 'mask':
              return selectionToMask(working, layer, how ?? 'add');
            case 'refine': {
              const area = refinedOf(document, layer, part);
              const { values, auto } = refinedBy(
                amount,
                refine,
                area,
                ports.frame,
              );
              if (within) {
                noHairIn(values);
                return reshapeMask(working, layer, {
                  kind: 'edge',
                  ...values,
                  within,
                } as AreaModify);
              }
              return refineLayer(
                working,
                layer,
                part,
                values,
                auto ? () => ({ auto: values }) : undefined,
              );
            }
            case 'expand':
            case 'contract':
            case 'border':
            case 'smooth':
            case 'grow':
            case 'similar':
              return reshapeMask(working, layer, {
                ...changeOf(action, amount),
                ...(within ? { within } : {}),
              });
            case 'on':
            case 'off':
            case 'change_part':
            case 'find_again':
            case 'take_out':
            case 'select':
            case 'tie':
            case 'untie':
              return workOnMask(working, action, {
                layer,
                part,
                how,
                xy,
                amount,
                values: asked,
              });
            default:
              throw new Error(
                `${action} works on the selection: leave layer out, or select the mask first (select).`,
              );
          }
        }
        switch (action) {
          case 'on':
          case 'off':
          case 'density':
          case 'change_part':
          case 'find_again':
          case 'take_out':
          case 'select':
          case 'tie':
          case 'untie':
            throw new Error(`Give the layer whose mask to ${action}.`);
          case 'feather':
            return edit(context, photo.id, (now) =>
              featherArea(now, amount ?? nothing(), ports.frame),
            );
          case 'refine': {
            const area = document.area ?? nothing();
            const { values, auto } = refinedBy(
              amount,
              refine,
              area,
              ports.frame,
            );
            const said = auto ? () => ({ auto: values }) : undefined;
            if (within) {
              noHairIn(values);
              const change = { kind: 'edge', ...values, within } as AreaModify;
              return edit(
                context,
                photo.id,
                (now) => modifyArea(now, change, ports.frame),
                said,
              );
            }
            const refined = edgeAsked(document, values, ports.frame)?.area;
            // The model looks for it now: an error is this call's.
            const job =
              refined && hairNow(refined)
                ? areaJob(document, edgeGround(refined))
                : null;
            if (job) await ports.areaBounds(job);
            return edit(
              context,
              photo.id,
              (now) => edgeAsked(now, values, ports.frame),
              said,
            );
          }
          case 'expand':
          case 'contract':
          case 'border':
          case 'smooth':
          case 'grow':
          case 'similar': {
            const change: AreaModify = {
              ...changeOf(action, amount),
              ...(within ? { within } : {}),
            };
            return edit(context, photo.id, (now) =>
              now.area ? modifyArea(now, change, ports.frame) : nothing(),
            );
          }
          case 'transform':
            return edit(context, photo.id, (now) =>
              transformSelection(now, transform ?? nothing(), ports.frame),
            );
          case 'invert':
            return edit(context, photo.id, invertArea);
          case 'deselect':
            return edit(context, photo.id, clearArea);
          case 'crop': {
            const ready = preparedOr(
              await cropToSelectionFlow(document, ports),
              () => 'There is no selection, or it covers all of the canvas.',
            );
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
            }));
          }
          case 'mask': {
            if (!ids) throw new Error('Give the layers to mask (ids).');
            const ready = preparedOr(await maskFlow(document, ids, ports), say);
            return edit(context, photo.id, ready.make, (_after, made) => ({
              masked: made.result,
            }));
          }
          case 'fill': {
            if (!color && !pattern) {
              throw new Error('Give the color or pattern to fill with.');
            }
            const ready = preparedOr(
              await fillFlow(
                document,
                {
                  ...(color ? { color } : {}),
                  ...(pattern
                    ? { pattern: patternValues(document, pattern, color) }
                    : {}),
                  ...(blend ? { blend } : {}),
                  ...(opacity === null || opacity === undefined
                    ? {}
                    : { opacity }),
                },
                ports,
              ),
              say,
            );
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
            }));
          }
          case 'stroke': {
            if (!color) throw new Error('Give the color to stroke with.');
            if (!amount) throw new Error('Give the width in pixels (amount).');
            const ready = preparedOr(
              await strokeSelectionFlow(
                document,
                { width: amount, color, location: location ?? 'center' },
                ports,
              ),
              say,
            );
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
            }));
          }
          case 'path': {
            const ready = preparedOr(
              await selectionPathFlow(
                document,
                {
                  ...(amount ? { within: amount } : {}),
                  width: 0.3,
                  color: color ?? '#000000',
                },
                ports,
              ),
              say,
            );
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
            }));
          }
          case 'delete': {
            const [id] = ids ?? [];
            if (!id) throw new Error('Give the Pixels layer (ids: one).');
            const stepId = pixelsStep(document, id);
            const ready = preparedOr(
              await eraseFlow(document, stepId, ports),
              say,
            );
            return edit(context, photo.id, ready.make);
          }
          case 'erase':
          case 'background':
          case 'adjust': {
            const uses = await usesOf(context, document, ports, {
              id: ids?.[0],
              photo: on === 'photo',
            });
            const use = uses[action];
            if (use.held) throw new Error(HELD[use.held]);
            const fill = by ?? 'model';
            if (action === 'erase' && !use.maskId && fill === 'model') {
              await haveModels(deps, context, ['erase'], 'Nothing was erased');
            }
            const flow =
              action === 'erase'
                ? eraseSelectedFlow(
                    document,
                    {
                      fill,
                      ...(photos ? { photos } : {}),
                      margin: margin ?? USUAL_MARGIN,
                      use,
                    },
                    ports,
                  )
                : action === 'background'
                  ? removeBackgroundFlow(document, use, ports)
                  : layHereFlow(
                      document,
                      { toolId: 'layer:adjust', use },
                      ports,
                    );
            const ready = preparedOr(await flow, notErased);
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
              on: use.name ?? 'the photo',
            }));
          }
          case 'copy': {
            const ready = preparedOr(
              await copyFlow(document, ids?.[0], ports),
              ({ problem }) =>
                problem === 'empty'
                  ? 'Nothing shows inside the selection to copy.'
                  : NOTHING,
            );
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
            }));
          }
          case 'new_layer':
          case 'clean_edge': {
            const flow =
              action === 'new_layer'
                ? maskedLayerFlow(document, ports)
                : cleanEdgeFlow(document, ports);
            const ready = preparedOr(await flow, say);
            return edit(context, photo.id, ready.make, (_after, made) => ({
              stepId: made.result,
            }));
          }
        }
      },
    }),
    tool({
      name: 'define_pattern',
      title: 'Define a pattern',
      description:
        'Photoshop’s Define Pattern: the selection (or the whole picture) as it shows, or one layer (from) within it, becomes the picture of a pattern fill: into (a layer:pattern stepId), or a new pattern fill layer above. Its scale, angle and shift are set_values.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          from: z
            .string()
            .min(1)
            .nullable()
            .describe('stepId or groupId to take alone; null for what shows.'),
          into: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'A pattern fill’s stepId to give it; null for a new one.',
            ),
        })
        .describe('What becomes the pattern, and where it goes.'),
      run: async ({ photoId, from, into }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const target = photo.document.steps.find((step) => step.id === into);
        if (into && target?.toolId !== 'layer:pattern') {
          throw new Error(
            `${into} is not a pattern fill (layer:pattern); into null makes one.`,
          );
        }
        const ready = preparedOr(
          await patternFlow(
            photo.document,
            { from: from ?? undefined, into: into ?? undefined },
            deps.ports(context, photo.id),
          ),
          ({ problem }) =>
            problem === 'empty'
              ? 'Nothing shows there to make a pattern of.'
              : `${from} draws nothing (get_photo shows ids).`,
        );
        return edit(context, photo.id, ready.make, (_after, made) => ({
          stepId: made.result,
        }));
      },
    }),
    tool({
      name: 'clip',
      title: 'Clip layers by another',
      description:
        'Clipping mask: layers (ids) show only where `by` draws, e.g. a photo inside text; with brightness, as much as `by` is light (an opacity mask). by null releases them (or what they clip). A layer’s own mask stays, and both hold. by "below": for the layer right under it only, whatever it is: a picture, text, shape or layer is kept inside that one’s shape, a correction changes that one alone (its blend and opacity as they were).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: Ids('The layers.'),
          by: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'stepId or groupId to clip by; "below", the one right under; null releases.',
            ),
          hide: z
            .boolean()
            .nullable()
            .describe('Hide `by` so it only clips; null for no.'),
          brightness: z
            .boolean()
            .nullable()
            .optional()
            .describe('By how light `by` is: white shows, black hides.'),
        })
        .describe('What to clip, by what.'),
      run: async ({ photoId, ids, by, hide, brightness }, context) =>
        edit(
          context,
          photoId,
          (photo): Edit<unknown> | null => {
            if (!by) {
              return (
                releaseClip(photo, ids) ??
                setOnlyBelow(photo, ids[0], { on: false })
              );
            }
            if (by === 'below') {
              const only = onlyBelow(photo, ids[0]);
              if (!only || ids.length > 1) {
                throw new Error(
                  'by "below" takes one layer with another right under it (not the photo).',
                );
              }
              const held = brightness ? only.brightnessHeld : only.held;
              if (held) throw new Error(NOT_BELOW[held]);
              return setOnlyBelow(photo, ids[0], {
                on: true,
                brightness: brightness ?? false,
              });
            }
            if (!clipSourceId(photo, by)) {
              throw new Error(
                `The photo has no step or layer ${by}. get_photo shows them.`,
              );
            }
            return clipTo(photo, {
              ids,
              by,
              hide: hide ?? false,
              brightness: brightness ?? false,
            });
          },
          (_after, made): JsonObject =>
            Array.isArray(made.result) ? { steps: made.result } : {},
        ),
    }),
  ];
}
