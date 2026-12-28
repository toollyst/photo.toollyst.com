// Lightroom's Book for an agent: open photos laid out on a book's pages (a
// cover, page layouts in turn, captions, page numbers), handed back as one
// PDF or the pages as JPEG files.

import { type ToolContext, tool } from '@photo/director-mcp';
import {
  BOOK_LAYOUTS,
  BOOK_SIZES,
  type BookSettings,
  LEAST_TYPE_SIZE,
  normalizeBookSettings,
} from '@photo/doc';
import { z } from 'zod';
import type { PhotoAccess } from '../document/deps';
import { photoOf } from '../document/target';
import { typeStyle } from './type-style';

export type BookDeps = PhotoAccess & {
  /**
   * The photos as a book with the settings: a PDF, a JPEG, or a ZIP of
   * pages, base64; with `save`, also saved for the person.
   */
  bookPhotos(
    context: ToolContext,
    photoIds: string[],
    settings: BookSettings,
    save: boolean,
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    pages: number;
    /** Set when the file came out smaller than asked, and why. */
    smaller?: string;
  }>;
};

/** The largest file handed back in a result, in bytes. */
const MAX_BOOK = 20 * 1024 * 1024;

const SIZES = Object.keys(BOOK_SIZES) as [string, ...string[]];
const LAYOUTS = BOOK_LAYOUTS.map((layout) => layout.name) as [
  string,
  ...string[],
];

const Settings = z
  .object({
    size: z
      .union([
        z.enum(SIZES),
        z.object({
          width: z.number().positive(),
          height: z.number().positive(),
          unit: z.enum(['in', 'cm', 'mm']),
        }),
      ])
      .nullable()
      .describe('Blurb’s size, or the page; null: standard-landscape.'),
    ppi: z.number().int().min(36).max(1200).nullable(),
    margin: z
      .number()
      .min(0)
      .max(10)
      .nullable()
      .describe('All round, in the page’s unit.'),
    binding: z
      .number()
      .min(0)
      .nullable()
      .describe('More margin where the pages are bound, the same unit.'),
    bleed: z
      .number()
      .min(0)
      .nullable()
      .describe(
        'Paper past the edges, cut off once printed: the file’s pages are that much larger, with a TrimBox.',
      ),
    background: z.string().nullable().describe('#rrggbb.'),
    fit: z.enum(['fit', 'fill']).nullable(),
    layouts: z
      .array(z.enum(LAYOUTS))
      .min(1)
      .nullable()
      .describe('Page layouts the pages take in turn.'),
    chosen: z
      .record(z.string(), z.enum(LAYOUTS))
      .nullable()
      .describe(
        'The layout of one page by its place after the cover, from "0" (a spread is one place), in place of its turn’s.',
      ),
    cover: z
      .object({
        title: z.string().describe('Words, or a template: {name} {date} …'),
        color: z.string().nullable().describe('#rrggbb; null: white.'),
        ...typeStyle,
        size: z
          .number()
          .min(LEAST_TYPE_SIZE)
          .nullable()
          .optional()
          .describe('Points; null: a tenth of the page.'),
        at: z
          .number()
          .min(0)
          .max(1)
          .nullable()
          .optional()
          .describe('The top of its line, of the page’s height; null: 0.62.'),
        align: z.enum(['left', 'center', 'right']).nullable().optional(),
      })
      .nullable()
      .optional()
      .describe(
        'A cover: the first photo out to the edges, the title over it (more words: texts on page 0); null: none.',
      ),
    caption: z
      .object({
        text: z.string().describe('A template: {name} {n} {title} {caption} …'),
        size: z.number().min(LEAST_TYPE_SIZE).nullable().describe('Points.'),
        color: z.string().nullable(),
        ...typeStyle,
      })
      .nullable()
      .optional()
      .describe('Under each photo; null: none.'),
    pageNumbers: z.boolean().nullable(),
    texts: z
      .array(
        z.object({
          page: z
            .number()
            .int()
            .min(0)
            .describe('After the cover, from 1; 0: the cover.'),
          text: z.string().describe('Words, or a template.'),
          position: z.enum(['top', 'middle', 'bottom']).nullable(),
          align: z.enum(['left', 'center', 'right']).nullable(),
          size: z.number().min(LEAST_TYPE_SIZE).nullable().describe('Points.'),
          color: z.string().nullable(),
          ...typeStyle,
        }),
      )
      .nullable()
      .describe('Words on pages (page text).'),
    backdrop: z
      .object({
        photo: z.string().describe('An open photo’s id.'),
        opacity: z.number().min(0).max(100).nullable(),
      })
      .nullable()
      .optional()
      .describe(
        'Background Graphic: a photo faded behind every page but the cover; null: none.',
      ),
    format: z.enum(['pdf', 'jpeg']).nullable(),
    coverApart: z
      .boolean()
      .nullable()
      .describe('A PDF’s cover in its own file (a ZIP of the two).'),
    quality: z.number().int().min(1).max(100).nullable(),
  })
  .partial()
  .describe('Leave out or null what stays as it is by default.');

export const bookTools = (deps: BookDeps) => [
  tool({
    name: 'book_photos',
    title: 'Book',
    description: `Lightroom’s Book, to a file: open photos laid out on a book’s pages (${SIZES.join(', ')}, or a page of its own): a cover with a title, page layouts in turn (${LAYOUTS.join(', ')}; spread: one photo across two facing pages), captions, words on pages, a faded photo behind them, page numbers. One PDF (or JPEG pages) as an embedded resource, with how many pages.`,
    scope: 'render',
    readOnly: true,
    input: z
      .object({
        photoIds: z
          .array(z.string())
          .min(1)
          .nullable()
          .describe('The open photos, in order; null: every open photo.'),
        settings: Settings.nullable(),
        save: z
          .boolean()
          .nullable()
          .describe(
            'true: also saved for the person. In run, the only way to the file.',
          ),
      })
      .describe('Which photos, and how.'),
    run: async ({ photoIds, settings, save }, context) => {
      const ids =
        photoIds ?? deps.photos(context).photos.map((photo) => photo.id);
      for (const id of ids) photoOf(deps, context, id);
      const given = Object.fromEntries(
        Object.entries(settings ?? {}).filter(([, value]) => value != null),
      ) as Record<string, unknown>;
      if (settings?.cover === null) given.cover = null;
      if (settings?.caption === null) given.caption = null;
      if (settings?.backdrop === null) given.backdrop = null;
      if (settings?.backdrop) photoOf(deps, context, settings.backdrop.photo);
      if (settings?.texts) {
        given.texts = settings.texts.map((text) =>
          Object.fromEntries(
            Object.entries(text).filter(([, value]) => value != null),
          ),
        );
      }
      const file = await deps.bookPhotos(
        context,
        ids,
        normalizeBookSettings(given),
        save === true,
      );
      if (file.bytes > MAX_BOOK) {
        throw new Error(
          `The book is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Make it at a lower resolution, or use save: true.`,
        );
      }
      return {
        content: [
          {
            type: 'resource',
            resource: {
              uri: `photo://book/${encodeURIComponent(file.name)}`,
              mimeType: file.mimeType,
              blob: file.data,
            },
          },
          {
            type: 'text',
            text: JSON.stringify({
              name: file.name,
              mimeType: file.mimeType,
              bytes: file.bytes,
              pages: file.pages,
              ...(file.smaller ? { smaller: file.smaller } : {}),
            }),
          },
        ],
      };
    },
  }),
];
