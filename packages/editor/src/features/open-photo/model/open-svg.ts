import { importSvgLayers, setMeasure, svgPictures } from '@photo/doc';
import {
  MAX_CANVAS,
  readSvg,
  type Size,
  type SvgDrawing,
  type Unit,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  layerFrame,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { svgCanvas } from '../lib/svg-canvas';
import { openClearPhoto } from './clear-photo';

/*
 * SVG files come in as layers, not as a picture: on a blank canvas the
 * drawing's size (Illustrator's Open), or on a photo already open (Place).
 * The engine reads the file (`readSvg`); doc makes the layers.
 */

/** An SVG file, by its type or its name. */
export const isSvgFile = (file: File) =>
  file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);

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

export const picturesIn = (drawing: SvgDrawing) => svgPictures(drawing);

const baseName = (name: string) =>
  name.replace(/\.(svg|dxf)$/i, '').trim() || 'Drawing';

export type SvgOpened = {
  photoId: string;
  /** The layers made, one per group of the drawing. */
  layerIds: string[];
  /** What did not come in, in plain words. */
  skipped: string[];
  /**
   * The drawing's own size, when a canvas holds less yet and it opened
   * smaller, its vectors scaled to fit (`svgCanvas`); null when it opened
   * its own size.
   */
  fitted?: Size | null;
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
      frame: layerFrame(photo),
      name: baseName(svg.name),
      assets,
    }),
  );
  return made ? { photoId, ...made, skipped: drawing.skipped } : null;
}

/**
 * An SVG file opened as a new photo: a see-through canvas the drawing's
 * size (at least 1000 px on its long side, at most a canvas's: `fitted`
 * says when) with the drawing on it as layers. Throws when the text is
 * not SVG.
 */
export const openSvg = (svg: {
  name: string;
  text: string;
  from?: File;
}): Promise<SvgOpened> => openDrawing(readSvg(svg.text), svg);

/** A drawing read from a file opened as a new photo (`openSvg`); `measured` is how it is measured, where the file says. */
export async function openDrawing(
  drawing: SvgDrawing,
  svg: { name: string; from?: File },
  measured?: { ppi: number; units: Unit },
): Promise<SvgOpened> {
  const name = baseName(svg.name);
  const canvas = svgCanvas(drawing);
  const photo = await openClearPhoto(canvas, name);
  const assets = svgAssets(picturesIn(drawing), svg.from);
  const made = usePhotoStore.getState().openWith(photo.id, (now) => {
    const edit = importSvgLayers(now, drawing, {
      frame: { width: now.source.width, height: now.source.height },
      name,
      assets,
    });
    const layout = measured && setMeasure(now, measured)?.layout;
    return edit && { ...edit, ...(layout ? { layout } : {}) };
  });
  return {
    photoId: photo.id,
    layerIds: made?.layerIds ?? [],
    skipped: drawing.skipped,
    fitted: canvas.fitted,
  };
}

/** Tells the person a drawing opened smaller than its own size (`fitted`), and why. */
export function announceFitted(name: string, fitted: Size | null | undefined) {
  if (!fitted) return;
  toast.add({
    type: 'info',
    title: translate('{name} opened smaller', { name: shortenMiddle(name) }),
    description: translate(
      'It is {width} × {height} px, and a canvas holds {most} px a side for now. Its vectors are all there, scaled to fit.',
      {
        width: Math.round(fitted.width),
        height: Math.round(fitted.height),
        most: MAX_CANVAS,
      },
    ),
    timeout: 8000,
  });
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
      announceFitted(file.name, opened.fitted);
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
