import type { FilesDeps } from '@photo/director-tools';
import { exportedFile, openPhotoFiles, shortenMiddle } from '@photo/editor';
import type { AgentHost } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';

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
      const opened = await openPhotoFiles([
        new File([file.data as Uint8Array<ArrayBuffer>], file.name, {
          type: file.type,
        }),
      ]);
      const [photoId] = opened;
      if (!photoId) throw new Error(`${file.name} could not be opened.`);
      toast.add({
        title: `${context.caller.client.name} opened a file`,
        description: shortenMiddle(file.path),
      });
      // A PDF opens a photo a page.
      return {
        photoId,
        path: file.path,
        ...(opened.length > 1 ? { pages: opened } : {}),
      };
    },
    async saveFile(context, photoId, path, saveFor, format) {
      const { blob } = await exportedFile(photoId, saveFor, format);
      const data = new Uint8Array(await blob.arrayBuffer());
      const written = await host.saveFile(context.caller.client.id, path, data);
      toast.add({
        title: `${context.caller.client.name} saved a file`,
        description: shortenMiddle(written),
      });
      return { path: written, bytes: data.length };
    },
  };
}
