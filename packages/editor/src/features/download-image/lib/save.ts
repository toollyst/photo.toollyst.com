import { saver } from '../../../shared/platform';

/** Hands `blob` to the person as a file named `fileName` (a download on the web). */
export function saveBlob(blob: Blob, fileName: string) {
  saver().save(blob, fileName);
}
