// Lightroom's Slideshow for an agent: open photos made into slides (fitted
// or filling, a border, words, title slides, a photo behind) from a
// template changed by settings, handed back as an MP4 video or a PDF.

import { type ToolContext, tool } from '@photo/director-mcp';
import {
  DEFAULT_SLIDESHOW,
  normalizeSlideshowSettings,
  SLIDESHOW_TEMPLATES,
  type SlideshowSettings,
} from '@photo/doc';
import { ANCHOR_OPTIONS, MAX_CANVAS } from '@photo/engine';
import { z } from 'zod';
import type { PhotoAccess } from '../document/deps';
import { photoOf } from '../document/target';
import { typeStyle } from './type-style';

export type SlideshowDeps = PhotoAccess & {
  /**
   * The photos as a slideshow with the settings: an MP4 or a PDF, base64;
   * with `save`, also saved for the person.
   */
  slideshowPhotos(
    context: ToolContext,
    photoIds: string[],
    settings: SlideshowSettings,
    save: boolean,
    music?: { data: string; mimeType: string },
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    slides: number;
    seconds: number;
    /** Set when the file came out smaller than asked, and why. */
    smaller?: string;
  }>;
};

/** The largest file handed back in a result, in bytes. */
const MAX_SLIDESHOW = 20 * 1024 * 1024;

const Title = z
  .object({
    text: z.string().describe('Words in its middle; "" for none.'),
    color: z.string().nullable().describe('#rrggbb; null: black.'),
    textColor: z.string().nullable().describe('#rrggbb; null: white.'),
    ...typeStyle,
  })
  .nullable()
  .optional();

const Settings = z
  .object({
    size: z
      .object({
        width: z.number().int().min(16).max(MAX_CANVAS),
        height: z.number().int().min(16).max(MAX_CANVAS),
      })
      .nullable()
      .describe('The slide, in pixels; null: 1920 × 1080.'),
    margins: z
      .object({
        top: z.number().min(0).max(40),
        right: z.number().min(0).max(40),
        bottom: z.number().min(0).max(40),
        left: z.number().min(0).max(40),
      })
      .nullable()
      .describe('Around each photo, % of the shorter side.'),
    fit: z
      .enum(['fit', 'fill'])
      .nullable()
      .describe('fill: Zoom to Fill Frame.'),
    border: z
      .object({ width: z.number().min(0.05).max(10), color: z.string() })
      .nullable()
      .optional()
      .describe('A line round each photo, % of the shorter side; null: none.'),
    background: z.string().nullable().describe('#rrggbb.'),
    backdrop: z
      .object({
        photo: z.string().describe('An open photo, behind every slide.'),
        opacity: z.number().min(0).max(100).nullable(),
      })
      .nullable()
      .optional()
      .describe('Background Image; null: none.'),
    texts: z
      .array(
        z.object({
          text: z
            .string()
            .describe(
              'Words, or a template: {name} {n} {title} {caption} {rating} {date} {taken} {camera}',
            ),
          size: z
            .number()
            .min(0.5)
            .max(30)
            .nullable()
            .describe('% of the slide’s height.'),
          color: z.string().nullable(),
          ...typeStyle,
          anchor: z
            .enum(
              ANCHOR_OPTIONS.map((option) => option.value) as [
                string,
                ...string[],
              ],
            )
            .nullable()
            .describe('Where inside the margins; null: bottom.'),
        }),
      )
      .max(9)
      .nullable()
      .describe('Overlays on every photo’s slide (identity plate, caption).'),
    intro: Title.describe('A title slide first; null: none.'),
    ending: Title.describe('A title slide last; null: none.'),
    slide: z
      .number()
      .min(0.1)
      .max(60)
      .nullable()
      .describe('Seconds a slide shows.'),
    fade: z
      .number()
      .min(0)
      .max(10)
      .nullable()
      .describe('Seconds one fades into the next.'),
    format: z
      .enum(['video', 'pdf'])
      .nullable()
      .describe('An MP4, or a PDF a page a slide.'),
    fps: z.number().int().min(1).max(60).nullable(),
    quality: z.number().int().min(1).max(100).nullable(),
    musicVolume: z.number().min(0).max(100).nullable(),
    fitToMusic: z
      .boolean()
      .nullable()
      .describe('Slides as long as make it last as long as the music.'),
  })
  .partial()
  .describe('Changes to the template; leave out or null what stays.');

type SettingsInput = z.infer<typeof Settings>;

/** The template by name (ignoring case); throws with the names there are. */
function templateOf(name: string | null): SlideshowSettings {
  if (!name) return DEFAULT_SLIDESHOW;
  const found = SLIDESHOW_TEMPLATES.find(
    (each) => each.name.toLowerCase() === name.trim().toLowerCase(),
  );
  if (!found) {
    throw new Error(
      `There is no slideshow template "${name}". There are: ${SLIDESHOW_TEMPLATES.map((each) => each.name).join(', ')}.`,
    );
  }
  return found.settings;
}

/** Settings from a template and an agent's changes (null fields left as they are, unless they turn a part off). */
function settingsFrom(base: SlideshowSettings, input: SettingsInput | null) {
  if (!input) return base;
  const given = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value != null),
  ) as Record<string, unknown>;
  for (const key of ['border', 'backdrop', 'intro', 'ending'] as const) {
    if (input[key] === null) given[key] = null;
  }
  return normalizeSlideshowSettings(given, base);
}

export const slideshowTools = (deps: SlideshowDeps) => [
  tool({
    name: 'slideshow_photos',
    title: 'Slideshow',
    description: `Lightroom’s Slideshow, to a file: open photos a slide each, from a template (${SLIDESHOW_TEMPLATES.map((each) => each.name).join(', ')}) changed by settings: slide size, margins, Zoom to Fill, border, a photo behind, words on each (templates), title slides, seconds a slide and a fade. An MP4 (or a PDF a page a slide) as an embedded resource, with slides and seconds.`,
    scope: 'render',
    readOnly: true,
    input: z
      .object({
        photoIds: z
          .array(z.string())
          .min(1)
          .max(500)
          .nullable()
          .describe('The open photos, in order; null: every open photo.'),
        template: z.string().nullable().describe('A template’s name, or null.'),
        settings: Settings.nullable(),
        save: z
          .boolean()
          .nullable()
          .describe(
            'true: also saved for the person. In run, the only way to the file.',
          ),
        music: z
          .object({
            data: z.string().min(1).describe('A sound file, base64.'),
            mimeType: z.enum([
              'audio/mpeg',
              'audio/wav',
              'audio/mp4',
              'audio/ogg',
              'audio/flac',
            ]),
          })
          .nullish()
          .describe('A video’s music, fading out at its end.'),
      })
      .describe('Which photos, and how.'),
    run: async ({ photoIds, template, settings, save, music }, context) => {
      const ids =
        photoIds ?? deps.photos(context).photos.map((photo) => photo.id);
      for (const id of ids) photoOf(deps, context, id);
      const made = settingsFrom(templateOf(template), settings);
      if (made.backdrop) photoOf(deps, context, made.backdrop.photo);
      const file = await deps.slideshowPhotos(
        context,
        ids,
        made,
        save === true,
        music ?? undefined,
      );
      if (file.bytes > MAX_SLIDESHOW) {
        throw new Error(
          `The slideshow is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Make it smaller or shorter, or use save: true.`,
        );
      }
      return {
        content: [
          {
            type: 'resource',
            resource: {
              uri: `photo://slideshow/${encodeURIComponent(file.name)}`,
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
              slides: file.slides,
              seconds: file.seconds,
              ...(file.smaller ? { smaller: file.smaller } : {}),
            }),
          },
        ],
      };
    },
  }),
];
