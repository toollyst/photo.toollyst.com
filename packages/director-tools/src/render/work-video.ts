// How a photo was made, as a video, for an agent: every edit of its history,
// in the length asked for, handed back as an MP4.

import { type ToolContext, tool } from '@photo/director-mcp';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { PhotoId, photoOf } from '../document/target';

export type WorkVideoDeps = PhotoAccess & {
  /** The video, base64; with `save`, also saved for the person. */
  workVideo(
    context: ToolContext,
    photoId: string,
    settings: {
      seconds: number;
      short: number | null;
      follow: boolean;
      quality: number;
    },
    save: boolean,
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    seconds: number;
    edits: number;
    /** What isn't as asked. */
    note?: string;
  }>;
};

/** The largest file handed back in a result, in bytes. */
const MAX_VIDEO = 20 * 1024 * 1024;

export const workVideoTool = (deps: WorkVideoDeps) =>
  tool({
    name: 'work_video',
    title: 'Work video',
    description:
      'How a photo was made, as an MP4 as long as asked (Photoshop’s Timelapse, with nothing recorded before): every edit of its history that changed the picture, strokes as they were drawn, moves as they went, ending on it as it is now. An embedded resource, with edits and seconds.',
    scope: 'render',
    readOnly: true,
    input: z
      .object({
        photoId: PhotoId,
        seconds: z
          .number()
          .min(1)
          .nullable()
          .describe('How long it is; null: 30.'),
        follow: z
          .boolean()
          .nullish()
          .describe('true: closer to where each edit changed something.'),
        short: z
          .number()
          .int()
          .min(64)
          .nullish()
          .describe(
            'Its shorter side in pixels; null: 1080. Never larger than the photo.',
          ),
        quality: z.number().min(0).max(100).nullish().describe('null: 70.'),
        save: z
          .boolean()
          .nullish()
          .describe(
            'true: also saved for the person. In run, the only way to the file.',
          ),
      })
      .describe('Which photo, and how.'),
    run: async (
      { photoId, seconds, follow, short, quality, save },
      context,
    ) => {
      const { photo } = photoOf(deps, context, photoId);
      const file = await deps.workVideo(
        context,
        photo.id,
        {
          seconds: seconds ?? 30,
          short: short ?? 1080,
          follow: follow === true,
          quality: quality ?? 70,
        },
        save === true,
      );
      const { data, ...about } = file;
      if (file.bytes > MAX_VIDEO) {
        throw new Error(
          `The video is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Make it smaller or shorter, or use save: true.`,
        );
      }
      return {
        content: [
          {
            type: 'resource',
            resource: {
              uri: `photo://work-video/${encodeURIComponent(file.name)}`,
              mimeType: file.mimeType,
              blob: data,
            },
          },
          { type: 'text', text: JSON.stringify(about) },
        ],
      };
    },
  });
