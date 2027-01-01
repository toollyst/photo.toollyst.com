// Files on the person's computer (docs/agent-parity.md P4, §4): opening a
// photo from a path and saving a finished file to one. The agent never
// touches the path itself: the app does, at once inside the folders the
// person gave this agent, and anywhere else only when the person picks the
// file or the place in the system's dialog. Only an app on a computer (the
// desktop app) has this provider.

import {
  jsonResult,
  type Provider,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import type { PdfLock } from '@photo/engine';
import { z } from 'zod';

import type { PhotoAccess, RecentWorks } from '../document/deps';
import { ImportWith, importedOut, importOptions } from '../document/recent';
import { PhotoId, photoOf } from '../document/target';
import { Bits, type FileBits } from '../render/bits';
import { type FileFormat, FileFormatInput, SaveFor } from '../render/provider';

export type FilesDeps = PhotoAccess & {
  /**
   * Reads the file through the app and opens it as a photo; a PDF as a
   * photo a page, every page's id in `pages`.
   */
  openFile(
    context: ToolContext,
    path: string,
  ): Promise<{
    photoId: string;
    path: string;
    pages?: string[];
    /** Set when the file is larger than this device edits: what it opened at. */
    openedSmaller?: string;
  }>;
  /**
   * Lists the folder's photos through the app (its subfolders' too when
   * `subfolders`) and brings each into Recent, read one at a time.
   */
  importFolder(
    context: ToolContext,
    path: string,
    subfolders: boolean,
    options: Parameters<RecentWorks['importPhotos']>[2],
  ): Promise<
    Awaited<ReturnType<RecentWorks['importPhotos']>> & { folder: string }
  >;
  /** Writes the photo's finished file through the app. */
  saveFile(
    context: ToolContext,
    photoId: string,
    path: string,
    saveFor: 'original' | 'instagram' | 'small',
    format: FileFormat,
    /** The image at this many bits a sample, as export makes it. */
    bits?: FileBits,
    /** A PDF's password. */
    lock?: PdfLock,
  ): Promise<{
    path: string;
    bytes: number;
    /** Set when the file isn't quite as asked, and how. */
    note?: string;
  }>;
};

const Path = z
  .string()
  .min(1)
  .describe('A full path on this computer, from / or ~.');

export const createFilesProvider = (deps: FilesDeps): Provider => ({
  name: 'files',
  tools: [
    tool({
      name: 'open_file',
      title: 'Open a photo from this computer',
      description:
        'Opens a photo (or a .cube color look, a .toollyst project, a .psd, .svg or .dxf file with their layers, or a .pdf or .ai file, a photo a page) from a path on this computer, as a new photo. The app reads it for you: at once inside the folders the person allowed for you (Connections), otherwise the person is shown the open dialog at that path and decides; if they cancel, this fails. Returns the photo’s id (a PDF’s first page; pages: every page’s) and the path actually opened.',
      scope: 'propose',
      readOnly: false,
      input: z.object({ path: Path }).describe('The file to open.'),
      run: async ({ path }, context) =>
        jsonResult(await deps.openFile(context, path)),
    }),
    tool({
      name: 'import_folder',
      title: 'Import a folder of photos into Recent',
      description:
        'Lightroom’s Import from a folder on this computer: its photos (JPEG, PNG, WebP, AVIF, HEIC, TIFF, OpenEXR, camera RAW; its subfolders’ too unless subfolders is false) into Recent as works that refer to the files, none opened, with what import_photos puts on. The app reads the folder for you: at once inside your folders, otherwise the person picks it in the folder dialog. Returns the folder, each work’s id, and what was left out.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          path: Path,
          subfolders: z
            .boolean()
            .nullable()
            .describe('Its subfolders’ photos too; null true.'),
          ...ImportWith,
        })
        .describe('The folder and what comes with its photos.'),
      run: async ({ path, subfolders, ...fields }, context) => {
        const done = await deps.importFolder(
          context,
          path,
          subfolders ?? true,
          importOptions(fields),
        );
        return jsonResult({ folder: done.folder, ...importedOut(done) });
      },
    }),
    tool({
      name: 'save_file',
      title: 'Save the finished file on this computer',
      description:
        'Saves a photo’s finished file (as export makes it) to a path on this computer. The app writes it for you: at once inside the folders the person allowed for you, otherwise the person is shown the save dialog at that path and decides where; if they cancel, this fails. What is proposed and not accepted is not in it. Returns the path written.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          path: Path,
          saveFor: SaveFor,
          format: FileFormatInput,
          bits: Bits,
          lock: z
            .object({
              open: z.string().optional().describe('To open it.'),
              owner: z
                .string()
                .optional()
                .describe('To do what isn’t allowed.'),
              print: z.boolean().optional(),
              copy: z.boolean().optional(),
              change: z.boolean().optional(),
            })
            .nullish()
            .describe(
              'pdf: passwords, and what is allowed without the owner’s.',
            ),
        })
        .describe('Which photo, where, for where, and in what format.'),
      run: async ({ photoId, path, saveFor, format, bits, lock }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const saved = await deps.saveFile(
          context,
          photo.id,
          path,
          saveFor,
          format ?? null,
          bits,
          lock ?? undefined,
        );
        return jsonResult({ photoId: photo.id, ...saved });
      },
    }),
  ],
});
