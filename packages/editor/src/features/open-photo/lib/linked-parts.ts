import { psdPixels } from '@photo/doc';
import { readPsdPlanes, readPsdProfile, readSvg } from '@photo/engine';

import { roomToOpen, unpackProject } from '../../../entities/photo';
import type { AssetLink } from '../../../entities/work';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { rawCameraData } from '../../../shared/lib/raw';
import { picturesIn, svgPicture } from '../model/open-svg';
import {
  channelFile,
  channelKey,
  pictureFile,
  readPsdFile,
} from './psd-pictures';

/*
 * A work's assets read from the person's file again, part by part, as they
 * were made when the file came in (the same readers, so the same pixels).
 */

async function readPsdParts(file: File, keys: string[]) {
  const bytes = await file.arrayBuffer();
  const found = new Map<string, Blob>();
  if (keys.some((key) => key.startsWith('channel:'))) {
    const planes = readPsdPlanes(new Uint8Array(bytes));
    for (const [index, alpha] of (planes?.alphas ?? []).entries()) {
      const key = channelKey(index);
      if (planes && keys.includes(key)) {
        found.set(key, await channelFile(alpha.data, planes));
      }
    }
  }
  const library = await loadAgPsd();
  const psd = readPsdFile(library, bytes, {
    skipLinkedFilesData: !keys.some((key) => key.endsWith(':smart')),
  });
  const profile = readPsdProfile(new Uint8Array(bytes));
  const pictures = new Map(
    psdPixels(psd).map((picture) => [picture.key, picture]),
  );
  for (const key of keys) {
    const picture = pictures.get(key);
    const blob = picture && (await pictureFile(psd, picture, library, profile));
    if (blob) found.set(key, blob);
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
    ? await unpackProject(file, ...(await roomToOpen())).catch(() => null)
    : null;
  for (const [id, link] of links) {
    const { part } = link;
    let blob: Blob | null | undefined = null;
    if (part.kind === 'whole') {
      blob = new Blob([file], { type: file.type || link.type });
    } else if (part.kind === 'raw') {
      blob = await rawCameraData(file).catch(() => null);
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
