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
  type LayoutFinding,
  layoutFindings,
  type PhotoDocument,
  type PlacedItem,
  placedItems,
  turnedBounds,
} from '@photo/doc';
import { plainText, type Size, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { PhotoId, photoOf, pictureAspectIn } from '../document/target';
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
import { paperSize, printCheck } from './print';

/** A small render to measure, and the size of the picture it stands for. */
export type PhotoPixels = Pixels & {
  /** The whole picture as it comes out, in pixels. */
  frame: Size;
};

export type CheckDeps = PhotoAccess & {
  /**
   * Renders a document with the window's render worker and gives its
   * pixels, the longer side at most `longestSide`.
   */
  pixels(
    request: { photoId: string; document: PhotoDocument; longestSide: number },
    context: ToolContext,
  ): Promise<PhotoPixels>;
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
  'broken-word',
  'contrast',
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
  if (props.position === 'free' && props.fit !== 'wrap') {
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
        'The photo as it comes out (proposals too), by numbers, not an image: text past its box or cut, items over text, low text contrast, items near/off an edge or artboard; main colors, tones; print dpi. Findings by step id.',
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
              : contrastUnder(under, turnedBounds(item.box, frame), color)?.low;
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
        return jsonResult({
          photoId: photo.id,
          size: { width: frame.width, height: frame.height },
          ...(print ? { print: printCheck(frame, print) } : {}),
          ...(photo.proposed ? { proposed: true } : {}),
          findings: worstFirst(findings).slice(0, MOST),
          ...(findings.length > MOST ? { more: findings.length - MOST } : {}),
          colors: palette(whole),
          tone: { ...tone(whole) },
          ...lightest(whole),
        });
      },
    }),
  ],
});
