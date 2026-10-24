import {
  blendIfToPsd,
  blendToPsd,
  globalLightOf,
  type PsdExportLayer,
  type PsdExportSmart,
  type PsdLayer,
  type PsdLinkedFile,
  type PsdPlaced,
  psdExportPlan,
  shapeToPsd,
  smartCorners,
  smartCrop,
  smartFiltersToPsd,
  styleToPsd,
} from '@photo/doc';
import {
  type BakeReport,
  type PsdChannel,
  renderEngine,
  type Size,
  withPsdChannels,
} from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { stripExtension } from '../../../shared/lib/format';
import { pixelsOf } from './pixels';

/*
 * A photo as a Photoshop file (F4a): doc plans each layer
 * (`psdExportPlan`), the render worker draws each one alone and cut to what
 * it drew (the `bake` request, as merging layers does), and ag-psd, loaded
 * from the CDN, writes them with how each mixes, its layer effects and the
 * whole picture. A layer with layers in it can be a group of the file.
 * A layer moved as a whole goes in as a smart object over its pixels: the
 * file it holds is what is on it drawn unmoved, a PNG cut to what its box
 * shows, at the corners its transform takes it to; with the filter layers
 * over it as its smart filters when it is the one layer in a layer of them.
 * The saved selections go in as its alpha channels, which ag-psd leaves
 * out: drawn as masks by the worker and added to the bytes it wrote.
 */

const boxOf = (report: BakeReport) => ({
  left: report.x,
  top: report.y,
  right: report.x + report.width,
  bottom: report.y + report.height,
});

/** A PNG of the part `crop` (pixels of the picture) of what a bake drew. */
async function cutOut(
  report: BakeReport,
  crop: { x: number; y: number; width: number; height: number },
): Promise<Uint8Array> {
  const pixels = await pixelsOf(report.blob, crop, {
    x: report.x - crop.x,
    y: report.y - crop.y,
  });
  const canvas = new OffscreenCanvas(crop.width, crop.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.putImageData(pixels, 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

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
  const linkedFiles: PsdLinkedFile[] = [];
  /** A moved layer's smart object: the file it holds, and where it goes. */
  const placed = async (
    name: string,
    smart: PsdExportSmart,
  ): Promise<PsdPlaced | null> => {
    const report = await renderEngine.bake(photoId, smart.plan);
    if (!report) return null;
    const crop = smartCrop(smart, report.frame, report);
    if (!crop) return null;
    const id = crypto.randomUUID();
    linkedFiles.push({
      id,
      name: `${name}.png`,
      type: 'png ',
      data: await cutOut(report, crop),
    });
    const filter =
      smart.filters && smartFiltersToPsd(smart.filters, report.frame);
    return {
      id,
      type: 'raster',
      transform: smartCorners(smart, report.frame, crop),
      width: crop.width,
      height: crop.height,
      ...(filter ? { filter } : {}),
    };
  };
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
      if (layer.adjustment) {
        // Photoshop draws it from what is under it: no pixels of its own.
        written.push({
          name: layer.name,
          opacity: layer.opacity / 100,
          blendMode: blendToPsd(layer.blend),
          hidden: layer.hidden,
          adjustment: layer.adjustment,
        });
        continue;
      }
      const report = await renderEngine.bake(photoId, layer.plan);
      if (!report) continue;
      frame = report.frame;
      const placedLayer = layer.smart
        ? await placed(layer.name, layer.smart)
        : null;
      written.push({
        name: layer.name,
        ...boxOf(report),
        opacity: layer.opacity / 100,
        blendMode: blendToPsd(layer.blend),
        hidden: layer.hidden,
        ...(layer.style
          ? { effects: styleToPsd(layer.style, report.frame) }
          : {}),
        ...(layer.style?.fill !== undefined
          ? { fillOpacity: layer.style.fill / 100 }
          : {}),
        ...(layer.blendIf
          ? { blendingRanges: blendIfToPsd(layer.blendIf) }
          : {}),
        ...(layer.knockout ? { knockout: true } : {}),
        // A shape layer: Photoshop draws it from these, its pixels too.
        ...(layer.shape ? (shapeToPsd(layer.shape, report.frame) ?? {}) : {}),
        ...(placedLayer ? { placedLayer } : {}),
        imageData: await pixelsOf(report.blob, report),
      });
    }
    return written;
  };
  const children = await write(plan.layers);
  const composite = await renderEngine.bake(photoId, plan.composite);
  const size = composite?.frame ?? frame ?? layerFrame(photo);
  const channels: PsdChannel[] = [];
  for (const channel of plan.channels) {
    const data = new Uint8Array(size.width * size.height);
    const mask = await renderEngine.area(photoId, channel.area);
    if (mask) {
      const { data: rgba } = await pixelsOf(mask.blob, size);
      for (let p = 0; p < data.length; p++) data[p] = rgba[p * 4 + 3];
    }
    channels.push({ name: channel.name, data });
  }
  const bytes = withPsdChannels(
    library.writePsdUint8Array({
      ...size,
      // The light its effects using the document's share.
      imageResources: {
        globalAngle: globalLightOf(photo).angle,
        globalAltitude: globalLightOf(photo).altitude,
      },
      children,
      ...(linkedFiles.length ? { linkedFiles } : {}),
      imageData: composite
        ? await pixelsOf(composite.blob, size, {
            x: composite.x,
            y: composite.y,
          })
        : new ImageData(size.width, size.height),
    }),
    channels,
  );
  return {
    blob: new Blob([new Uint8Array(bytes)], {
      type: 'image/vnd.adobe.photoshop',
    }),
    name: `${stripExtension(photo.name)}.psd`,
  };
}
