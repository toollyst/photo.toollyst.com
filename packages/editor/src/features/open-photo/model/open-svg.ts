import { readSvg, type Size, type SvgDrawing } from '@photo/engine';
import { importSvgLayers } from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  inputAt,
  type Photo,
  setAssetOrigin,
  stepZone,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { openClearPhoto } from './clear-photo';

/*
 * SVG files come in as layers, not as a picture: on a blank canvas the
 * drawing's size (Illustrator's Open), or on a photo already open (Place).
 * The engine reads the file (`readSvg`); engine-director makes the layers.
 */

/** An SVG file, by its type or its name. */
export const isSvgFile = (file: File) =>
  file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

/** A drawing smaller than this on its long side opens bigger: vectors stay sharp. */
const MIN_LONG_SIDE = 1000;
/** And no bigger than this, as a new canvas. */
const MAX_LONG_SIDE = 4096;

/** The canvas a drawing opens on: its own proportions, a useful size. */
function canvasSize(drawing: SvgDrawing): Size {
  const long = Math.max(drawing.width, drawing.height);
  const scale =
    long < MIN_LONG_SIDE
      ? MIN_LONG_SIDE / long
      : long > MAX_LONG_SIDE
        ? MAX_LONG_SIDE / long
        : 1;
  return {
    width: Math.max(1, Math.round(drawing.width * scale)),
    height: Math.max(1, Math.round(drawing.height * scale)),
  };
}

/** A picture inside the file (a data: address) as a file; null for other kinds. */
export function svgPicture(href: string): Blob | null {
  const match = /^data:([^;,]*)((?:;[^;,]*)*),([\s\S]*)$/.exec(href);
  if (!match) return null;
  const type = match[1].toLowerCase();
  if (!/^image\/(png|jpeg|webp|gif)$/.test(type)) return null;
  try {
    const bytes = /;base64/i.test(match[2])
      ? Uint8Array.from(atob(match[3].replace(/\s/g, '')), (char) =>
          char.charCodeAt(0),
        )
      : new TextEncoder().encode(decodeURIComponent(match[3]));
    return new Blob([bytes], { type });
  } catch {
    return null;
  }
}

/**
 * The pictures of a drawing kept as assets, by their address in the file.
 * `from`: the person's file the drawing is, where its work finds them again
 * (the `index`th distinct address).
 */
export function svgAssets(
  hrefs: string[],
  from?: File,
): Record<string, string> {
  const assets: Record<string, string> = {};
  for (const [index, href] of [...new Set(hrefs)].entries()) {
    const blob = svgPicture(href);
    if (!blob) continue;
    assets[href] = addAsset(blob);
    if (from) {
      setAssetOrigin(assets[href], {
        file: from,
        part: { kind: 'svg', index },
      });
    }
  }
  return assets;
}

export const picturesIn = (drawing: SvgDrawing) =>
  drawing.groups.flatMap((group) =>
    group.items.flatMap((item) => (item.type === 'image' ? [item.href] : [])),
  );

const baseName = (name: string) =>
  name.replace(/\.svg$/i, '').trim() || 'Drawing';

/** The picture a photo's layers draw on, after its crops and resizes. */
function frameOf(photo: Photo): Size {
  const results = usePhotoStore.getState().results[photo.id];
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  const { width, height } = inputAt(
    photo,
    results,
    first < 0 ? photo.steps.length : first,
  );
  return { width, height };
}

export type SvgOpened = {
  photoId: string;
  /** The layers made, one per group of the drawing. */
  layerIds: string[];
  /** What did not come in, in plain words. */
  skipped: string[];
};

/**
 * An SVG file's drawing put on an open photo as layers on top, fitted in
 * and centred: one undo. Throws when the text is not SVG; null when
 * nothing in it could come in.
 */
export function putSvgOnPhoto(
  photoId: string,
  svg: { name: string; text: string; from?: File },
): SvgOpened | null {
  const drawing = readSvg(svg.text);
  const assets = svgAssets(picturesIn(drawing), svg.from);
  const made = usePhotoStore.getState().edit(photoId, (photo) =>
    importSvgLayers(photo, drawing, {
      frame: frameOf(photo),
      name: baseName(svg.name),
      assets,
    }),
  );
  return made ? { photoId, ...made, skipped: drawing.skipped } : null;
}

/**
 * An SVG file opened as a new photo: a see-through canvas the drawing's
 * size (at least 1000 px on its long side) with the drawing on it as
 * layers. Throws when the text is not SVG.
 */
export async function openSvg(svg: {
  name: string;
  text: string;
  from?: File;
}): Promise<SvgOpened> {
  const drawing = readSvg(svg.text);
  const name = baseName(svg.name);
  const photo = await openClearPhoto(canvasSize(drawing), name);
  const assets = svgAssets(picturesIn(drawing), svg.from);
  const made = usePhotoStore.getState().edit(photo.id, (now) =>
    importSvgLayers(now, drawing, {
      frame: { width: now.source.width, height: now.source.height },
      name,
      assets,
    }),
  );
  return {
    photoId: photo.id,
    layerIds: made?.layerIds ?? [],
    skipped: drawing.skipped,
  };
}

/** Tells the person what of a file did not come in. */
export function announceSkipped(name: string, skipped: string[]) {
  if (!skipped.length) return;
  toast.add({
    type: 'info',
    title: translate('Some of {name} did not come in', {
      name: shortenMiddle(name),
    }),
    description: skipped.map((part) => translate(part)).join(' · '),
    timeout: 8000,
  });
}

/** Opens SVG files as new photos with their layers. Returns their photo ids. */
export async function openSvgFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    try {
      const opened = await openSvg({
        name: file.name,
        text: await file.text(),
        from: file,
      });
      ids.push(opened.photoId);
      announceSkipped(file.name, opened.skipped);
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: translate('It is not an SVG file, or it is damaged.'),
      });
    }
  }
  return ids;
}
