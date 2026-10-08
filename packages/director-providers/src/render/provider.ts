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
  /**
   * The photo's finished file, as Download makes it (the PDF, a ZIP of a
   * split output, else the image for `saveFor`), as base64.
   */
  exportFile(
    context: ToolContext,
    photoId: string,
    saveFor: 'original' | 'instagram' | 'small',
    format: FileFormat,
  ): Promise<ExportedFile>;
};

/**
 * `svg`: the design as an SVG file, as Download as SVG makes it; `project`:
 * the project file Save project makes; else the usual file.
 */
export type FileFormat = 'svg' | 'project' | null;

export const FileFormatInput = z
  .enum(['svg', 'project'])
  .nullable()
  .describe(
    'null for the file Download saves. "svg" for an SVG file: shapes, paths and color fills on top stay vectors, other layers on top (text, pictures) go in as see-through pictures of their own, and everything under them as one picture. "project" for a .toollyst project: every layer kept editable, opened again with open_file. saveFor does not size these.',
  );

/** A finished file handed to the agent. */
export type ExportedFile = {
  name: string;
  mimeType: string;
  /** Base64, without a data: prefix. */
  data: string;
  bytes: number;
};

/** The largest file handed back in a result, in bytes. */
const MAX_EXPORT = 20 * 1024 * 1024;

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
    tool({
      name: 'export',
      title: 'Get the finished file',
      description:
        'The photo’s finished file, as Download saves it: the image in the format its export settings chose (JPEG when none), a PDF when it makes one, or a ZIP of every file when it is split; or, with format "svg", an SVG file of the design. saveFor sizes the image: "original" (full size), "instagram" (1080 px wide) or "small" (for chats). What is proposed and not accepted is not in it. Returns the file as an embedded resource with its name, type and size.',
      scope: 'render',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          saveFor: z
            .enum(['original', 'instagram', 'small'])
            .describe('How big the image is; a PDF or ZIP ignores it.'),
          format: FileFormatInput,
        })
        .describe('Which photo, for where, and in what format.'),
      run: async ({ photoId, saveFor, format }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const file = await deps.exportFile(
          context,
          photo.id,
          saveFor,
          format ?? null,
        );
        if (file.bytes > MAX_EXPORT) {
          throw new Error(
            `The file is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Ask for saveFor "instagram" or "small", or save it where the person chooses.`,
          );
        }
        return {
          content: [
            {
              type: 'resource',
              resource: {
                uri: `photo://export/${encodeURIComponent(file.name)}`,
                mimeType: file.mimeType,
                blob: file.data,
              },
            },
            {
              type: 'text',
              text: JSON.stringify({
                photoId: photo.id,
                name: file.name,
                mimeType: file.mimeType,
                bytes: file.bytes,
              }),
            },
          ],
        };
      },
    }),
  ],
});
