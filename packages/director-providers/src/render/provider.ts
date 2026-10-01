// The render provider (docs/ai-and-platform.md §5): a photo as it comes out,
// for the agent to look at and check its own work. The window renders with
// its render worker; this side only works out how big, and says what went
// wrong. This is the one place pixels leave the editor.

import { type Provider, type ToolContext, tool } from '@photo/director';
import type { PhotoDocument } from '@photo/engine-director';
import { z } from 'zod';

import type { DocumentDeps } from '../document/deps';
import { PhotoId, photoOf } from '../document/target';

/** A rendered photo, as an image the model can read. */
export type RenderedPhoto = {
  /** Base64, without a data: prefix. */
  data: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
};

export type RenderDeps = Pick<DocumentDeps, 'photos'> & {
  /**
   * Renders a photo's document (with what is proposed) with the window's
   * render worker, its longer side at most `longestSide` pixels.
   */
  render(
    request: { photoId: string; document: PhotoDocument; longestSide: number },
    context: ToolContext,
  ): Promise<RenderedPhoto>;
  /**
   * Longest side of the largest picture worth rendering, in pixels: a
   * larger one the model would only see scaled down.
   */
  maxSize: number;
};

/** Longest side of a picture the model gets unless it asks otherwise. */
export const DEFAULT_SIZE = 1024;
const MIN_SIZE = 64;

export const createRenderProvider = (deps: RenderDeps): Provider => ({
  name: 'render',
  tools: [
    tool({
      name: 'render_photo',
      title: 'Look at a photo',
      description: `Renders a photo as it comes out now, every layer and what is proposed included, and returns it as an image to look at. Use it to see the photo before changing it and to check a change. The picture is scaled so its longer side is ${DEFAULT_SIZE} px unless asked otherwise; the saved file keeps its full size.`,
      scope: 'render',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          longestSide: z
            .number()
            .int()
            .min(MIN_SIZE)
            .max(deps.maxSize)
            .nullable()
            .describe(
              `Longer side of the picture in pixels, ${MIN_SIZE} to ${deps.maxSize}; null for ${Math.min(DEFAULT_SIZE, deps.maxSize)}. Smaller is faster and enough to judge color and layout.`,
            ),
        })
        .describe('Which photo, and how big.'),
      run: async ({ photoId, longestSide }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const rendered = await deps.render(
          {
            photoId: photo.id,
            document: photo.document,
            longestSide: longestSide ?? Math.min(DEFAULT_SIZE, deps.maxSize),
          },
          context,
        );
        return {
          content: [
            {
              type: 'image',
              data: rendered.data,
              mimeType: rendered.mimeType,
            },
            {
              type: 'text',
              text: JSON.stringify({
                photoId: photo.id,
                name: photo.name,
                shown: { width: rendered.width, height: rendered.height },
                proposed: photo.proposed,
              }),
            },
          ],
        };
      },
    }),
  ],
});
