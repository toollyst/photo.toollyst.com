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
import { z } from 'zod';

import type { PhotoAccess } from '../document/deps';
import { PhotoId, photoOf } from '../document/target';
import { type FileFormat, FileFormatInput, SaveFor } from '../render/provider';

export type FilesDeps = PhotoAccess & {
  /**
   * Reads the file through the app and opens it as a photo; a PDF as a
   * photo a page, every page's id in `pages`.
   */
  openFile(
    context: ToolContext,
    path: string,
  ): Promise<{ photoId: string; path: string; pages?: string[] }>;
  /** Writes the photo's finished file through the app. */
  saveFile(
    context: ToolContext,
    photoId: string,
    path: string,
    saveFor: 'original' | 'instagram' | 'small',
    format: FileFormat,
  ): Promise<{ path: string; bytes: number }>;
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
        'Opens a photo (or a .cube color look, a .toollyst project, a .psd or .svg file with their layers, or a .pdf or .ai file, a photo a page) from a path on this computer, as a new photo. The app reads it for you: at once inside the folders the person allowed for you (Connections), otherwise the person is shown the open dialog at that path and decides; if they cancel, this fails. Returns the photo’s id (a PDF’s first page; pages: every page’s) and the path actually opened.',
      scope: 'propose',
      readOnly: false,
      input: z.object({ path: Path }).describe('The file to open.'),
      run: async ({ path }, context) =>
        jsonResult(await deps.openFile(context, path)),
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
        })
        .describe('Which photo, where, for where, and in what format.'),
      run: async ({ photoId, path, saveFor, format }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const saved = await deps.saveFile(
          context,
          photo.id,
          path,
          saveFor,
          format ?? null,
        );
        return jsonResult({ photoId: photo.id, ...saved });
      },
    }),
  ],
});
