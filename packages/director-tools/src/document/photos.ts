// Photos as documents (docs/agent-parity.md P4): starting a blank canvas,
// duplicating and renaming a photo, and opening a picture the agent brings.
// A new photo is not a change to one, so none of it is proposed: the window
// does it and says so.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { ARTBOARD_GAP, artboardGrid } from '@photo/doc';
import { MAX_ARTBOARDS, MAX_CANVAS } from '@photo/engine';
import { z } from 'zod';

import type { Editing, PhotoOpening } from './deps';
import { artboardLines } from './describe';
import { PhotoId, photoOf } from './target';
import { bringSvg } from './vectors';

/** The largest picture an agent may bring, in bytes. */
const MAX_IMAGE = 16 * 1024 * 1024;

const IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/tiff': 'tif',
  'image/x-exr': 'exr',
  'image/heic': 'heic',
  'image/x-adobe-dng': 'dng',
  'image/x-raw': 'raw',
  'image/svg+xml': 'svg',
  'image/vnd.dxf': 'dxf',
  'image/vnd.adobe.photoshop': 'psd',
  'application/pdf': 'pdf',
  'application/illustrator': 'ai',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/mp2t': 'ts',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/aac': 'aac',
  'audio/aiff': 'aiff',
  'font/ttf': 'ttf',
  'font/otf': 'otf',
  'font/woff': 'woff',
  'font/woff2': 'woff2',
} as const;

/** SVG given as markup, or its bytes as base64 (UTF-8). */
const svgText = (data: string) =>
  data.trimStart().startsWith('<')
    ? data
    : new TextDecoder().decode(
        Uint8Array.from(atob(data.replace(/\s+/g, '')), (char) =>
          char.charCodeAt(0),
        ),
      );

/** The longest side of a canvas, as the editor and Canvas size allow. */
const MAX_SIDE = MAX_CANVAS;

const Side = (which: string) =>
  z
    .number()
    .int()
    .min(1)
    .max(MAX_SIDE)
    .describe(`The ${which} in pixels, 1–${MAX_SIDE}.`);

export function photoTools(deps: Editing & PhotoOpening): Tool[] {
  return [
    tool({
      name: 'new_canvas',
      title: 'Start a blank canvas',
      description:
        'Opens a new, blank photo to compose on (a poster, a thumbnail, a card), as New canvas does: a size in pixels and a background color or transparent. Common sizes: Instagram post 1080×1080, portrait 1080×1350, Story 1080×1920, YouTube thumbnail 1280×720, A4 at 300 dpi 2480×3508, Full HD 1920×1080, business card 1050×600. With pages, that size is each page (an artboard) side by side on one canvas: a carousel, a card’s two sides; export then gives a file or PDF page per page. Then add text, shapes, images and fills with add_layer. Returns the new photo’s id (it becomes the one being edited) and the pages, each with its box in 0–1 of the canvas.',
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
            .nullable()
            .describe(
              'A name for it, as the person will read it; null for "Canvas".',
            ),
          pages: z
            .number()
            .int()
            .min(1)
            .max(MAX_ARTBOARDS)
            .nullable()
            .describe(
              'Pages (artboards) of width × height, side by side; null or 1 for one plain canvas.',
            ),
          gap: z
            .number()
            .int()
            .min(0)
            .max(2000)
            .nullable()
            .describe(`Pixels between pages; null for ${ARTBOARD_GAP}.`),
        })
        .describe('The canvas’s size and background.'),
      run: async ({ width, height, background, name, pages, gap }, context) => {
        // Pages laid out as the editor lays them out, rows when too wide.
        const grid =
          pages && pages > 1
            ? artboardGrid(
                { width, height },
                pages,
                gap ?? ARTBOARD_GAP,
                MAX_SIDE,
              )
            : null;
        if (
          grid &&
          (grid.size.width > MAX_SIDE || grid.size.height > MAX_SIDE)
        ) {
          throw new Error(
            `${pages} pages of ${width}×${height} need a canvas larger than ${MAX_SIDE} px: fewer pages, or smaller ones.`,
          );
        }
        const photoId = await deps.newCanvas(context, {
          width,
          height,
          background,
          name: name ?? undefined,
          ...(grid
            ? { pages: grid.boards.length, gap: gap ?? ARTBOARD_GAP }
            : {}),
        });
        return jsonResult({
          photoId,
          width: grid?.size.width ?? width,
          height: grid?.size.height ?? height,
          ...(grid ? { artboards: artboardLines(grid.boards, grid.size) } : {}),
        });
      },
    }),
    tool({
      name: 'open_image',
      title: 'Open a picture you bring',
      description:
        'Opens a picture you have (a logo, a texture, a generated image) as a new photo, as dropping a file does. Give it as base64 (at most 16 MB). To put it on another photo, then use add_layer with layer:image and this photo’s id. An SVG or a DXF comes in as layers, a PDF (or an Illustrator .ai saved PDF compatible) as a photo a page with its drawing as layers (`pages`: their ids), a video as a clip on the video timeline (`stepId`), a sound on a photo’s video timeline, a font file into a photo’s fonts for its text (`photoId`, else the one being edited; `font` is its value). Returns the new photo’s id; it becomes the one being edited.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          name: z
            .string()
            .min(1)
            .describe('A file name for it, e.g. "logo.png".'),
          mimeType: z
            .enum(Object.keys(IMAGE_TYPES) as [keyof typeof IMAGE_TYPES])
            .describe('What kind of picture it is.'),
          data: z
            .string()
            .min(1)
            .describe(
              'The picture’s bytes, base64, without a data: prefix (SVG: or markup).',
            ),
          photoId: PhotoId.describe(
            'SVG, video: onto this photo instead. Sound, font: the photo.',
          ),
        })
        .describe('The picture.'),
      run: async ({ name, mimeType, data, photoId }, context) => {
        if (mimeType === 'image/svg+xml') {
          if (data.length > MAX_IMAGE * 1.4) {
            throw new Error('The picture is larger than 16 MB.');
          }
          return bringSvg(deps, context, {
            name,
            text: svgText(data),
            photoId,
          });
        }
        const clean = data.replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
          throw new Error('data is not base64 (leave out any data: prefix).');
        }
        if ((clean.length * 3) / 4 > MAX_IMAGE) {
          throw new Error('The picture is larger than 16 MB.');
        }
        const ext = IMAGE_TYPES[mimeType];
        // A sound or a font goes on a photo: the one given, else the one being edited.
        const sound =
          mimeType.startsWith('audio/') || mimeType.startsWith('font/');
        const onto = sound
          ? photoOf(deps, context, photoId).photo.id
          : photoId && mimeType.startsWith('video/')
            ? photoId
            : undefined;
        const fileName = /\.[a-z0-9]+$/i.test(name) ? name : `${name}.${ext}`;
        const {
          photoId: opened,
          pages,
          skipped,
          stepId,
          font,
          openedSmaller,
        } = await deps.openImage(context, {
          name: fileName,
          mimeType,
          data: clean,
          ...(onto ? { onto } : {}),
        });
        return jsonResult({
          photoId: opened,
          name: fileName,
          ...(stepId ? { stepId } : {}),
          ...(font ? { font } : {}),
          ...(pages && pages.length > 1 ? { pages } : {}),
          ...(skipped?.length ? { skipped } : {}),
          ...(openedSmaller ? { openedSmaller } : {}),
        });
      },
    }),
    tool({
      name: 'duplicate_photo',
      title: 'Duplicate a photo',
      description:
        'Opens a copy of a photo with its layers, named "… copy", and shows it: a variation to try without touching the original. Steps that bring in other photos (a collage, a PDF’s pages) stay with the original. Returns the copy’s id.',
      scope: 'propose',
      readOnly: false,
      input: z.object({ photoId: PhotoId }).describe('Which photo.'),
      run: async ({ photoId }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const copy = await deps.duplicatePhoto(context, photo.id);
        return jsonResult({ from: photo.id, photoId: copy });
      },
    }),
    tool({
      name: 'rename_photo',
      title: 'Rename a photo',
      description:
        'Names a photo: its tab, its row in Photos and the files it is saved as. Keep the extension the person had, if any.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          name: z.string().min(1).describe('The new name.'),
        })
        .describe('Which photo, and its name.'),
      run: async ({ photoId, name }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        await deps.renamePhoto(context, photo.id, name);
        return jsonResult({ photoId: photo.id, name: name.trim() });
      },
    }),
  ];
}
