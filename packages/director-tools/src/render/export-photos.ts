// Lightroom's Export for an agent: several photos made into files the same
// way (doc's export settings: size, output sharpening, a watermark, names,
// metadata), from a preset or settings, handed back as one file or a ZIP;
// and the presets kept on the device.

import { jsonResult, type ToolContext, tool } from '@photo/director-mcp';
import {
  DEFAULT_EXPORT,
  type ExportPreset,
  type ExportSettings,
  LEAST_SCREEN_SCALE,
  MOST_SCREEN_SCALE,
  normalizeExportSettings,
  SCREEN_SCALE_SETS,
} from '@photo/doc';
import { ANCHOR_OPTIONS } from '@photo/engine';
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { photoOf } from '../document/target';
import { FILE_BITS } from './bits';

/** One file of an export. */
export type ExportedPhotoFile = {
  photoId: string;
  name: string;
  width: number;
  height: number;
  bytes: number;
  /**
   * Set when the file isn't quite as asked, and how: smaller (larger than
   * a canvas makes yet), or what the size limit did.
   */
  note?: string;
};

export type ExportDeps = PhotoAccess & {
  /**
   * The photos exported with the settings: one file, or a ZIP of them,
   * base64; with `save`, also saved for the person as Export saves it.
   */
  exportPhotos(
    context: ToolContext,
    photoIds: string[],
    settings: ExportSettings,
    save: boolean,
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    files: ExportedPhotoFile[];
  }>;
  /**
   * Works of Recent (every one when null) in one file for another computer,
   * with all done to them and said of them but who is in them; with `save`,
   * also saved for the person. Base64.
   */
  exportLibrary(
    context: ToolContext,
    ids: string[] | null,
    save: boolean,
  ): Promise<{
    name: string;
    mimeType: string;
    data: string;
    bytes: number;
    photos: number;
  }>;
  /** The presets: the app's (`builtIn`), then the person's. */
  exportPresets(): (ExportPreset & { builtIn: boolean })[];
  /**
   * Keeps settings as a preset of the person's, a picture watermark's logo
   * kept with it (then drawn whether or not its photo is open); false for
   * a built-in name. Throws, saying why, keeping the presets as they were,
   * when it can't.
   */
  saveExportPreset(name: string, settings: ExportSettings): Promise<boolean>;
  /** Forgets a preset of the person's; false when there is none. Throws, saying why, when it can't. */
  removeExportPreset(name: string): Promise<boolean>;
  /** The folders photos were exported to and are kept up with, and how many of each's photos were edited since. */
  exportFolders(): Promise<
    { id: string; name: string; photos: number; edited: number }[]
  >;
  /**
   * Exports a folder's photos edited since to it again. Files something
   * else changed there are told and nothing is done (`ask`), written over
   * or left. Throws, saying why, when the folder can't be written in.
   */
  keepUpFolder(
    context: ToolContext,
    id: string,
    existing: 'ask' | 'replace' | 'leave',
  ): Promise<{ changed: string[] } | { files: number; failed: string[] }>;
};

/** The largest file handed back in a result, in bytes. */
const MAX_EXPORT = 20 * 1024 * 1024;

const nullable = <T extends z.ZodTypeAny>(type: T, what: string) =>
  type.nullable().describe(`${what}; null keeps the preset's.`);

const Settings = z
  .object({
    format: nullable(
      z.enum(['keep', 'jpeg', 'png', 'webp', 'avif', 'tiff', 'pdf']),
      'File format (keep: as the photo’s layers chose; pdf: one of them all, a page each)',
    ),
    quality: nullable(z.number().int().min(1).max(100), 'Quality, 1–100'),
    limitKB: nullable(
      z.number().int().min(0).max(50000),
      'Keep each file at or under this many KB (0: no limit)',
    ),
    colors: z
      .number()
      .int()
      .min(0)
      .max(256)
      .nullable()
      .optional()
      .describe(
        'A PNG of at most this many colors, 2–256 (PNG-8; 0: all it has); null keeps the preset’s.',
      ),
    fit: nullable(
      z.enum([
        'none',
        'box',
        'dimensions',
        'long',
        'short',
        'megapixels',
        'percent',
      ]),
      'Size: none (full), box (inside width×height), dimensions (inside long×short either way), long or short edge, megapixels, percent',
    ),
    width: nullable(z.number().positive(), 'Box width'),
    height: nullable(z.number().positive(), 'Box height'),
    long: nullable(z.number().positive(), 'Long edge'),
    short: nullable(z.number().positive(), 'Short edge'),
    megapixels: nullable(z.number().positive(), 'Megapixels'),
    percent: nullable(z.number().min(1), 'Percent of full size'),
    unit: nullable(
      z.enum(['px', 'in', 'cm', 'mm']),
      'Unit of the sizes, at ppi',
    ),
    enlarge: nullable(z.boolean(), 'Whether smaller photos grow to the size'),
    ppi: nullable(
      z.number().int().min(1).max(2400),
      'Resolution written in the file',
    ),
    colorSpace: nullable(
      z.enum(['srgb', 'display-p3', 'adobe-rgb', 'prophoto-rgb']),
      'Color space, its profile embedded (JPEG, PNG, AVIF, TIFF)',
    ),
    bits: z
      .literal(FILE_BITS)
      .nullable()
      .optional()
      .describe(
        'Bits a sample: PNG holds 16, TIFF 32 (float); a format holding fewer is written at its most, its file’s note says so; null keeps the preset’s (Auto: the original’s).',
      ),
    sharpen: nullable(
      z.enum(['none', 'screen', 'matte', 'glossy']),
      'Output sharpening for',
    ),
    sharpenAmount: nullable(z.enum(['low', 'standard', 'high']), 'How much'),
    metadata: nullable(
      z.enum(['none', 'copyright', 'all', 'camera']),
      'What goes in the file: who made it, all the person wrote, or how it was taken too',
    ),
    place: nullable(z.boolean(), 'Whether it says where it was taken'),
    watermark: z
      .object({
        text: z.string().nullable().describe('Text, or null.'),
        picture: z
          .string()
          .nullable()
          .describe('An open photo’s id (a logo) in place of text, or null.'),
        color: z.string().nullable().describe('Text color; null: white.'),
        opacity: z.number().min(0).max(100).nullable().describe('0–100.'),
        size: z
          .number()
          .min(0.001)
          .nullable()
          .describe(
            'Text: height, % of the shorter side. Picture: width, % of the photo’s, 1–100.',
          ),
        anchor: z
          .enum(
            ANCHOR_OPTIONS.map((option) => option.value) as [
              string,
              ...string[],
            ],
          )
          .nullable()
          .describe('Where.'),
        inset: z
          .number()
          .min(0)
          .max(25)
          .nullable()
          .describe('From the edge, % of the shorter side.'),
      })
      .nullable()
      .describe('A watermark; null keeps the preset’s.'),
    noWatermark: nullable(z.boolean(), 'true takes the preset’s watermark off'),
    names: nullable(
      z.string().max(200),
      'File names: {name} {n} {n:3} {date} {taken} {title} {rating} {camera} {width} {height}',
    ),
    start: nullable(z.number().int().min(0), 'The first {n}'),
    screens: z
      .union([
        z.enum(['ios', 'android', 'web']),
        z.array(
          z.object({
            scale: z
              .number()
              .min(LEAST_SCREEN_SCALE)
              .max(MOST_SCREEN_SCALE)
              .describe('Of full size.'),
            suffix: z.string().max(40).describe('After the name: "@2x".'),
            format: z.enum(['jpeg', 'png', 'webp', 'avif', 'tiff']),
          }),
        ),
      ])
      .nullable()
      .optional()
      .describe(
        'Export for Screens: each photo and artboard at every scale (size unused); a set or your own; null keeps the preset’s.',
      ),
  })
  .describe('Changes to the preset’s settings; null for none.');

type SettingsInput = z.infer<typeof Settings>;

/** Settings from a base and an agent's changes (null fields left as they are). */
function settingsFrom(base: ExportSettings, input: SettingsInput | null) {
  if (!input) return base;
  const given = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== null),
  ) as Partial<NonNullable<SettingsInput>>;
  const mark = given.watermark
    ? Object.fromEntries(
        Object.entries(given.watermark).filter(([, value]) => value !== null),
      )
    : undefined;
  // A picture is as wide as the photo at most: past it, refused, not cut.
  const picture =
    mark?.picture ??
    (mark?.text ? null : (base.watermark?.picture ?? base.watermark?.logo));
  if (
    picture &&
    typeof mark?.size === 'number' &&
    (mark.size < 1 || mark.size > 100)
  ) {
    throw new Error('A picture watermark is 1–100% of the photo’s width.');
  }
  return normalizeExportSettings(
    {
      ...(given.format ? { format: given.format } : {}),
      ...(given.quality ? { quality: given.quality } : {}),
      ...(given.limitKB !== undefined
        ? { limitKB: given.limitKB || null }
        : {}),
      ...(typeof given.colors === 'number'
        ? { colors: given.colors || null }
        : {}),
      size: {
        ...base.size,
        ...(given.fit ? { fit: given.fit } : {}),
        ...pick(given, [
          'width',
          'height',
          'long',
          'short',
          'megapixels',
          'percent',
          'unit',
          'enlarge',
        ]),
      },
      ...(given.ppi ? { ppi: given.ppi } : {}),
      ...(given.colorSpace ? { colorSpace: given.colorSpace } : {}),
      ...(given.bits ? { bits: given.bits } : {}),
      sharpen: {
        for: given.sharpen ?? base.sharpen.for,
        amount: given.sharpenAmount ?? base.sharpen.amount,
      },
      ...(given.metadata ? { metadata: given.metadata } : {}),
      ...(given.place === null ? {} : { place: given.place }),
      ...(given.noWatermark
        ? { watermark: null }
        : mark
          ? {
              watermark: {
                ...(base.watermark ?? {}),
                // One of words, an open photo or a kept logo.
                ...(mark.picture ? { text: null, logo: null } : {}),
                ...(mark.text ? { picture: null, logo: null } : {}),
                ...mark,
              },
            }
          : {}),
      naming: {
        ...base.naming,
        ...(given.names ? { template: given.names } : {}),
        ...(given.start !== undefined ? { start: given.start } : {}),
      },
      ...(given.screens
        ? {
            screens:
              typeof given.screens === 'string'
                ? SCREEN_SCALE_SETS[given.screens]
                : given.screens,
          }
        : {}),
    },
    base,
  );
}

const pick = <T extends object>(from: T, keys: (keyof T)[]) =>
  Object.fromEntries(
    keys
      .filter((key) => from[key] !== undefined)
      .map((key) => [key, from[key]]),
  );

/** The preset by name (ignoring case); throws with the names there are. */
function presetOf(deps: ExportDeps, name: string | null): ExportSettings {
  if (!name) return DEFAULT_EXPORT;
  const presets = deps.exportPresets();
  const found = presets.find(
    (preset) => preset.name.toLowerCase() === name.trim().toLowerCase(),
  );
  if (!found) {
    throw new Error(
      `There is no preset "${name}". There are: ${presets.map((preset) => preset.name).join(', ')}.`,
    );
  }
  return found.settings;
}

export const exportTools = (deps: ExportDeps) => [
  tool({
    name: 'export_photos',
    title: 'Export photos',
    description:
      'Lightroom’s Export: photos made into files the same way, from a preset (export_presets lists them; default: full size JPEG) changed by settings: size, output sharpening, a watermark, file names, metadata. One file, or a ZIP of them, as an embedded resource, with each file’s name and size.',
    scope: 'render',
    readOnly: true,
    input: z
      .object({
        photoIds: z
          .array(z.string())
          .min(1)
          .nullable()
          .describe(
            'The open photos, in order; null: every open photo. With library, photoIds or workIds; null: all of Recent.',
          ),
        library: z
          .boolean()
          .default(false)
          .describe(
            'true: no pictures but one file of the photos’ edits, stars, keywords, collections and history for another computer (Lightroom’s Export as Catalog), which import_photos brings in there. Without the photos’ files, and without who is in them.',
          ),
        preset: z.string().nullable().describe('A preset’s name, or null.'),
        settings: Settings.nullable().describe(
          'Changes to the preset’s settings; null for none.',
        ),
        save: z
          .boolean()
          .nullable()
          .describe(
            'true: also saved for the person (a download; in the desktop app, where they choose). In run, the only way to the files.',
          ),
      })
      .describe('Which photos, and how.'),
    run: async ({ photoIds, library, preset, settings, save }, context) => {
      if (library) {
        const { data, ...told } = await deps.exportLibrary(
          context,
          photoIds,
          save === true,
        );
        if (told.bytes > MAX_EXPORT && save !== true) {
          throw new Error(
            `The library is ${Math.round(told.bytes / 1024 / 1024)} MB, more than can be handed back: save it for the person, or fewer photos.`,
          );
        }
        return {
          content: [
            ...(told.bytes > MAX_EXPORT
              ? []
              : [
                  {
                    type: 'resource' as const,
                    resource: {
                      uri: `photo://export/${encodeURIComponent(told.name)}`,
                      mimeType: told.mimeType,
                      blob: data,
                    },
                  },
                ]),
            { type: 'text', text: JSON.stringify(told) },
          ],
        };
      }
      const ids =
        photoIds ?? deps.photos(context).photos.map((photo) => photo.id);
      for (const id of ids) photoOf(deps, context, id);
      const made = settingsFrom(presetOf(deps, preset), settings);
      const file = await deps.exportPhotos(context, ids, made, save === true);
      if (file.bytes > MAX_EXPORT) {
        throw new Error(
          `The export is ${Math.round(file.bytes / 1024 / 1024)} MB, more than can be handed back. Export fewer photos or smaller ones.`,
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
              name: file.name,
              mimeType: file.mimeType,
              bytes: file.bytes,
              files: file.files,
            }),
          },
        ],
      };
    },
  }),
  tool({
    name: 'export_presets',
    title: 'Export presets',
    description:
      'Lists the export presets (the app’s and the person’s, with their settings), keeps settings as a preset of the person’s, or removes one of theirs (Propose or Auto). folders: the folders the person exported to and keeps up with, with how many photos were edited since; keep_up (Auto) exports those to it again. A picture watermark’s logo is kept with the preset (watermark.logo), so it marks photos once that photo is closed. Not an edit: done at once.',
    scope: 'read',
    readOnly: false,
    input: z
      .object({
        action: z
          .enum(['list', 'save', 'remove', 'folders', 'keep_up'])
          .describe('What to do.'),
        name: z
          .string()
          .min(1)
          .nullable()
          .describe(
            'save, remove: the preset’s name; keep_up: the folder’s id.',
          ),
        from: z
          .string()
          .nullable()
          .describe('save: start from this preset (default: full size JPEG).'),
        settings: Settings.nullable().describe(
          'save: changes to `from`’s settings; null for none.',
        ),
        changedThere: z
          .enum(['ask', 'replace', 'leave'])
          .nullable()
          .optional()
          .describe(
            'keep_up: files something else changed in the folder are told and nothing is done (ask, the default), written over, or left.',
          ),
      })
      .describe('What to do with which preset.'),
    run: async ({ action, name, from, settings, changedThere }, context) => {
      if (action === 'folders') {
        return jsonResult({ folders: await deps.exportFolders() });
      }
      if (action === 'keep_up') {
        // The person's own files are written over.
        if (!context.caller.scopes.includes('write')) {
          throw new Error(
            'Not allowed: keep_up writes files in the person’s folder, which needs Auto.',
          );
        }
        if (!name)
          throw new Error('Give the folder’s id (folders lists them).');
        const done = await deps.keepUpFolder(
          context,
          name,
          changedThere ?? 'ask',
        );
        return jsonResult(
          'changed' in done
            ? {
                ...done,
                note: 'Nothing was exported: something else changed these files there. Ask the person, then call again with changedThere replace or leave.',
              }
            : done,
        );
      }
      if (action !== 'list') {
        // Listing is reading; keeping and forgetting change the device.
        if (!context.caller.scopes.includes('propose')) {
          throw new Error(
            `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
          );
        }
        if (!name) throw new Error(`Give the preset's name to ${action} it.`);
        const done =
          action === 'save'
            ? await deps.saveExportPreset(
                name,
                settingsFrom(presetOf(deps, from), settings),
              )
            : await deps.removeExportPreset(name);
        if (!done) {
          throw new Error(
            action === 'save'
              ? `"${name}" can't be kept: it is one of the app's presets.`
              : `There is no preset of the person's named "${name}".`,
          );
        }
      }
      return jsonResult({
        presets: deps.exportPresets().map((preset) => ({
          name: preset.name,
          builtIn: preset.builtIn,
          settings: preset.settings,
        })),
      });
    },
  }),
];
