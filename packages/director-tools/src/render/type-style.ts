// How words on pages, slides and covers are set (Lightroom's text style),
// for the print, book and slideshow tools alike: as a text layer takes it.

import { LEAST_TRACKING, MOST_TRACKING } from '@photo/doc';
import { z } from 'zod';

export const typeStyle = {
  font: z
    .string()
    .max(200)
    .nullable()
    .optional()
    .describe(
      'As a text layer’s: sans, serif, g:<Google family>…; null: sans.',
    ),
  weight: z.number().int().min(100).max(900).nullable().optional(),
  italic: z.boolean().nullable().optional(),
  tracking: z
    .number()
    .min(LEAST_TRACKING)
    .max(MOST_TRACKING)
    .nullable()
    .optional()
    .describe('Letter spacing, as a text layer’s.'),
};
