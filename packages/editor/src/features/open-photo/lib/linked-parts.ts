import { readSvg } from '@photo/engine';
import { psdPixels } from '@photo/engine-director';

import { unpackProject } from '../../../entities/photo';
import type { AssetLink } from '../../../entities/work';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { picturesIn, svgPicture } from '../model/open-svg';
import { pictureFile } from './psd-pictures';

/*
 * A work's assets read from the person's file again, part by part, as they
 * were made when the file came in (the same readers, so the same pixels).
 */

async function readPsdParts(file: File, keys: string[]) {
  const library = await loadAgPsd();
  const psd = library.readPsd(await file.arrayBuffer(), {
    useImageData: true,
    skipThumbnail: true,
    skipLinkedFilesData: true,
  });
  const pictures = new Map(
    psdPixels(psd).map((picture) => [picture.key, picture]),
  );
  const found = new Map<string, Blob>();
  for (const key of keys) {
    const picture = pictures.get(key);
    if (picture) found.set(key, await pictureFile(psd, picture));
  }
  return found;
}

/**
 * The pixels of each asset (`[id, link]`) that `file` has, by asset id. An
 * asset the file doesn't have (it changed, or it is another file) is not
 * in the answer.
 */
export async function readLinkedParts(
  file: File,
  links: readonly (readonly [string, AssetLink])[],
): Promise<Map<string, Blob>> {
  const found = new Map<string, Blob>();
  const psdKeys = links.flatMap(([, link]) =>
    link.part.kind === 'psd' ? [link.part.key] : [],
  );
  const psd = psdKeys.length
    ? await readPsdParts(file, psdKeys).catch(() => new Map<string, Blob>())
    : null;
  const svg = links.some(([, link]) => link.part.kind === 'svg')
    ? await file
        .text()
        .then((text) => [...new Set(picturesIn(readSvg(text)))])
        .catch(() => [])
    : null;
  const project = links.some(([, link]) => link.part.kind === 'project')
    ? await unpackProject(file).catch(() => null)
    : null;
  for (const [id, link] of links) {
    const { part } = link;
    let blob: Blob | null | undefined = null;
    if (part.kind === 'whole') {
      blob = new Blob([file], { type: file.type || link.type });
    } else if (part.kind === 'psd') {
      blob = psd?.get(part.key);
    } else if (part.kind === 'svg') {
      const href = svg?.[part.index];
      blob = href ? svgPicture(href) : null;
    } else {
      blob = project?.assets.get(part.id);
    }
    if (blob) found.set(id, blob);
  }
  return found;
}
