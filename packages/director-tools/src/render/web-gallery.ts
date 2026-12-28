// Lightroom's Web for an agent: open photos made into a site of plain
// files (a grid of thumbnails, a page a photo with its caption), handed
// back as one ZIP.

import { type ToolContext, tool } from '@photo/director-mcp';
import {
  normalizeWebGallerySettings,
  type WebGallerySettings,
} from '@photo/doc';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { photoOf } from '../document/target';

export type WebGalleryDeps = PhotoAccess & {
  /**
   * The photos as a web gallery with the settings: a ZIP, base64; with
   * `save`, also saved for the person.
   */
  galleryPhotos(
    context: ToolContext,
    photoIds: string[],
    settings: WebGallerySettings,
    save: boolean,
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    photos: number;
    files: number;
    /** Set when its pictures aren't quite as asked (a layer couldn't be drawn), and why. */
    smaller?: string;
  }>;
};

/** The largest file handed back in a result, in bytes. */
const MAX_GALLERY = 20 * 1024 * 1024;

const Settings = z
  .object({
    title: z.string(),
    description: z.string().describe('Under the title.'),
    grid: z
      .enum(['square', 'aspect'])
      .describe('square: thumbnails cut to squares; aspect: each its shape.'),
    columns: z.number().int().min(1),
    thumb: z
      .number()
      .int()
      .min(1)
      .describe('Long side, px; a smaller photo stays its size.'),
    large: z
      .number()
      .int()
      .min(1)
      .describe('Long side, px; a smaller photo stays its size.'),
    caption: z
      .string()
      .describe(
        'Under each large photo: {name} {n} {title} {caption} …; "" none.',
      ),
    background: z.string().describe('#rrggbb.'),
    text: z.string().describe('#rrggbb.'),
    font: z.enum(['sans', 'serif']),
    quality: z.number().int().min(1).max(100),
    language: z.enum(['en', 'ko']).describe('Of its own words.'),
    download: z.boolean().describe('A link under each photo to save it.'),
  })
  .partial()
  .describe('Leave out what stays as it is by default.');

export const webGalleryTools = (deps: WebGalleryDeps) => [
  tool({
    name: 'web_gallery',
    title: 'Web gallery',
    description:
      'Lightroom’s Web, to a file: open photos as a site of plain files (index.html, a grid of thumbnails; a page a photo with the one before and after, its caption; style.css, gallery.js; images/, thumbs/). One ZIP as an embedded resource, with how many photos.',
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
      const file = await deps.galleryPhotos(
        context,
        ids,
        normalizeWebGallerySettings(settings ?? {}),
        save === true,
      );
      if (file.bytes > MAX_GALLERY) {
        throw new Error(
          `The gallery is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Make its pictures smaller, or use save: true.`,
        );
      }
      return {
        content: [
          {
            type: 'resource',
            resource: {
              uri: `photo://gallery/${encodeURIComponent(file.name)}`,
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
              photos: file.photos,
              files: file.files,
              ...(file.smaller ? { smaller: file.smaller } : {}),
            }),
          },
        ],
      };
    },
  }),
];
