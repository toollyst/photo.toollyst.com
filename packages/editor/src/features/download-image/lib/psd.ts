import {
  blendIfToPsd,
  blendToPsd,
  type PsdExportLayer,
  type PsdLayer,
  type PsdPixels,
  psdExportPlan,
  styleToPsd,
} from '@photo/doc';
import { type BakeReport, renderEngine, type Size } from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { stripExtension } from '../../../shared/lib/format';

/*
 * A photo as a Photoshop file (F4a): doc plans each layer
 * (`psdExportPlan`), the render worker draws each one alone and cut to what
 * it drew (the `bake` request, as merging layers does), and ag-psd, loaded
 * from the CDN, writes them with how each mixes, its layer effects and the
 * whole picture. A layer with layers in it can be a group of the file.
 */

/** A PNG the worker drew as RGBA bytes, unpremultiplied. */
async function pixelsOf(blob: Blob, size: Size, at = { x: 0, y: 0 }) {
  const bitmap = await createImageBitmap(blob, {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.drawImage(bitmap, at.x, at.y);
  bitmap.close();
  return context.getImageData(0, 0, size.width, size.height) as PsdPixels;
}

const boxOf = (report: BakeReport) => ({
  left: report.x,
  top: report.y,
  right: report.x + report.width,
  bottom: report.y + report.height,
});

/** The photo as a Photoshop file (.psd), full size: a layer for each layer. */
export async function psdFile(
  photoId: string,
): Promise<{ blob: Blob; name: string }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const plan = psdExportPlan(photo);
  const library = await loadAgPsd();
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  let frame: Size | null = null;
  /** The file's layers for `layers`, groups with theirs in them. */
  const write = async (layers: PsdExportLayer[]): Promise<PsdLayer[]> => {
    const written: PsdLayer[] = [];
    for (const layer of layers) {
      if (layer.children) {
        written.push({
          name: layer.name,
          opacity: layer.opacity / 100,
          blendMode: blendToPsd(layer.blend),
          hidden: layer.hidden,
          children: await write(layer.children),
        });
        continue;
      }
      const report = await renderEngine.bake(photoId, layer.plan);
      if (!report) continue;
      frame = report.frame;
      written.push({
        name: layer.name,
        ...boxOf(report),
        opacity: layer.opacity / 100,
        blendMode: blendToPsd(layer.blend),
        hidden: layer.hidden,
        ...(layer.style
          ? { effects: styleToPsd(layer.style, report.frame) }
          : {}),
        ...(layer.blendIf
          ? { blendingRanges: blendIfToPsd(layer.blendIf) }
          : {}),
        imageData: await pixelsOf(report.blob, report),
      });
    }
    return written;
  };
  const children = await write(plan.layers);
  const composite = await renderEngine.bake(photoId, plan.composite);
  const size = composite?.frame ?? frame ?? layerFrame(photo);
  const bytes = library.writePsdUint8Array({
    ...size,
    children,
    imageData: composite
      ? await pixelsOf(composite.blob, size, { x: composite.x, y: composite.y })
      : new ImageData(size.width, size.height),
  });
  return {
    blob: new Blob([new Uint8Array(bytes)], {
      type: 'image/vnd.adobe.photoshop',
    }),
    name: `${stripExtension(photo.name)}.psd`,
  };
}
