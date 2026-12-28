// A photo before and after its edits in one picture, for an agent: beside
// each other, one over the other, or parted by a line, a file a photo.

import { type ToolContext, tool } from '@photo/director-mcp';
import { type BeforeAfterSettings, normalizeBeforeAfter } from '@photo/doc';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { photoOf } from '../document/target';
import { typeStyle } from './type-style';

export type BeforeAfterDeps = PhotoAccess & {
  /**
   * Each photo before and after in one picture: the picture, or a ZIP of
   * several, base64; with `save`, also saved for the person.
   */
  beforeAfterPhotos(
    context: ToolContext,
    photoIds: string[],
    settings: BeforeAfterSettings,
    save: boolean,
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    photos: number;
    /** Set when the pictures aren't quite as asked, and why. */
    smaller?: string;
  }>;
};

/** The largest file handed back in a result, in bytes. */
const MAX_BEFORE_AFTER = 20 * 1024 * 1024;

const Settings = z
  .object({
    layout: z
      .enum(['side', 'stack', 'split'])
      .describe('split: one picture, its left before, its right after.'),
    gap: z
      .number()
      .min(0)
      .max(50)
      .describe('Between them, or the line: % of a picture’s shorter side.'),
    margin: z.number().min(0).max(50).describe('Round both, the same %.'),
    background: z.string().describe('#rrggbb; the line’s too.'),
    at: z.number().min(0).max(100).describe('split: the line, % from left.'),
    labels: z
      .object({
        before: z.string(),
        after: z.string(),
        size: z
          .number()
          .min(0.5)
          .max(50)
          .describe('% of a picture’s shorter side.'),
        color: z.string().describe('#rrggbb.'),
        ...typeStyle,
      })
      .partial()
      .nullable()
      .describe('The words on them; null: none.'),
    long: z
      .number()
      .int()
      .min(0)
      .describe('Long side of the whole, px; 0: the photo as large as it is.'),
    sharpen: z.enum(['none', 'screen']),
    format: z.enum(['jpeg', 'png']),
    quality: z.number().int().min(1).max(100),
  })
  .partial()
  .describe('Leave out what stays as it is by default.');

export const beforeAfterTools = (deps: BeforeAfterDeps) => [
  tool({
    name: 'before_after',
    title: 'Before and after',
    description:
      'A photo as it was opened and as it is now in one picture, on the canvas as it is cropped and turned now: beside each other, stacked, or split by a line, with words on each. A JPEG or PNG (a ZIP for several photos) as an embedded resource.',
    scope: 'render',
    readOnly: true,
    input: z
      .object({
        photoIds: z
          .array(z.string())
          .min(1)
          .nullable()
          .describe('The open photos; null: every open photo.'),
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
      const { sharpen, ...given } = settings ?? {};
      const file = await deps.beforeAfterPhotos(
        context,
        ids,
        normalizeBeforeAfter({
          ...given,
          ...(sharpen ? { sharpen: { for: sharpen } } : {}),
        }),
        save === true,
      );
      if (file.bytes > MAX_BEFORE_AFTER) {
        throw new Error(
          `It is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Make it smaller (long), or use save: true.`,
        );
      }
      return {
        content: [
          {
            type: 'resource',
            resource: {
              uri: `photo://before-after/${encodeURIComponent(file.name)}`,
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
              ...(file.smaller ? { smaller: file.smaller } : {}),
            }),
          },
        ],
      };
    },
  }),
];
