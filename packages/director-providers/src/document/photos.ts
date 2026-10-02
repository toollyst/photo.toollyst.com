// Photos as documents (docs/agent-parity.md P4): starting a blank canvas,
// duplicating and renaming a photo, and opening a picture the agent brings.
// A new photo is not a change to one, so none of it is proposed: the window
// does it and says so.

import { jsonResult, type Tool, tool } from '@photo/director';
import { z } from 'zod';

import type { DocumentDeps } from './deps';

/** The longest side of a canvas, as the editor allows. */
const MAX_SIDE = 8192;

const Side = (which: string) =>
  z
    .number()
    .int()
    .min(1)
    .max(MAX_SIDE)
    .describe(`The ${which} in pixels, 1–${MAX_SIDE}.`);

export function photoTools(deps: DocumentDeps): Tool[] {
  return [
    tool({
      name: 'new_canvas',
      title: 'Start a blank canvas',
      description:
        'Opens a new, blank photo to compose on (a poster, a thumbnail, a card), as New canvas does: a size in pixels and a background color or transparent. Common sizes: Instagram post 1080×1080, portrait 1080×1350, Story 1080×1920, YouTube thumbnail 1280×720, A4 at 300 dpi 2480×3508, Full HD 1920×1080. Then add text, shapes, images and fills with add_layer and add_ready_made. Returns the new photo’s id; it becomes the one being edited.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          width: Side('width'),
          height: Side('height'),
          background: z
            .union([
              z.string().regex(/^#[0-9a-fA-F]{6}$/),
              z.literal('transparent'),
            ])
            .describe('A color as #rrggbb, or "transparent".'),
          name: z
            .string()
            .min(1)
            .max(80)
            .nullable()
            .describe(
              'A name for it, as the person will read it; null for "Canvas".',
            ),
        })
        .describe('The canvas’s size and background.'),
      run: async ({ width, height, background, name }, context) => {
        const photoId = await deps.newCanvas(context, {
          width,
          height,
          background,
          name: name ?? undefined,
        });
        return jsonResult({ photoId, width, height });
      },
    }),
  ];
}
