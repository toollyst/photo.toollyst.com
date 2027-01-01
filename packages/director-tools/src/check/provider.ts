// The check provider (docs/desktop-strategy.md §1, C0 item 4): eyes as
// numbers. What a look at the picture would find (text out of its box or
// off the canvas, things on top of text, text hard to read, crowded edges,
// the main colors and tones) said in a few hundred bytes instead of an
// image. Geometry comes from @photo/doc; the pixels from a
// small render by the window.

import {
  type JsonObject,
  jsonResult,
  type Provider,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  artboardsOf,
  DEBLUR_TOOL,
  DENOISE_TOOL,
  inGroup,
  type LayoutFinding,
  layoutFindings,
  measureLine,
  ownSteps,
  type PhotoDocument,
  type PlacedItem,
  paperSize,
  placedItems,
  printCheck,
  type Step,
  samplesOf,
  stepZone,
  turnedBounds,
} from '@photo/doc';
import {
  type AreaMeasure,
  countLevels,
  findSpots,
  type LevelCounts,
  placementOutline,
  plainText,
  type Rect,
  type Size,
  squareAt,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { PhotoId, photoOf, pictureAspectIn } from '../document/target';
import { gamutOf } from './gamut';
import {
  contrastRatio,
  contrastUnder,
  lightestPart,
  luminance,
  type Pixels,
  palette,
  rgbOf,
  tone,
} from './pixels';
import { qualityNow } from './quality-now';
import { averageColor, histogramOf } from './sample';

/** A small render to measure, and the size of the picture it stands for. */
export type PhotoPixels = Pixels & {
  /** The whole picture as it comes out, in pixels. */
  frame: Size;
  /** The parts asked for, in their order. */
  parts?: Pixels[];
};

/**
 * A part of the picture read on its own: `area` (0–1, on whole pixels of
 * the frame) at its own size, its longer side at most `longestSide`.
 */
export type PixelPart = {
  area: Rect;
  longestSide: number;
  /** Made smaller by picking its pixels, none mixed, so what is lost stays so. */
  picked?: true;
};

export type CheckDeps = PhotoAccess & {
  /**
   * Renders a document with the window's render worker and gives its
   * pixels, the longer side at most `longestSide`.
   */
  pixels(
    request: {
      photoId: string;
      document: PhotoDocument;
      longestSide: number;
      parts?: PixelPart[];
    },
    context: ToolContext,
  ): Promise<PhotoPixels>;
  /**
   * The levels of an open photo (not a proposal), counted once what was
   * edited is calculated, from the picture the window has of it: the one
   * step `after` leaves, or `source`, the photo as opened. The count the
   * person's histogram shows, and the size of that picture; `selected`:
   * only where the photo's selection is, whose lack is an error.
   */
  levels(
    photoId: string,
    after: string,
    longestSide: number,
    of?: { selected?: boolean },
  ): Promise<{ frame: Size; levels: LevelCounts }>;
  /**
   * How much of each of a document's inks of its own (spot colors) its
   * plates have in each part (0–1), as a press file has them, in % by name;
   * null when it has none.
   */
  inksIn(
    photoId: string,
    document: PhotoDocument,
    parts: Rect[],
  ): Promise<Record<string, number>[] | null>;
  /**
   * The photo's selection measured (Record Measurements) in its units;
   * null when nothing is selected.
   */
  measureSelection(
    context: ToolContext,
    photoId: string,
  ): Promise<(AreaMeasure & { unit: string }) | null>;
};

/** Longer side of the picture measured: enough for colors and what is under text. */
const SIZE = 256;

/** WCAG's least contrast for large text, and for the rest. */
const LARGE = 3;
const SMALL = 4.5;
/** Text this tall (in pixels of the picture) or taller counts as large. */
const LARGE_PX = 24;
/** The most findings said at once: the worst first, a count of the rest. */
const MOST = 12;

const RANK = [
  'outside',
  'off-artboard',
  'clipped',
  'artboard-edge',
  'overflow',
  'past-path',
  'overset',
  'broken-word',
  'contrast',
  'halo',
  'seam',
  'flattened',
  'overlap',
  'edge',
];

/** What can't be seen or read first, then what crowds. Stable within a kind. */
const worstFirst = (findings: JsonObject[]) =>
  [...findings].sort(
    (a, b) => RANK.indexOf(String(a.issue)) - RANK.indexOf(String(b.issue)),
  );

/** What an item is, in a few words: its text, or its tool's summary. */
function whatOf(item: PlacedItem): string {
  const tool = getTool(item.step.toolId);
  const said = tool
    ? tool.summarize(valuesOf(tool, item.step), plainText)
    : item.step.toolId;
  return said.length > 32 ? `${said.slice(0, 31)}…` : said;
}

/** The height of a line of an item's text, in pixels of the picture. */
function textPx(item: PlacedItem, frame: Size): number {
  const { props } = item.layer;
  const onPath = Array.isArray(props.path) && props.path.length > 0;
  if (props.position === 'free' && props.fit !== 'wrap' && !onPath) {
    const lines = Math.max(1, String(props.text).split('\n').length);
    const lineHeight = Number(props.lineHeight) || 1.2;
    return (item.box.height * frame.height) / (1 + (lines - 1) * lineHeight);
  }
  return (Math.min(frame.width, frame.height) * Number(props.size)) / 100;
}

/** The lightest even part, when there is one: a white to balance from. */
function lightest(pixels: Pixels): JsonObject {
  const part = lightestPart(pixels);
  return part
    ? { lightest: { area: { ...part.area }, color: part.color } }
    : {};
}

/** Longer side a histogram is read at: enough for its numbers. */
const HISTOGRAM_SIDE = 1024;
/** The long side spots are looked for at: a speck of a few pixels still shows. */
const SPOTS_SIDE = 2048;

const Unit = (what: string) =>
  z.number().min(0).max(1).describe(`${what}, 0–1.`);

/** The photo as opened, before any step. */
const SOURCE = 'source';

/**
 * The picture as drawn up to a step or a layer (group), and what is
 * below it: Photoshop's "Current & Below". Null when there is no such id.
 */
function drawnUpTo(document: PhotoDocument, id: string): PhotoDocument | null {
  let last = -1;
  document.steps.forEach((step, i) => {
    if (step.id === id || inGroup(document, step, id)) last = i;
  });
  if (last < 0 && id !== SOURCE) return null;
  return {
    ...document,
    steps: document.steps.map((step, i) =>
      i > last ? { ...step, enabled: false } : step,
    ),
  };
}

/**
 * The step whose picture the window has already, wholly drawn, for a
 * histogram up to `upTo`: the last one, or one of the photo's own. Null
 * for one on a layer, which is drawn with those over it left out.
 */
function pictureUpTo(
  document: PhotoDocument,
  upTo: string | null,
): string | null {
  if (!upTo) return document.steps.at(-1)?.id ?? SOURCE;
  return upTo === SOURCE || ownSteps(document).some(({ id }) => id === upTo)
    ? upTo
    : null;
}

const isWhole = ({ x, y, width, height }: Rect) =>
  x === 0 && y === 0 && width === 1 && height === 1;

/** The square a sampler of `size` pixels reads around a point, as a part of the picture. */
function samplerAt(place: { x: number; y: number }, size: number, frame: Size) {
  const { px, box } = squareAt(place, size, frame);
  return {
    px,
    part: {
      area: {
        x: box.x / frame.width,
        y: box.y / frame.height,
        width: box.width / frame.width,
        height: box.height / frame.height,
      },
      longestSide: size,
    },
  };
}

const FULL: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** Whether a step may have changed how the picture looks close up: a layer, and the models that took the photo's noise and shake out under them. */
const isLaid = (step: Step) =>
  stepZone(step) === 'layer' ||
  step.toolId === DENOISE_TOOL ||
  step.toolId === DEBLUR_TOOL;

/** The photo without its layers: what the picture had before them. Null when it has none on. */
function photoOnly(document: PhotoDocument): PhotoDocument | null {
  const layered = document.steps.some(
    (step) => step.enabled !== false && isLaid(step),
  );
  if (!layered) return null;
  return {
    ...document,
    steps: document.steps.map((step) =>
      isLaid(step) ? { ...step, enabled: false } : step,
    ),
  };
}

const hidden = (document: PhotoDocument, ids: Set<string>): PhotoDocument => ({
  ...document,
  steps: document.steps.map((step) =>
    ids.has(step.id) ? { ...step, enabled: false } : step,
  ),
});

export const createCheckProvider = (deps: CheckDeps): Provider => ({
  name: 'check',
  tools: [
    tool({
      name: 'check',
      title: 'Check by numbers',
      description:
        'The photo as it comes out (proposals too) by numbers: text past its box or cut, items over text, low contrast, items near/off edges, artboards, halos, seams, flattened texture (each an `area`); colors, tones, print dpi, gamut. By step id.',
      scope: 'read',
      readOnly: true,
      input: z.object({
        photoId: PhotoId,
        print: z
          .string()
          .nullable()
          .optional()
          .describe('Paper for print dpi: A4, 4x6, 20x30cm.'),
      }),
      run: async ({ photoId, print }, context) => {
        if (print && !paperSize(print)) {
          throw new Error(
            `Unknown paper "${print}". Use A6–A1, letter, legal, tabloid, 4x6, 5x7, 8x10, 11x14, or a size such as "20x30cm" or "8x10in".`,
          );
        }
        const { photo } = photoOf(deps, context, photoId);
        const { photos } = deps.photos(context);
        const { document } = photo;
        const look = (doc: PhotoDocument) =>
          deps.pixels(
            { photoId: photo.id, document: doc, longestSide: SIZE },
            context,
          );
        const whole = await look(document);
        const { frame } = whole;
        const items = placedItems(document, frame, pictureAspectIn(photos));
        const byId = new Map(items.map((item) => [item.step.id, item]));
        const named = (id: string) => {
          const item = byId.get(id);
          return item ? whatOf(item) : id;
        };
        // Halos, seams and flattened parts past the largest of each, counted.
        let moreAreas: Record<string, number> = {};
        const findings: JsonObject[] = layoutFindings(
          items.map(({ step, box, text }) => ({
            id: step.id,
            box,
            ...(text ? { text } : {}),
          })),
          frame,
          undefined,
          artboardsOf(document)?.boards,
        ).map((finding: LayoutFinding) =>
          'ids' in finding
            ? { ...finding, what: finding.ids.map(named) }
            : { ...finding, what: named(finding.id) },
        );

        // Text is read against what is under it: the picture without text.
        const texts = items.filter((item) => item.text);
        if (texts.length) {
          const under = await look(
            hidden(document, new Set(texts.map((item) => item.step.id))),
          );
          for (const item of texts) {
            const { props } = item.layer;
            const color = rgbOf(props.color);
            if (!color) continue;
            const ink = luminance(...color);
            // Text on a box of its own reads against the box.
            const own = rgbOf(props.background);
            const measured = own
              ? contrastRatio(ink, luminance(...own))
              : contrastUnder(
                  under,
                  turnedBounds(item.box, frame),
                  color,
                  // Only under its letters: their box, turned as drawn, or
                  // each letter on a path.
                  item.text?.cells ?? [
                    placementOutline(item.box, frame, 1).map(([x, y]) => [
                      x / frame.width,
                      y / frame.height,
                    ]),
                  ],
                )?.low;
            if (measured === undefined) continue;
            // An outline of another color keeps text apart from anything.
            const outline = rgbOf(props.outline);
            const low = Math.max(
              measured,
              outline ? contrastRatio(ink, luminance(...outline)) : 0,
            );
            const needs = textPx(item, frame) >= LARGE_PX ? LARGE : SMALL;
            if (low < needs) {
              findings.push({
                issue: 'contrast',
                id: item.step.id,
                what: whatOf(item),
                ratio: Math.round(low * 10) / 10,
                needs,
              });
            }
          }
        }
        // Halos, seams and flattened texture: against the photo before its layers.
        const before = photoOnly(document);
        if (before) {
          const quality = await qualityNow(
            document,
            before,
            (doc, longestSide, parts) =>
              deps.pixels(
                {
                  photoId: photo.id,
                  document: doc,
                  longestSide,
                  ...(parts ? { parts } : {}),
                },
                context,
              ),
          );
          const { halo, flattened, seam } = quality;
          moreAreas = quality.more;
          for (const { area, amount } of halo) {
            findings.push({ issue: 'halo', area: { ...area }, off: amount });
          }
          for (const { area, amount } of seam) {
            findings.push({ issue: 'seam', area: { ...area }, change: amount });
          }
          for (const { area, amount } of flattened) {
            findings.push({
              issue: 'flattened',
              area: { ...area },
              texture: amount,
            });
          }
        }
        return jsonResult({
          photoId: photo.id,
          size: { width: frame.width, height: frame.height },
          ...(print ? { print: printCheck(frame, print) } : {}),
          ...(photo.proposed ? { proposed: true } : {}),
          findings: worstFirst(findings).slice(0, MOST),
          ...(findings.length > MOST ? { more: findings.length - MOST } : {}),
          ...(Object.values(moreAreas).some(Boolean)
            ? {
                moreAreas: Object.fromEntries(
                  Object.entries(moreAreas).filter(([, n]) => n > 0),
                ),
              }
            : {}),
          colors: palette(whole),
          tone: { ...tone(whole) },
          ...lightest(whole),
          // Set up for print: how much will not print, and where.
          ...(document.layout?.color
            ? { gamut: gamutOf(whole, document.layout.color) }
            : {}),
        });
      },
    }),
    tool({
      name: 'measure',
      title: 'Measure',
      description:
        'The Ruler and Record Measurements, in the photo’s units (guides sets them): `line` from–to (0–1 of the picture) gives across, down, length and its angle counterclockwise; `selection` true gives the selection’s area, perimeter, circularity (1 a circle), bounds and gray values (mean, median, min, max; integrated density).',
      scope: 'read',
      readOnly: true,
      input: z.object({
        photoId: PhotoId,
        line: z
          .object({
            from: z.object({ x: Unit('Left'), y: Unit('Top') }),
            to: z.object({ x: Unit('Left'), y: Unit('Top') }),
          })
          .nullable(),
        selection: z.boolean().nullable(),
      }),
      run: async ({ photoId, line, selection }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        if (!line && !selection) {
          throw new Error('Say a `line`, or `selection: true`.');
        }
        const measured = selection
          ? await deps.measureSelection(context, photo.id)
          : null;
        if (selection && !measured) {
          throw new Error('Nothing is selected (select_area first).');
        }
        return jsonResult({
          photoId: photo.id,
          ...(line
            ? {
                line: measureLine(
                  photo.document,
                  line.from,
                  line.to,
                  photo.frame,
                ),
              }
            : {}),
          ...(measured ? { selection: measured as unknown as JsonObject } : {}),
        });
      },
    }),
    tool({
      name: 'sample',
      title: 'Sample colors',
      description:
        'Colors at points of the photo as it comes out (eyedropper, color samplers): hex, RGB, HSB, Lab, CMYK, and % of each spot ink’s plate, averaged over a square; and the histogram of a part or the whole: mean, median, std dev per channel, clipped shadows and highlights, 16 bins: the whole photo’s are the ones its histogram shows. A part, a proposal or a layer `upTo` is read from its file, so a JPEG’s may be a little off. At full size.',
      scope: 'read',
      readOnly: true,
      input: z.object({
        photoId: PhotoId,
        points: z
          .array(z.object({ x: Unit('Left'), y: Unit('Top') }))
          .min(1)
          .nullable()
          .describe('Points, 0–1 of the picture.'),
        size: z
          .number()
          .int()
          .min(1)
          .max(101)
          .nullable()
          .describe(
            'Sample size in pixels: 1 (point), or the average of a 3, 5, 11, 31, 51 or 101 square; null for 1.',
          ),
        region: z
          .object({
            x: Unit('Left'),
            y: Unit('Top'),
            width: Unit('Width'),
            height: Unit('Height'),
          })
          .nullable()
          .describe(
            'Histogram of this part (0–1); null: of the whole picture when no points are given, else none.',
          ),
        upTo: z
          .string()
          .nullable()
          .describe(
            'A stepId or groupId: sample that layer and what is below it; "source": the photo as opened; null for everything.',
          ),
        pinned: z
          .boolean()
          .nullish()
          .describe('True: the points color_samples has pinned, at its size.'),
        selected: z
          .boolean()
          .nullish()
          .describe('True: the histogram only where the selection is.'),
      }),
      run: async (input, context) => {
        const { photoId, region, upTo, pinned, selected } = input;
        const { photo } = photoOf(deps, context, photoId);
        const document = upTo
          ? drawnUpTo(photo.document, upTo)
          : photo.document;
        if (!document) {
          throw new Error(
            `There is no step or layer ${upTo} on this photo (get_photo shows ids).`,
          );
        }
        const { frame } = photo;
        // An odd square, so the point is in its middle.
        const samples = pinned ? samplesOf(photo.document) : null;
        const points = samples
          ? samples.points.map(({ x, y }) => ({
              x: x / frame.width,
              y: y / frame.height,
            }))
          : input.points;
        const side = (input.size ?? samples?.size ?? 1) | 1;
        const squares = (points ?? []).map((place) =>
          samplerAt(place, side, frame),
        );
        const area = region ?? (points?.length && !selected ? null : FULL);
        if (selected && (region || photo.proposed)) {
          throw new Error(
            'Only the whole picture as it is now is read within the selection: no region, no proposal.',
          );
        }
        // The whole of a picture the window has already is counted there.
        const drawn =
          area && isWhole(area) && !photo.proposed
            ? pictureUpTo(photo.document, upTo)
            : null;
        const counted = drawn
          ? await deps.levels(
              photo.id,
              drawn,
              HISTOGRAM_SIDE,
              selected ? { selected } : undefined,
            )
          : null;
        const parts: PixelPart[] = [
          ...squares.map(({ part }) => part),
          ...(area && !counted
            ? [{ area, longestSide: HISTOGRAM_SIDE, picked: true } as const]
            : []),
        ];
        const read = parts.length
          ? await deps.pixels(
              { photoId: photo.id, document, longestSide: 1, parts },
              context,
            )
          : null;
        const inks = squares.length
          ? await deps.inksIn(
              photo.id,
              document,
              squares.map(({ part }) => part.area),
            )
          : null;
        const got = read?.parts ?? [];
        const part = got[squares.length];
        const levels = counted?.levels ?? (part && countLevels(part.data));
        const histogram = levels && histogramOf(levels);
        const picture = counted?.frame ?? read?.frame ?? frame;
        return jsonResult({
          photoId: photo.id,
          size: { width: picture.width, height: picture.height },
          ...(photo.proposed ? { proposed: true } : {}),
          ...(squares.length
            ? {
                samples: squares.map(({ px }, i) => {
                  const color =
                    got[i] &&
                    averageColor(got[i], photo.document.layout?.color ?? {});
                  return {
                    at: { x: points?.[i].x ?? 0, y: points?.[i].y ?? 0 },
                    px,
                    ...(color ?? { clear: true }),
                    ...(inks ? { spot: inks[i] } : {}),
                  };
                }),
              }
            : {}),
          ...(area ? { histogram: histogram ?? { pixels: 0 } } : {}),
        });
      },
    }),
    tool({
      name: 'spots',
      title: 'Find spots',
      description:
        'Lightroom’s Visualize Spots: dust and specks in the even parts of the photo as it comes out (a sky, a wall, skin), the most standing out first: each one’s middle (0–1), its width (of the shorter side) and how far it stands out (lightness × 100). Fix each with retouch kind "spot": a stroke there a little wider than it.',
      scope: 'read',
      readOnly: true,
      input: z.object({
        photoId: PhotoId,
        sensitivity: z
          .number()
          .min(0)
          .max(100)
          .nullish()
          .describe('0–100: higher finds fainter ones; null for 50.'),
        most: z
          .number()
          .int()
          .min(1)
          .max(100)
          .nullish()
          .describe('At most this many; null for 20.'),
      }),
      run: async ({ photoId, sensitivity, most }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const picture = await deps.pixels(
          {
            photoId: photo.id,
            document: photo.document,
            longestSide: SPOTS_SIDE,
          },
          context,
        );
        const spots = findSpots(picture, {
          sensitivity: sensitivity ?? 50,
          most: most ?? 20,
        });
        return jsonResult({
          photoId: photo.id,
          ...(photo.proposed ? { proposed: true } : {}),
          spots: spots.map(({ x, y, size, contrast }) => ({
            at: { x, y },
            size,
            contrast,
          })),
        });
      },
    }),
  ],
});
