import type { FilesDeps } from '@photo/director-tools';
import {
  exportedFile,
  importPhotos,
  openPhotoFiles,
  PHOTO_EXTENSIONS,
  shortenMiddle,
} from '@photo/editor';
import type { AgentHost } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import {
  importedForAgent,
  importedSmallerWords,
  smallerOf,
} from '../lib/opened-smaller';
import { sharesLocation } from './agents';

/**
 * What the window gives the files provider: the app's host reads and
 * writes (its folders, or the person's choice in a dialog); the editor
 * opens the file as dropping it does, and makes the file as Download does.
 */
export function filesDeps(
  host: AgentHost,
  photos: FilesDeps['photos'],
): FilesDeps {
  return {
    photos,
    async openFile(context, path) {
      const file = await host.openFile(context.caller.client.id, path);
      const opened = await openPhotoFiles([file.file]);
      const [photoId] = opened;
      if (!photoId) throw new Error(`${file.file.name} could not be opened.`);
      toast.add({
        title: `${context.caller.client.name} opened a file`,
        description: shortenMiddle(file.path),
      });
      // A PDF opens a photo a page.
      return {
        photoId,
        path: file.path,
        ...(opened.length > 1 ? { pages: opened } : {}),
        ...smallerOf(photoId),
      };
    },
    async importFolder(context, path, subfolders, options) {
      const agent = context.caller.client.id;
      const { folder, paths } = await host.openFolder(agent, path, {
        extensions: PHOTO_EXTENSIONS,
        subfolders,
      });
      // Read one at a time: a folder of RAW files is larger than memory.
      async function* files() {
        for (const each of paths) yield (await host.openFile(agent, each)).file;
      }
      const done = await importPhotos(files(), options);
      if (done.imported.length) {
        toast.add({
          title: `${context.caller.client.name} imported ${done.imported.length === 1 ? 'a photo' : `${done.imported.length} photos`}`,
          description: [
            shortenMiddle(folder),
            importedSmallerWords(done.imported),
          ]
            .filter(Boolean)
            .join(' '),
        });
      }
      return {
        folder,
        imported: importedForAgent(done.imported),
        duplicates: done.duplicates,
        failed: done.failed,
      };
    },
    async saveFile(context, photoId, path, saveFor, format, bits) {
      // Written where the agent may read it: as if handed to it.
      const { blob, smaller } = await exportedFile(
        photoId,
        saveFor,
        format,
        bits,
        { place: sharesLocation(context) },
      );
      const data = new Uint8Array(await blob.arrayBuffer());
      const written = await host.saveFile(context.caller.client.id, path, data);
      toast.add({
        title: `${context.caller.client.name} saved a file`,
        description: [shortenMiddle(written), smaller?.note ?? '']
          .filter(Boolean)
          .join(' '),
      });
      return {
        path: written,
        bytes: data.length,
        ...(smaller ? { note: smaller.note } : {}),
      };
    },
  };
}
