import { allSaid, type Smaller } from '../../../shared/lib/smaller';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { openPhoto, type PhotoGiver } from './page-photos';

/** How pages are made: where their photos come from, who hears how far it is and says to stop. */
export type MakeHow = {
  photoOf: PhotoGiver;
  signal?: AbortSignal;
  /** `done` of `total` pages (slides, photos) are made. */
  onDone?: (done: number, total: number) => void;
};

export const OPEN_ONLY: MakeHow = { photoOf: openPhoto };

/** What came of it: its files, what they are called together, how many pages, and what isn't as asked. */
export type MadeFiles = {
  files: ZipEntry[];
  name: string;
  pages: number;
  smaller?: Smaller;
};

/** The files as one: the only one, or all in a ZIP. */
export async function asOne({
  files,
  name,
}: Pick<MadeFiles, 'files' | 'name'>): Promise<ZipEntry> {
  const [first] = files;
  if (files.length === 1) return first;
  return { name: `${name}.zip`, blob: await createZip(files) };
}

/** `smaller` of all of these, left out when there is none. */
export function saidOf(...each: readonly (Smaller | undefined)[]) {
  const smaller = allSaid(...each);
  return smaller ? { smaller } : {};
}
