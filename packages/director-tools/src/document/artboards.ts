// A design's pages (Illustrator's artboards) as a tool: reading them,
// adding one beside the others (the canvas grows, what is on it stays),
// removing, renaming, moving and resizing one; and the canvas's size
// (Photoshop's Canvas size), what is on it kept in place, or grown round
// every layer (Reveal All); a page fitted to its art. N pages at once
// come with new_canvas's `pages`. Edits go to the window as every other
// edit does.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import {
  ARTBOARD_GAP,
  addArtboard,
  editArtboard,
  expandCanvas,
  fitArtboard,
  generativeExpandFlow,
  type PhotoDocument,
  removeArtboard,
  resizeCanvas,
  revealAll,
} from '@photo/doc';
import {
  ANCHOR_OPTIONS,
  type Artboard,
  MAX_ARTBOARD_NAME,
  MAX_CANVAS,
} from '@photo/engine';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { pagesOf } from './describe';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

/** A page's rect, as a change gives it: what is there is set, the rest kept. */
function rectOf(action: string, rect: number[] | null): Partial<Artboard> {
  if (!rect) return {};
  if (action === 'add') {
    if (rect.length !== 2) {
      throw new Error('add takes rect as [width, height].');
    }
    return { width: rect[0], height: rect[1] };
  }
  if (rect.length !== 4) {
    throw new Error('change takes rect as [x, y, width, height].');
  }
  const [x, y, width, height] = rect;
  return { x, y, width, height };
}

const Color = z
  .union([z.string().regex(/^#[0-9a-fA-F]{6}$/), z.literal('transparent')])
  .nullable();

const anchors = ANCHOR_OPTIONS.map((option) => option.value) as [
  (typeof ANCHOR_OPTIONS)[number]['value'],
  ...(typeof ANCHOR_OPTIONS)[number]['value'][],
];

export function artboardTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'artboards',
      title: 'Artboards',
      description:
        'A design’s pages, as Illustrator’s artboards: named rects in pixels of the canvas. export then gives an image per page (a ZIP), a PDF page per page, or an SVG per page. "list"; "add" puts a page beside the others (the last one’s size unless given), growing the canvas with everything kept in place (the canvas as it is becomes the first page); "remove"; "change" renames, moves or resizes one; "fit" fits one round the art on it, or round `art` (Fit to Artwork Bounds, Fit to Selected Art). For N pages at once, new_canvas’s pages. Returns the pages, each with its box in 0–1 of the canvas for placing layers.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum(['list', 'add', 'remove', 'change', 'fit'])
            .describe('What to do.'),
          which: z
            .union([z.string().min(1), z.number().int().min(0)])
            .nullable()
            .describe(
              'remove, change, fit: which page, by name or place from 0.',
            ),
          name: z
            .string()
            .min(1)
            .max(MAX_ARTBOARD_NAME)
            .nullable()
            .describe('add, change: its name; null for "Artboard N" or as is.'),
          rect: z
            .array(z.number().int())
            .min(2)
            .max(4)
            .nullable()
            .describe(
              'In pixels. add: [width, height], null for the last page’s size; change: [x, y, width, height], null to keep.',
            ),
          gap: z
            .number()
            .int()
            .min(0)
            .max(2000)
            .nullable()
            .describe(
              `add: pixels from the other pages; null for ${ARTBOARD_GAP}.`,
            ),
          art: z
            .array(z.string())
            .max(200)
            .nullable()
            .describe(
              'fit: layer ids to fit round; null for what is drawn on the page.',
            ),
        })
        .describe('Which photo, and what to do with its pages.'),
      run: async (
        { photoId, action, which, name, rect, gap, art },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const { frame } = photo;
        const pages = (after: PhotoDocument) => pagesOf(after, frame);
        if (action === 'list') {
          return jsonResult({ photoId: photo.id, ...pages(photo.document) });
        }
        const change = {
          ...rectOf(action, rect),
          ...(name ? { name } : {}),
        };
        if (action !== 'add' && which === null) {
          throw new Error(`${action} needs which page, by name or place.`);
        }
        return edit(
          context,
          photo.id,
          (document) =>
            action === 'add'
              ? addArtboard(document, frame, {
                  ...change,
                  ...(gap === null ? {} : { gap }),
                })
              : which === null
                ? null
                : action === 'remove'
                  ? removeArtboard(document, which)
                  : action === 'fit'
                    ? fitArtboard(document, frame, which, art ?? undefined)
                    : editArtboard(document, which, change),
          pages,
          {
            unchanged:
              'Nothing changed: no such page, or it already is that way. list shows the pages.',
          },
        );
      },
    }),
    tool({
      name: 'canvas_size',
      title: 'Canvas size',
      description:
        'Makes the canvas larger or smaller without scaling anything, as Photoshop’s Canvas Size: the picture stays at the anchor, layers and artboards keep their pixels, new space takes a color or stays clear. `reveal` grows it round every layer that reaches past it instead (Reveal All). Returns the canvas and its pages.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          width: z
            .number()
            .int()
            .min(1)
            .max(MAX_CANVAS)
            .nullable()
            .describe('In pixels; null with reveal.'),
          height: z
            .number()
            .int()
            .min(1)
            .max(MAX_CANVAS)
            .nullable()
            .describe('In pixels; null with reveal.'),
          reveal: z
            .boolean()
            .nullable()
            .describe('Grow round every layer (Reveal All), new space clear.'),
          anchor: z
            .enum(anchors)
            .nullable()
            .describe('Where the picture stays; null for "center".'),
          color: Color.describe(
            'The new space: #rrggbb or "transparent"; null for white, or as the last canvas size had it.',
          ),
          fill: z
            .enum(['texture', 'model', 'generate'])
            .nullable()
            .describe(
              'Fill the new space from the picture (Content-Aware Crop; "model" is the erase model) on a content-aware fill layer; "generate" is Generative Expand, made by the device\'s generate model (desktop app) as a Generated layer on top (retouch generate with its stepId and a prompt makes more); null for color.',
            ),
        })
        .describe('Which photo, and the canvas’s new size.'),
      run: async (
        { photoId, width, height, anchor, color, fill, reveal },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const { frame } = photo;
        if (!reveal && (width === null || height === null)) {
          throw new Error('canvas_size needs width and height, or reveal.');
        }
        if (fill === 'generate') {
          if (reveal || width === null || height === null) {
            throw new Error('fill "generate" needs width and height.');
          }
          const ready = preparedOr(
            await generativeExpandFlow(
              photo.document,
              {
                prompt: '',
                seed: Math.floor(Math.random() * 2 ** 31),
                width,
                height,
                ...(anchor ? { anchor } : {}),
              },
              deps.ports(context, photo.id),
            ),
            ({ problem }) =>
              problem === 'no-generator'
                ? 'Generating runs in the desktop app only.'
                : problem === 'no-model'
                  ? 'The generate model is not on this device: manage_model download "generate" (about 5 GB) first.'
                  : 'Nothing to make: the canvas does not grow.',
          );
          return edit(context, photo.id, ready.make, (after, made) => ({
            stepId: made.result,
            ...pagesOf(after, frame),
          }));
        }
        return edit(
          context,
          photo.id,
          (document, others) =>
            reveal || width === null || height === null
              ? revealAll(document, frame, color ?? undefined)
              : fill
                ? expandCanvas(
                    document,
                    frame,
                    { width, height, ...(anchor ? { anchor } : {}), fill },
                    others,
                  )
                : resizeCanvas(document, frame, {
                    width,
                    height,
                    ...(anchor ? { anchor } : {}),
                    ...(color ? { color } : {}),
                  }),
          (after) => pagesOf(after, frame),
          {
            unchanged:
              'Nothing changed: the canvas already is that size, or holds every layer.',
          },
        );
      },
    }),
  ];
}
