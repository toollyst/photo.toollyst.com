// The render provider (docs/ai-and-platform.md §5): a photo as it comes out,
// for the agent to look at and check its own work. The window renders with
// its render worker; this side only works out how big, and says what went
// wrong. This is the one place pixels leave the editor.

import { type Provider, type ToolContext, tool } from '@photo/director';
import type { Rect, Size } from '@photo/engine';
import {
  inGroup,
  type PhotoDocument,
  placedItems,
} from '@photo/engine-director';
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
    request: {
      photoId: string;
      document: PhotoDocument;
      longestSide: number;
      /** Only this part of the picture (0–1 of it), or all of it. */
      region: Rect | null;
    },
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
    'null: the file Download saves. "svg": shapes, paths and fills on top as vectors, text and pictures on top as pictures of their own, the rest as one picture. "project": a .toollyst file, every layer editable (open_file opens it).',
  );

/** How big the finished image is. */
export const SaveFor = z
  .enum(['original', 'instagram', 'small'])
  .describe(
    'Image size: full, 1080 px wide, or small for chats. Not for a PDF, ZIP, SVG or project.',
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
export const DEFAULT_SIZE = 512;
const MIN_SIZE = 64;

const Unit = (what: string) =>
  z.number().min(0).max(1).describe(`${what}, 0–1.`);

const rounded = (rect: Rect) =>
  Object.fromEntries(
    Object.entries(rect).map(([key, value]) => [
      key,
      Math.round(value * 1000) / 1000,
    ]),
  );

/**
 * The part of the picture a step or group is drawn in (everything on a
 * layer, for a layer), with a fifth of its size around it as room.
 */
function regionOf(document: PhotoDocument, id: string, frame: Size): Rect {
  const items = placedItems(document, frame).filter(
    ({ step }) => step.id === id || inGroup(document.groups, step, id),
  );
  if (!items.length) {
    throw new Error(
      `${id} is not drawn in a box on the photo (get_photo shows ids). Give region as a rect instead.`,
    );
  }
  // Turned in pixels (the frame need not be square), back to 0–1 after.
  const { width: w, height: h } = frame;
  const corners = items.flatMap(({ box }) => {
    const angle = (box.rotation * Math.PI) / 180;
    const cx = (box.x + box.width / 2) * w;
    const cy = (box.y + box.height / 2) * h;
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sy]) => {
      const dx = (sx * box.width * w) / 2;
      const dy = (sy * box.height * h) / 2;
      return {
        x: (cx + dx * Math.cos(angle) - dy * Math.sin(angle)) / w,
        y: (cy + dx * Math.sin(angle) + dy * Math.cos(angle)) / h,
      };
    });
  });
  const left = Math.min(...corners.map((c) => c.x));
  const right = Math.max(...corners.map((c) => c.x));
  const top = Math.min(...corners.map((c) => c.y));
  const bottom = Math.max(...corners.map((c) => c.y));
  const padX = Math.max(0.02, (right - left) / 5);
  const padY = Math.max(0.02, (bottom - top) / 5);
  return inside({
    x: left - padX,
    y: top - padY,
    width: right - left + padX * 2,
    height: bottom - top + padY * 2,
  });
}

/** The part of a rect on the picture, never empty. */
function inside(rect: Rect): Rect {
  const x = Math.min(0.99, Math.max(0, rect.x));
  const y = Math.min(0.99, Math.max(0, rect.y));
  return {
    x,
    y,
    width: Math.max(0.01, Math.min(1, rect.x + rect.width) - x),
    height: Math.max(0.01, Math.min(1, rect.y + rect.height) - y),
  };
}

export const createRenderProvider = (deps: RenderDeps): Provider => ({
  name: 'render',
  tools: [
    tool({
      name: 'render_photo',
      title: 'Look at a photo',
      description: `The photo as it comes out now (proposals included), as an image, its longer side ${DEFAULT_SIZE} px unless asked; region looks closer at a part. check answers most questions for far fewer tokens.`,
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
              `Longer side of the picture in pixels, ${MIN_SIZE} to ${deps.maxSize}; null for ${Math.min(DEFAULT_SIZE, deps.maxSize)}.`,
            ),
          region: z
            .union([
              z
                .object({
                  x: Unit('Left'),
                  y: Unit('Top'),
                  width: Unit('Width'),
                  height: Unit('Height'),
                })
                .describe('A part, 0–1 of the picture.'),
              z
                .string()
                .min(1)
                .describe('A stepId or groupId: its box, with room around.'),
            ])
            .nullable()
            .describe('Only this part, at longestSide; null for all.'),
        })
        .describe('Which photo, how big, and which part.'),
      run: async ({ photoId, longestSide, region }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const part =
          typeof region === 'string'
            ? regionOf(photo.document, region, photo)
            : region && inside(region);
        const rendered = await deps.render(
          {
            photoId: photo.id,
            document: photo.document,
            longestSide: longestSide ?? Math.min(DEFAULT_SIZE, deps.maxSize),
            region: part,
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
                ...(part ? { region: rounded(part) } : {}),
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
        'The finished file as Download saves it (an image in the format its export settings chose, JPEG when none; its PDF; a ZIP when split), or as SVG or the project. Not what is still proposed. Returns an embedded resource, with name, type and size.',
      scope: 'render',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          saveFor: SaveFor,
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
