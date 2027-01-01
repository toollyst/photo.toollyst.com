// The render provider (docs/ai-and-platform.md §5): a photo as it comes out,
// for the agent to look at and check its own work. The window renders with
// its render worker; this side only works out how big, and says what went
// wrong. This is the one place pixels leave the editor.

import { type Provider, type ToolContext, tool } from '@photo/director-mcp';
import {
  channelView,
  inGroup,
  NotKept,
  type PhotoDocument,
  type PictureAspect,
  placedItems,
  turnedBounds,
  unionOf,
} from '@photo/doc';
import type { Rect, Size } from '@photo/engine';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { type MomentDeps, photoBefore, stateProblem } from '../document/state';
import { PhotoId, photoOf, pictureAspectIn } from '../document/target';
import { type BeforeAfterDeps, beforeAfterTools } from './before-after';
import { Bits, type FileBits } from './bits';
import { type BookDeps, bookTools } from './book-photos';
import { type ExportDeps, exportTools } from './export-photos';
import { type PrintDeps, printTools } from './print-photos';
import { type SlideshowDeps, slideshowTools } from './slideshow-photos';
import { type WebGalleryDeps, webGalleryTools } from './web-gallery';
import { type WorkVideoDeps, workVideoTool } from './work-video';

/** A rendered photo, as an image the model can read. */
export type RenderedPhoto = {
  /** Base64, without a data: prefix. */
  data: string;
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  width: number;
  height: number;
  /** Which layers couldn't be drawn and aren't in it, and why. */
  note?: string;
};

/** The ways a render shows how the photo prints. */
export const PROOFS = [
  'colors',
  'change',
  'c',
  'm',
  'y',
  'k',
  'over',
  'gamut',
] as const;
export type Proof = (typeof PROOFS)[number];

export type RenderDeps = PhotoAccess &
  MomentDeps &
  ExportDeps &
  PrintDeps &
  SlideshowDeps &
  WorkVideoDeps &
  BookDeps &
  BeforeAfterDeps &
  WebGalleryDeps & {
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
        /** As it prints (the document's color settings), or with what will not print in gray. */
        proof?: Proof | null;
        /**
         * Made of what models answered before: none is asked, and it fails
         * (doc's `NotKept`) where one's answer isn't kept.
         */
        keptOnly?: boolean;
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
      /** The image at this many bits a sample (doc's `bitsRender`). */
      bits?: FileBits,
    ): Promise<ExportedFile>;
  };

/**
 * `svg`: the design as an SVG file, as Download as SVG makes it; `project`:
 * the project file Save project makes; `pdf`: the SVG's layout as a vector
 * PDF; `psd`: a Photoshop file; else the usual file.
 */
export type FileFormat =
  | 'svg'
  | 'pdf'
  | 'project'
  | 'psd'
  | 'gif'
  | 'apng'
  | 'mp4'
  | 'comps'
  | 'sets'
  | 'slices'
  | 'ase'
  | 'cmyk'
  | 'pdfx'
  | 'pdfx1a'
  | null;

export const FileFormatInput = z
  .enum([
    'svg',
    'pdf',
    'project',
    'psd',
    'gif',
    'apng',
    'mp4',
    'comps',
    'sets',
    'slices',
    'ase',
    'cmyk',
    'pdfx',
    'pdfx1a',
  ])
  .nullable()
  .describe(
    'null: the file Download saves. svg, pdf: vectors where possible, a file (svg: a ZIP) or page per artboard. project: .toollyst. psd: layered. mp4: the video. comps, sets, slices: a ZIP of each. ase: swatches. For color_settings’ press: cmyk TIFF, pdfx PDF/X-4, pdfx1a PDF/X-1a (flat).',
  );

/** How big the finished image is. */
export const SaveFor = z
  .enum(['original', 'instagram', 'small'])
  .describe('Image size: full, 1080 px wide, or small for chats.');

/** A finished file handed to the agent. */
export type ExportedFile = {
  name: string;
  mimeType: string;
  /** Base64, without a data: prefix. */
  data: string;
  bytes: number;
  /** What drew pixels left out of the file (a project's, from files not found). */
  missing?: string[];
  /**
   * Set when the file isn't quite as asked, and how: what a size limit did,
   * a PDF/X page past 200 inches drawn smaller, a video past the encoder.
   */
  note?: string;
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
function regionOf(
  document: PhotoDocument,
  id: string,
  frame: Size,
  pictureAspect: PictureAspect,
): Rect {
  const items = placedItems(document, frame, pictureAspect).filter(
    ({ step }) => step.id === id || inGroup(document, step, id),
  );
  if (!items.length) {
    throw new Error(
      `${id} is not drawn in a box on the photo (get_photo shows ids). Give region as a rect instead.`,
    );
  }
  // Turned, slanted or bent, in pixels (the frame need not be square).
  const around = unionOf(items.map(({ box }) => turnedBounds(box, frame)));
  if (!around) throw new Error(`${id} is not drawn in a box on the photo.`);
  const left = around.x;
  const top = around.y;
  const right = around.x + around.width;
  const bottom = around.y + around.height;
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
      description: `The photo as it comes out, proposals included, as an image. check answers most questions in fewer tokens.`,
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
              `Longer side, ${MIN_SIZE}–${deps.maxSize} px; null: ${Math.min(DEFAULT_SIZE, deps.maxSize)}.`,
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
              z.string().min(1).describe('A stepId or groupId: its box.'),
            ])
            .nullable()
            .describe('Only this part; null for all.'),
          proof: z
            .enum(PROOFS)
            .nullable()
            .optional()
            .describe('See color_settings.'),
          channel: z
            .string()
            .nullable()
            .optional()
            .describe('red, green, blue, alpha, selection, or a saved one.'),
          before: z
            .string()
            .nullable()
            .optional()
            .describe('As it was: opened, a snapshotId or entryId.'),
        })
        .describe('What to look at.'),
      run: async (
        { photoId, longestSide, region, proof, channel, before },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const asked = before
          ? photoBefore(deps, context, photo, before)
          : photo.document;
        const document = channel ? channelView(asked, channel) : asked;
        if (!document) {
          throw new Error(
            `There is no ${channel} to show: no selection, or no such saved channel (get_photo lists them).`,
          );
        }
        const part =
          typeof region === 'string'
            ? regionOf(
                asked,
                region,
                photo.frame,
                pictureAspectIn(deps.photos(context).photos),
              )
            : region && inside(region);
        const rendered = await deps
          .render(
            {
              photoId: photo.id,
              document,
              longestSide: longestSide ?? Math.min(DEFAULT_SIZE, deps.maxSize),
              region: part,
              proof,
              ...(before ? { keptOnly: true } : {}),
            },
            context,
          )
          .catch((error: unknown) => {
            throw error instanceof NotKept
              ? new Error(stateProblem('unkept'))
              : error;
          });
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
                ...(before ? { before } : { proposed: photo.proposed }),
                ...(rendered.note ? { note: rendered.note } : {}),
              }),
            },
          ],
        };
      },
    }),
    tool({
      name: 'export',
      title: 'Get the final file',
      description:
        'The finished file as Download saves it (its export settings’ format, else JPEG; a ZIP when split or with artboards) or in another format, not what is proposed. Returns an embedded resource with name, type and size.',
      scope: 'render',
      readOnly: true,
      input: z
        .object({
          photoId: PhotoId,
          saveFor: SaveFor,
          format: FileFormatInput,
          bits: Bits,
        })
        .describe('Which photo, for where, in what format.'),
      run: async ({ photoId, saveFor, format, bits }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const file = await deps.exportFile(
          context,
          photo.id,
          saveFor,
          format ?? null,
          bits,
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
                ...(file.missing?.length
                  ? { missingPixels: file.missing }
                  : {}),
                ...(file.note ? { note: file.note } : {}),
              }),
            },
          ],
        };
      },
    }),
    ...exportTools(deps),
    ...printTools(deps),
    ...slideshowTools(deps),
    workVideoTool(deps),
    ...bookTools(deps),
    ...webGalleryTools(deps),
    ...beforeAfterTools(deps),
  ],
});
