// A design's pages (Illustrator's artboards) as a tool: reading them,
// adding one beside the others (the canvas grows, what is on it stays),
// removing, renaming, moving and resizing one; and the canvas's size
// (Photoshop's Canvas size), what is on it kept in place, or grown round
// every layer (Reveal All); a page fitted to its art; pages moved, copied
// and laid out with what is on them. N pages at once
// come with new_canvas's `pages`. Edits go to the window as every other
// edit does.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import {
  ARTBOARD_GAP,
  addArtboard,
  artboardIndex,
  artboardsOf,
  copyArtboards,
  editArtboard,
  expandCanvas,
  fitArtboard,
  heldArtboards,
  layOutArtboards,
  moveArtboards,
  type PhotoDocument,
  removeArtboard,
  resizeCanvas,
  revealAll,
  withArtScaled,
} from '@photo/doc';
import { ANCHOR_OPTIONS, type Artboard, MAX_CANVAS } from '@photo/engine';
import { z } from 'zod';

import type { Editing } from './deps';
import { pagesOf } from './describe';
import { editHelpers } from './hand-over';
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

export function artboardTools(deps: Editing): Tool[] {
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
            .nullable()
            .describe(
              'fit: layer ids to fit round; null for what is drawn on the page.',
            ),
          scaleArt: z
            .boolean()
            .optional()
            .describe(
              'change: what is on the page is as much larger as it becomes, lines and text too, never stretched.',
            ),
        })
        .describe('Which photo, and what to do with its pages.'),
      run: async (
        { photoId, action, which, name, rect, gap, art, scaleArt },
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
                    : scaleArt
                      ? withArtScaled(document, frame, (now) =>
                          editArtboard(now, which, change),
                        )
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
      name: 'arrange_artboards',
      title: 'Arrange artboards',
      description:
        'Moves a design’s pages with what is on them (hidden and locked layers too), copies them with it, or lays them all out in rows. The canvas grows to hold them, what is on it kept in place. "move": `which` pages by `by` pixels; "copy": the same, leaving them where they are (`by` null: past the right of all pages); "rows": every page in its order, `columns` a row and `gap` pixels apart. What lies across several pages stays. Returns the pages.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z.enum(['move', 'copy', 'rows']).describe('What to do.'),
          which: z
            .array(z.union([z.string().min(1), z.number().int().min(0)]))
            .nullable()
            .describe(
              'move, copy: the pages, by name or place from 0; null for all.',
            ),
          by: z
            .array(z.number())
            .length(2)
            .nullable()
            .describe('move, copy: [right, down] in pixels.'),
          columns: z
            .number()
            .int()
            .min(1)
            .nullable()
            .describe('rows: pages in a row; null for about as many as rows.'),
          gap: z
            .number()
            .int()
            .min(0)
            .max(2000)
            .nullable()
            .describe(
              `rows, copy: pixels between pages; null for ${ARTBOARD_GAP}.`,
            ),
          art: z
            .boolean()
            .nullable()
            .describe('false: the pages alone, what is on them stays.'),
        })
        .describe('Which photo, and where its pages go.'),
      run: async (
        { photoId, action, which, by, columns, gap, art },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const { frame } = photo;
        const how = { art: art ?? true };
        const space = gap ?? ARTBOARD_GAP;
        return edit(
          context,
          photo.id,
          (document) =>
            heldArtboards<unknown>(document, frame, (now) => {
              const boards = artboardsOf(now)?.boards ?? [];
              if (action === 'rows') {
                return layOutArtboards(now, frame, {
                  ...how,
                  columns: columns ?? Math.ceil(Math.sqrt(boards.length)),
                  gap: space,
                });
              }
              const picked = (which ?? boards.map((_, i) => i)).map((each) => {
                const at = artboardIndex(boards, each);
                if (at < 0) throw new Error(`There is no page ${each}.`);
                return at;
              });
              if (!picked.length) return null;
              if (action === 'move') {
                if (!by) throw new Error('move needs by, [right, down].');
                const [x, y] = by;
                return moveArtboards(now, frame, picked, { x, y }, how);
              }
              const left = Math.min(...picked.map((i) => boards[i].x));
              const right = Math.max(...boards.map((b) => b.x + b.width));
              const [x, y] = by ?? [right + space - left, 0];
              return copyArtboards(now, frame, picked, { x, y }, how);
            }),
          (after) => pagesOf(after, frame),
          {
            unchanged:
              'Nothing changed: no pages, or they already are that way.',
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
            .enum(['texture', 'model'])
            .nullable()
            .describe(
              'Fill the new space from the picture (Content-Aware Crop; "model" is the erase model, as Generative Expand) on a content-aware fill layer; null for color.',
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
          (after, made) => ({
            ...pagesOf(after, frame),
            // Past a canvas's largest, said: never smaller in silence.
            ...(made.result?.asked
              ? {
                  smaller: `Asked ${made.result.asked.width} × ${made.result.asked.height} px: the canvas is ${made.result.width} × ${made.result.height} px, as large as one is yet.`,
                }
              : {}),
          }),
          {
            unchanged:
              'Nothing changed: the canvas already is that size, or holds every layer.',
          },
        );
      },
    }),
  ];
}
