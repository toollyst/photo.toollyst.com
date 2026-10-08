// A design's pages (Illustrator's artboards) as a tool: reading them,
// adding one beside the others (the canvas grows, what is on it stays),
// removing, renaming, moving and resizing one. N pages at once come with
// new_canvas's `pages`. Edits go to the window as every other edit does.

import { jsonResult, type Tool, tool } from '@photo/director';
import { type Artboard, MAX_ARTBOARD_NAME } from '@photo/engine';
import {
  ARTBOARD_GAP,
  addArtboard,
  editArtboard,
  type PhotoDocument,
  removeArtboard,
} from '@photo/engine-director';
import { z } from 'zod';

import type { Editing } from './deps';
import { pagesOf } from './describe';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

/** A page's rect, as a change gives it: what is there is set, the rest kept. */
function rectOf(action: string, rect: number[] | null): Partial<Artboard> {
  if (!rect) return {};
  if (action === 'add') {
    if (rect.length !== 2)
      throw new Error('add takes rect as [width, height].');
    return { width: rect[0], height: rect[1] };
  }
  if (rect.length !== 4) {
    throw new Error('change takes rect as [x, y, width, height].');
  }
  const [x, y, width, height] = rect;
  return { x, y, width, height };
}

export function artboardTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'artboards',
      title: 'Artboards',
      description:
        'A design’s pages, as Illustrator’s artboards: named rects in pixels of the canvas. export then gives an image per page (a ZIP), a PDF page per page, or an SVG per page. "list"; "add" puts a page beside the others (the last one’s size unless given), growing the canvas with everything kept in place (the canvas as it is becomes the first page); "remove"; "change" renames, moves or resizes one. For N pages at once, new_canvas’s pages. Returns the pages, each with its box in 0–1 of the canvas for placing layers.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum(['list', 'add', 'remove', 'change'])
            .describe('What to do.'),
          which: z
            .union([z.string().min(1), z.number().int().min(0)])
            .nullable()
            .describe('remove, change: which page, by name or place from 0.'),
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
        })
        .describe('Which photo, and what to do with its pages.'),
      run: async ({ photoId, action, which, name, rect, gap }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const frame = photo.frame;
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
                  : editArtboard(document, which, change),
          pages,
          {
            unchanged:
              'Nothing changed: no such page, or it already is that way. list shows the pages.',
          },
        );
      },
    }),
  ];
}
