// Several photos made into a new one, for an agent: merged (HDR, a
// panorama, a focus stack, one over another) or laid out as a collage. The
// photos stay as they are, so nothing is proposed: the window does it and
// says so.

import {
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  COLLAGE_LAYOUTS,
  COLLAGE_SHAPES,
  type CollageSettings,
  MERGE_KINDS,
  type MergeKind,
  type MergeSettings,
  normalizeCollage,
  normalizeMerge,
} from '@photo/doc';
import { MAX_CANVAS } from '@photo/engine';
import { z } from 'zod';

/** A photo the app made: kept in Recent, or open beside the one shown. */
export type MadePhotoView = {
  photoId: string;
  name: string;
  width: number;
  height: number;
};

export type MergeDeps = {
  /** Merges photos, open or in Recent, into a new one. Throws, saying why, when they can't be. */
  mergePhotos(
    context: ToolContext,
    photoIds: string[],
    asked: {
      kind: MergeKind | null;
      settings: MergeSettings;
      reference: string | null;
    },
  ): Promise<
    MadePhotoView & {
      kind: MergeKind;
      reference: string;
      /** Those not in it: unread, or lying nowhere on the others. */
      leftOut: { photoId: string; name: string; why: string }[];
    }
  >;
  /** Puts photos, open or in Recent, on the layers of a new one, the first on top. Throws, saying why, when none can be read. */
  layerPhotos(
    context: ToolContext,
    photoIds: string[],
  ): Promise<
    MadePhotoView & {
      /** The layers' steps, as the photos were given. */
      stepIds: string[];
      leftOut: { photoId: string; name: string; why: string }[];
    }
  >;
  /** Lays photos out in one new photo, or as many as the layout needs. */
  collagePhotos(
    context: ToolContext,
    photoIds: string[],
    settings: CollageSettings,
  ): Promise<{ photos: MadePhotoView[]; smaller?: string }>;
};

const PhotoIds = z
  .array(z.string())
  .min(2)
  .describe('Photos: open ones, or work ids from Recent, which stay closed.');

const Merge = z
  .object({
    align: z
      .boolean()
      .describe('Line the shots up first (true). Not for a panorama.'),
    ghosts: z
      .enum(['off', 'low', 'medium', 'high'])
      .describe(
        'hdr, hdr-panorama: what moved shows once, as in the reference.',
      ),
    way: z
      .enum(['median', 'mean', 'lighten', 'darken'])
      .describe(
        'stack: median clears passers-by, mean noise (a long exposure), lighten keeps lights, darken shadows.',
      ),
    layout: z
      .enum(['auto', 'perspective', 'cylindrical', 'spherical'])
      .describe('panorama: how it is laid flat.'),
    edges: z
      .enum(['crop', 'stretch', 'fill', 'clear'])
      .describe('panorama: its ragged edges.'),
    stretch: z.number().min(1).max(100).describe('edges stretch: how far, %.'),
    turn: z
      .number()
      .min(-45)
      .max(45)
      .describe('panorama: degrees from the level it finds.'),
  })
  .partial()
  .describe('Leave out what stays as it is by default.');

const Collage = z
  .object({
    layout: z
      .enum(COLLAGE_LAYOUTS as readonly [string, ...string[]])
      .describe('all: every photo at its own shape, in rows.'),
    shape: z
      .enum(COLLAGE_SHAPES)
      .describe('A cell’s, or with all the whole picture’s, about.'),
    fit: z.enum(['cover', 'contain']),
    width: z.number().int().min(200).max(MAX_CANVAS).describe('px.'),
    gap: z.number().min(0).max(10).describe('% of the width.'),
    margin: z.number().min(0).max(15).describe('% of the width.'),
    radius: z.number().min(0).max(50).describe('% of a photo’s shorter side.'),
    background: z.string().describe('#rrggbb.'),
  })
  .partial()
  .describe('Leave out what stays as it is by default.');

export const mergeTools = (deps: MergeDeps): Tool[] => [
  tool({
    name: 'merge_photos',
    title: 'Merge photos',
    description:
      'Merges photos of one scene into a NEW photo, lined up first: HDR from a bracket, a panorama from overlapping shots, an HDR panorama from a bracket at each place, a focus stack, or shots stacked; layers: nothing merged, each pixel for pixel on a layer of its own, the first on top (Load Files into Stack). The originals stay as they are. Returns the new photo’s id and size, and the photos left out with why (e.g. no overlap): look at it with render_photo.',
    scope: 'propose',
    readOnly: false,
    input: z
      .object({
        photoIds: PhotoIds,
        kind: z
          .enum([...MERGE_KINDS, 'layers'])
          .nullable()
          .describe('null: what they look to have been taken for.'),
        reference: z
          .string()
          .nullable()
          .describe(
            'The photo the others line up on; null: the middle exposure or shot.',
          ),
        settings: Merge.nullable(),
      })
      .describe('Which photos, and how.'),
    run: async ({ photoIds, kind, reference, settings }, context) =>
      jsonResult(
        kind === 'layers'
          ? await deps.layerPhotos(context, photoIds)
          : await deps.mergePhotos(context, photoIds, {
              kind,
              reference,
              settings: normalizeMerge(settings),
            }),
      ),
  }),
  tool({
    name: 'collage_photos',
    title: 'Collage',
    description:
      'Lays photos out together in a NEW photo, in the order given: rows of all of them, a grid, strips, one big beside small ones. A layout with fewer places makes several photos. Returns their ids and sizes.',
    scope: 'propose',
    readOnly: false,
    input: z
      .object({ photoIds: PhotoIds, settings: Collage.nullable() })
      .describe('Which photos, and how.'),
    run: async ({ photoIds, settings }, context) =>
      jsonResult(
        await deps.collagePhotos(context, photoIds, normalizeCollage(settings)),
      ),
  }),
];
