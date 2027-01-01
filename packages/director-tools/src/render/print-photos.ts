// Lightroom's Print for an agent: open photos laid out on pages (a grid,
// a picture package, cells of its own) from a template changed by
// settings, handed back as one PDF or the pages as JPEG files.

import { type ToolContext, tool } from '@photo/director-mcp';
import {
  DEFAULT_PRINT,
  LEAST_TYPE_SIZE,
  normalizePrintSettings,
  PRINT_TEMPLATES,
  type PrintSettings,
} from '@photo/doc';
import { ANCHOR_OPTIONS } from '@photo/engine';
import { z } from 'zod';
import type { PhotoAccess } from '../document/deps';
import { photoOf } from '../document/target';
import { typeStyle } from './type-style';

export type PrintDeps = PhotoAccess & {
  /**
   * The photos printed with the settings: a PDF, a JPEG, or a ZIP of
   * pages, base64; with `save`, also saved for the person.
   */
  printPhotos(
    context: ToolContext,
    photoIds: string[],
    settings: PrintSettings,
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
const MAX_PRINT = 20 * 1024 * 1024;

const Words = z
  .object({
    text: z
      .string()
      .describe(
        'Words, or a template: {name} {n} {title} {caption} {date} {taken} {camera}',
      ),
    size: z
      .number()
      .min(LEAST_TYPE_SIZE)
      .nullable()
      .describe('Points; null: 9.'),
    color: z.string().nullable().describe('#rrggbb; null: black.'),
    ...typeStyle,
  })
  .nullable();

const Settings = z
  .object({
    page: z
      .object({
        width: z.number().positive(),
        height: z.number().positive(),
        unit: z.enum(['in', 'cm', 'mm']),
      })
      .nullable()
      .describe('The paper.'),
    ppi: z
      .number()
      .int()
      .min(36)
      .max(1200)
      .nullable()
      .describe('Print resolution.'),
    margins: z
      .object({
        top: z.number().min(0),
        right: z.number().min(0),
        bottom: z.number().min(0),
        left: z.number().min(0),
      })
      .nullable()
      .describe('In the page’s unit.'),
    layout: z
      .enum(['grid', 'all', 'cells', 'tiles'])
      .nullable()
      .describe(
        'grid: rows × columns; all: every photo on one page, as large as they can be (a contact sheet); cells: the cells given; tiles: each photo across sheets to be put together (`tiles`; guides say where to cut, pageNumbers which is which).',
      ),
    tiles: z
      .object({
        width: z.number().positive().describe('Of the photo, put together.'),
        overlap: z.number().min(0),
      })
      .nullish()
      .describe('In the page’s unit.'),
    rows: z.number().int().min(1).nullable(),
    columns: z.number().int().min(1).nullable(),
    spacing: z
      .object({ x: z.number().min(0), y: z.number().min(0) })
      .nullable()
      .describe('Between grid cells, in the page’s unit.'),
    cells: z
      .array(
        z.object({
          x: z.number().min(0),
          y: z.number().min(0),
          width: z.number().positive(),
          height: z.number().positive(),
        }),
      )
      .nullable()
      .describe(
        'cells: each from the top-left inside the margins, in the page’s unit.',
      ),
    repeat: z
      .boolean()
      .nullable()
      .describe('One photo in every cell, a page each (Picture Package).'),
    fit: z.enum(['fit', 'fill']).nullable().describe('fill: Zoom to Fill.'),
    rotate: z.boolean().nullable().describe('Rotate to Fit.'),
    border: z
      .object({ width: z.number().min(0.1).max(72), color: z.string() })
      .nullable()
      .optional()
      .describe(
        'A line round each photo, in points; null keeps the template’s.',
      ),
    noBorder: z.boolean().nullable().optional().describe('true: no border.'),
    background: z.string().nullable().describe('Page color, #rrggbb.'),
    caption: Words.optional().describe('Under each photo (Photo Info).'),
    plate: z
      .object({
        text: z.string().describe('Words, or a template as captions have.'),
        size: z.number().min(LEAST_TYPE_SIZE).nullable().describe('Points.'),
        color: z.string().nullable().describe('#rrggbb.'),
        ...typeStyle,
        anchor: z
          .enum(
            ANCHOR_OPTIONS.map((option) => option.value) as [
              string,
              ...string[],
            ],
          )
          .nullable()
          .describe('Where inside the margins; null: bottom.'),
      })
      .nullable()
      .optional()
      .describe('On every page (Identity Plate).'),
    pageNumbers: z.boolean().nullable(),
    guides: z
      .enum(['none', 'lines', 'marks'])
      .nullable()
      .describe('Cut guides.'),
    sharpen: z
      .enum(['none', 'matte', 'glossy'])
      .nullable()
      .describe('Print sharpening for the paper.'),
    sharpenAmount: z.enum(['low', 'standard', 'high']).nullable(),
    adjust: z
      .object({
        brightness: z.number().min(-100).max(100).optional(),
        contrast: z.number().min(-100).max(100).optional(),
      })
      .nullable()
      .describe('Print Adjustment: the photos alone, for the print.'),
    format: z
      .enum(['pdf', 'jpeg'])
      .nullable()
      .describe('One PDF, or a JPEG a page.'),
    quality: z.number().int().min(1).max(100).nullable(),
  })
  .partial()
  .describe('Changes to the template; leave out or null what stays.');

type SettingsInput = z.infer<typeof Settings>;

/** The template by name (ignoring case); throws with the names there are. */
function templateOf(name: string | null): PrintSettings {
  if (!name) return DEFAULT_PRINT;
  const found = PRINT_TEMPLATES.find(
    (each) => each.name.toLowerCase() === name.trim().toLowerCase(),
  );
  if (!found) {
    throw new Error(
      `There is no print template "${name}". There are: ${PRINT_TEMPLATES.map((each) => each.name).join(', ')}.`,
    );
  }
  return found.settings;
}

/** Settings from a template and an agent's changes (null fields left as they are). */
function settingsFrom(base: PrintSettings, input: SettingsInput | null) {
  if (!input) return base;
  const given = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value != null),
  ) as Record<string, unknown> & SettingsInput;
  const { sharpen, sharpenAmount, noBorder, ...rest } = given;
  return normalizePrintSettings(
    {
      ...rest,
      sharpen: {
        for: sharpen ?? base.sharpen.for,
        amount: sharpenAmount ?? base.sharpen.amount,
      },
      ...(noBorder ? { border: null } : {}),
      ...(input.caption === null ? { caption: null } : {}),
      ...(input.plate === null ? { plate: null } : {}),
    },
    base,
  );
}

export const printTools = (deps: PrintDeps) => [
  tool({
    name: 'print_photos',
    title: 'Print photos',
    description: `Lightroom’s Print, to a file: open photos laid out on pages, from a template (${PRINT_TEMPLATES.map((each) => each.name).join(', ')}; default one photo a letter page) changed by settings: paper, margins, a grid or cells, Zoom to Fill, Rotate to Fit, border, captions, identity plate, page numbers, cut guides, print sharpening and adjustment. One PDF (or JPEG pages) as an embedded resource, with how many pages.`,
    scope: 'render',
    readOnly: true,
    input: z
      .object({
        photoIds: z
          .array(z.string())
          .min(1)
          .nullable()
          .describe('The open photos, in order; null: every open photo.'),
        template: z.string().nullable().describe('A template’s name, or null.'),
        settings: Settings.nullable(),
        save: z
          .boolean()
          .nullable()
          .describe(
            'true: also saved for the person. In run, the only way to the file.',
          ),
      })
      .describe('Which photos, and how.'),
    run: async ({ photoIds, template, settings, save }, context) => {
      const ids =
        photoIds ?? deps.photos(context).photos.map((photo) => photo.id);
      for (const id of ids) photoOf(deps, context, id);
      const made = settingsFrom(templateOf(template), settings);
      const file = await deps.printPhotos(context, ids, made, save === true);
      if (file.bytes > MAX_PRINT) {
        throw new Error(
          `The print is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Print fewer pages, or at a lower resolution, with save: true.`,
        );
      }
      return {
        content: [
          {
            type: 'resource',
            resource: {
              uri: `photo://print/${encodeURIComponent(file.name)}`,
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
