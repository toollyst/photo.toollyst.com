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
  SKELETON_SIZE,
  shapeToPsd,
  skeletonChannels,
  skeletonPicture,
  skeletonShape,
  smartCorners,
  smartCrop,
  smartFiltersToPsd,
  styleToPsd,
} from '@photo/doc';
import {
  type BakeReport,
  type DeepPsdLayer,
  deepenPsd,
  encodePsd,
  type FloatRows,
  floatTiffRows,
  type InflateAtMost,
  outputBitsOf,
  PSD,
  PSD_SIDE,
  type PsdChannel,
  placedRows,
  renderEngine,
  type Size,
  solidInBytes,
  withPsdChannels,
} from '@photo/engine';

import {
  drawArea,
  drawBake,
  gatherNotDrawn,
  layerFrame,
  type NotDrawn,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { stripExtension } from '../../../shared/lib/format';
import { type Smaller, sixteenBitCut } from '../../../shared/lib/smaller';
import { pixelsOf } from './pixels';
import { outputSettingsOf } from './save-for';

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
 *
 * At 16 or 32 bits a channel (Photoshop's 16 and 32 Bits/Channel: the
 * output layer's bit depth, or what an agent asks), ag-psd still writes
 * the file, but a skeleton of it (`doc`'s `psd-skeleton.ts`): everything
 * the document says, with no pixels. The engine puts them in (`deepenPsd`):
 * every layer, the whole picture and the alpha channels from the worker's
 * floats (its float TIFFs), a band of rows at a time, inflated and
 * deflated by the file workers, so what is held does not grow with the
 * picture or the layers. A smart object holds a Photoshop file of that
 * depth. A 16-bit file holds 0–1 a sample: what is past it is cut, and
 * said so.
 */

/** Bits a channel a Photoshop file holds. */
type PsdBits = 8 | 16 | 32;

const boxOf = (report: BakeReport) => ({
  left: report.x,
  top: report.y,
  right: report.x + report.width,
  bottom: report.y + report.height,
});

/** zlib inflated by the engine's file workers, never on this thread (RT-143). */
const onFiles: InflateAtMost = async (bytes, most) => {
  const out = await renderEngine.inflate(new Blob([bytes as BlobPart]), {
    most,
  });
  if (!out) throw new Error('A drawn layer’s file is damaged.');
  return new Uint8Array(await out.arrayBuffer());
};

/** zlib inflated by the engine's file workers, however large (a channel of the 8-bit file). */
async function inflateOnFiles(bytes: Uint8Array): Promise<Uint8Array> {
  const out = await renderEngine.inflate(new Blob([bytes as BlobPart]));
  if (!out) throw new Error('A Photoshop channel is damaged.');
  return new Uint8Array(await out.arrayBuffer());
}

/** A clear picture, one float a pixel or four: what nothing was drawn on. */
const clearRows = (size: Size, samples = 4): FloatRows => ({
  ...size,
  rows: (_top, rows) => new Float32Array(size.width * rows * samples),
});

/** A saved selection's file as an alpha channel of `size`: one float a pixel, clear past it. */
async function alphaRows(file: Blob, size: Size): Promise<FloatRows> {
  const drawn = await floatTiffRows(file, onFiles);
  const { samples } = drawn;
  const on = placedRows(drawn, size, { x: 0, y: 0 }, samples);
  if (samples === 1) return on;
  return {
    ...size,
    async rows(top, rows) {
      const floats = await on.rows(top, rows);
      return Float32Array.from(
        { length: size.width * rows },
        (_, p) => floats[p * samples + samples - 1],
      );
    },
  };
}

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

/**
 * The bits a channel the photo's Photoshop file is at: `asked`, else its
 * output layer's bit depth, Auto the bits of the file the photo came from.
 */
function bitsFor(photo: Photo, asked?: PsdBits): PsdBits {
  if (asked) return asked;
  const depth = outputSettingsOf(photo)?.depth;
  return outputBitsOf(
    PSD,
    depth === 8 || depth === 16 || depth === 32 ? depth : 'auto',
    false,
    photo.sourceBits,
  ).bits;
}

/** Any color or alpha past 0–1: what a 16-bit file cuts. */
const past01 = (data: Float32Array) => data.some((v) => !(v >= 0 && v <= 1));

/** `source`, with `cut` told of the first band a 16-bit file cuts. */
function watched(source: FloatRows, cut: () => void): FloatRows {
  let told = false;
  return {
    width: source.width,
    height: source.height,
    async rows(top, rows) {
      const floats = await source.rows(top, rows);
      if (!told && past01(floats)) {
        told = true;
        cut();
      }
      return floats;
    },
  };
}

/**
 * The photo as a Photoshop file (.psd), full size: a layer for each layer,
 * at `bits` a channel (else its output layer's bit depth). `smaller` says
 * what a 16-bit file cut.
 */
export async function psdFile(
  photoId: string,
  bits?: PsdBits,
): Promise<{
  blob: Blob;
  name: string;
  smaller?: Smaller;
  /** Its layers, hidden ones too, that couldn't be drawn. */
  notIn: NotDrawn[];
}> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const depth = bitsFor(photo, bits);
  const deep = depth !== 8;
  const apart = gatherNotDrawn(photo);
  const plan = psdExportPlan(photo);
  const library = await loadAgPsd();
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  let frame: Size | null = null;
  const linkedFiles: PsdLinkedFile[] = [];
  /** At 16 or 32 bits: each pixel layer's floats, by the layer id it is written with. */
  const deepLayers = new Map<number, DeepPsdLayer>();
  let cut = false;
  /** A picture as it goes into the deep file, noticing what 16 bits cut. */
  const noticed = (source: FloatRows) =>
    depth === 16
      ? watched(source, () => {
          cut = true;
        })
      : source;
  /** A moved layer's smart object: the file it holds, and where it goes. */
  const placed = async (
    name: string,
    smart: PsdExportSmart,
  ): Promise<PsdPlaced | null> => {
    const report = await drawBake(photoId, smart.plan, apart.failed);
    if (!report) return null;
    const crop = smartCrop(smart, report.frame, report);
    if (!crop) return null;
    const id = crypto.randomUUID();
    if (deep) {
      // A Photoshop file of the same depth: nothing of it cut to 8 bits.
      const content = placedRows(
        await floatTiffRows(report.blob, onFiles),
        crop,
        { x: report.x - crop.x, y: report.y - crop.y },
      );
      linkedFiles.push({
        id,
        name: `${name}.psd`,
        type: '8BPS',
        // ag-psd holds a file it embeds as bytes.
        data: new Uint8Array(
          await (
            await encodePsd(noticed(content), {
              depth,
              deflater: renderEngine.deflater,
            })
          ).arrayBuffer(),
        ),
      });
    } else {
      linkedFiles.push({
        id,
        name: `${name}.png`,
        type: 'png ',
        data: await cutOut(report, crop),
      });
    }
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
  /** The file's layers for `layers`, groups with theirs in them; `first`: the file starts with them. */
  const write = async (
    layers: PsdExportLayer[],
    first = false,
  ): Promise<PsdLayer[]> => {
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
      const report = await drawBake(photoId, layer.plan, apart.failed);
      if (!report) continue;
      frame = report.frame;
      const placedLayer = layer.smart
        ? await placed(layer.name, layer.smart)
        : null;
      const shape = layer.shape && shapeToPsd(layer.shape, report.frame);
      let pixels: Pick<PsdLayer, 'id' | 'rawData' | 'imageData'>;
      if (deep) {
        const id = deepLayers.size + 1;
        const picture = await floatTiffRows(report.blob, onFiles);
        const opaque =
          first && !written.length && (await solidInBytes(picture));
        deepLayers.set(id, {
          picture: noticed(picture),
          left: report.x,
          top: report.y,
        });
        pixels = { id, rawData: skeletonChannels(opaque) };
      } else {
        pixels = { imageData: await pixelsOf(report.blob, report) };
      }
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
        ...(shape ? (deep ? skeletonShape(shape, report.frame) : shape) : {}),
        ...(placedLayer ? { placedLayer } : {}),
        ...pixels,
      });
    }
    return written;
  };
  const children = await write(plan.layers, true);
  const composite = await drawBake(photoId, plan.composite, apart.failed);
  const size = composite?.frame ?? frame ?? layerFrame(photo);
  const channels: PsdChannel[] = [];
  const alphas: FloatRows[] = [];
  for (const channel of plan.channels) {
    const mask = await drawArea(photoId, channel.area);
    if (deep) {
      // Its name and place in the skeleton; the mask's one sample, as it
      // was drawn, goes in after.
      channels.push({ name: channel.name, data: new Uint8Array(1) });
      alphas.push(mask ? await alphaRows(mask.blob, size) : clearRows(size, 1));
      continue;
    }
    const data = new Uint8Array(size.width * size.height);
    if (mask) {
      const { data: rgba } = await pixelsOf(mask.blob, size);
      for (let p = 0; p < data.length; p++) data[p] = rgba[p * 4 + 3];
    }
    channels.push({ name: channel.name, data });
  }
  const at = { x: composite?.x ?? 0, y: composite?.y ?? 0 };
  const whole = !deep
    ? null
    : composite
      ? placedRows(await floatTiffRows(composite.blob, onFiles), size, at)
      : clearRows(size);
  const eightBit = withPsdChannels(
    library.writePsdUint8Array(
      {
        ...(whole ? SKELETON_SIZE : size),
        // The light its effects using the document's share.
        imageResources: {
          globalAngle: globalLightOf(photo).angle,
          globalAltitude: globalLightOf(photo).altitude,
        },
        children,
        ...(linkedFiles.length ? { linkedFiles } : {}),
        imageData: whole
          ? skeletonPicture(await solidInBytes(whole))
          : composite
            ? await pixelsOf(composite.blob, size, at)
            : new ImageData(size.width, size.height),
      },
      // Past 30,000 px a side, the large document format (up to 300,000).
      { psb: Math.max(size.width, size.height) > PSD_SIDE },
    ),
    channels,
  );
  // A deep file is a Blob of its parts: past 2 GB, more than one buffer holds.
  const file = whole
    ? await deepenPsd(
        eightBit,
        {
          depth: depth === 32 ? 32 : 16,
          size,
          layers: deepLayers,
          composite: noticed(whole),
          alphas,
        },
        // Deflated and inflated by the engine's file workers (RT-143).
        renderEngine.deflater,
        inflateOnFiles,
      )
    : new Blob([new Uint8Array(eightBit)], { type: PSD });
  return {
    blob: file,
    name: `${stripExtension(photo.name)}.psd`,
    notIn: apart.layers(),
    ...(cut ? { smaller: sixteenBitCut() } : {}),
  };
}
