import {
  blendIfToPsd,
  blendToPsd,
  globalLightOf,
  type PsdExportLayer,
  type PsdExportSmart,
  type PsdLayer,
  type PsdLinkedFile,
  type PsdPlaced,
  patternPictures,
  patternsToWrite,
  psdExportPlan,
  shapeToPsd,
  smartCorners,
  smartCrop,
  smartFiltersToPsd,
  styleToPsd,
  withoutBlack,
  withoutInks,
} from '@photo/doc';
import {
  type BakeReport,
  type DeepPsdLayer,
  deepenPsd,
  encodePsd,
  type FloatPicture,
  type InflateAtMost,
  outputBitsOf,
  PSD,
  PSD_SIDE,
  type PsdChannel,
  readFloatTiff,
  renderEngine,
  type Size,
  withPsdChannels,
} from '@photo/engine';
import {
  areaPixels,
  assetBlob,
  layerFrame,
  type Photo,
  pixelsOf,
  spotPlates,
  usePhotoStore,
} from '../../../entities/photo';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { stripExtension } from '../../../shared/lib/format';
import { pixelFileData } from '../../../shared/lib/pixel-file';
import { type Smaller, sixteenBitCut } from '../../../shared/lib/smaller';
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
 * Patterns go in by name, one repeat of each kept in the file.
 * Spot colors go in as spot channels, out of the layers.
 * The saved selections go in as its alpha channels, which ag-psd leaves
 * out: drawn as masks by the worker and added to the bytes it wrote.
 *
 * At 16 or 32 bits a channel (Photoshop's 16 and 32 Bits/Channel: the
 * output layer's bit depth, or what an agent asks), ag-psd still writes
 * the file, at 8 bits (all it writes), and the engine makes it deeper
 * (`deepenPsd`): everything it says stays, and every layer, the whole
 * picture and the alpha channels take the worker's floats (its float
 * TIFFs, read here, inflated by the file workers) in place of their
 * bytes; a smart object holds a Photoshop file of that depth. A 16-bit
 * file holds 0–1 a sample: what is past it is cut, and said so.
 */

/** The color a layer is marked with, for Photoshop's Layers panel. */
const marked = ({ mark }: PsdExportLayer) => (mark ? { layerColor: mark } : {});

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

/** A float TIFF the worker drew: its floats, every bit as made (a mask's one sample). */
const floatsOfFile = (blob: Blob) => readFloatTiff(blob, onFiles);

/**
 * `drawn` (RGBA floats, `width` wide) laid at `at` on a clear picture of
 * `size`: only the part on it.
 */
function floatsOn(
  drawn: { width: number; height: number; data: Float32Array },
  size: Size,
  at: { x: number; y: number },
): FloatPicture {
  const data = new Float32Array(size.width * size.height * 4);
  const left = Math.max(0, at.x);
  const right = Math.min(size.width, at.x + drawn.width);
  const top = Math.max(0, at.y);
  const bottom = Math.min(size.height, at.y + drawn.height);
  for (let y = top; right > left && y < bottom; y++) {
    const from = ((y - at.y) * drawn.width + (left - at.x)) * 4;
    data.set(
      drawn.data.subarray(from, from + (right - left) * 4),
      (y * size.width + left) * 4,
    );
  }
  return { width: size.width, height: size.height, data };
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

/** The pictures the photo's layers repeat as patterns, whole, by asset. */
async function patternsOf(ids: readonly string[]) {
  const pictures = new Map<string, ImageData>();
  for (const id of ids) {
    const blob = assetBlob(id);
    if (!blob) continue;
    pictures.set(id, await pixelFileData(blob, true));
  }
  return pictures;
}

/** The bits a channel the photo's Photoshop file is at: `asked`, else its output layer's bit depth. */
function bitsFor(photo: Photo, asked?: PsdBits): PsdBits {
  if (asked) return asked;
  const depth = outputSettingsOf(photo)?.depth;
  return outputBitsOf(
    PSD,
    depth === 8 || depth === 16 || depth === 32 ? depth : 'auto',
  ).bits;
}

/** Any color or alpha past 0–1: what a 16-bit file cuts. */
const past01 = (data: Float32Array) => data.some((v) => !(v >= 0 && v <= 1));

/**
 * The photo as a Photoshop file (.psd), full size: a layer for each layer,
 * at `bits` a channel (else its output layer's bit depth). `smaller` says
 * what a 16-bit file cut.
 */
export async function psdFile(
  photoId: string,
  bits?: PsdBits,
): Promise<{ blob: Blob; name: string; smaller?: Smaller }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const depth = bitsFor(photo, bits);
  const deep = depth !== 8;
  // Inks of their own go in as spot channels, which Photoshop shows over
  // the layers and prints on their plates: those are without them.
  const printed = withoutInks(photo);
  const plan = psdExportPlan(printed ?? photo);
  const library = await loadAgPsd();
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  const { patterns, use } = patternsToWrite(
    await patternsOf(patternPictures(plan.layers)),
  );
  let frame: Size | null = null;
  const linkedFiles: PsdLinkedFile[] = [];
  /** At 16 or 32 bits: each pixel layer's floats, by the layer id it is written with. */
  const deepLayers = new Map<number, DeepPsdLayer>();
  let cut = false;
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
    if (deep) {
      // A Photoshop file of the same depth: nothing of it cut to 8 bits.
      const content = floatsOn(await floatsOfFile(report.blob), crop, {
        x: report.x - crop.x,
        y: report.y - crop.y,
      });
      cut ||= depth === 16 && past01(content.data);
      linkedFiles.push({
        id,
        name: `${name}.psd`,
        type: '8BPS',
        // ag-psd holds a file it embeds as bytes.
        data: new Uint8Array(
          await (
            await encodePsd(content, { depth, pack: renderEngine.deflate })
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
  /** The file's layers for `layers`, groups with theirs in them. */
  const write = async (layers: PsdExportLayer[]): Promise<PsdLayer[]> => {
    const written: PsdLayer[] = [];
    for (const layer of layers) {
      if (layer.children) {
        written.push({
          name: layer.name,
          ...marked(layer),
          opened: !layer.folded,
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
          ...marked(layer),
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
      let id: number | undefined;
      if (deep) {
        id = deepLayers.size + 1;
        const floats = await floatsOfFile(report.blob);
        cut ||= depth === 16 && past01(floats.data);
        deepLayers.set(id, {
          picture: floats,
          left: report.x,
          top: report.y,
        });
      }
      written.push({
        name: layer.name,
        ...marked(layer),
        ...(id === undefined ? {} : { id }),
        ...boxOf(report),
        opacity: layer.opacity / 100,
        blendMode: blendToPsd(layer.blend),
        hidden: layer.hidden,
        ...(layer.style
          ? { effects: styleToPsd(layer.style, report.frame, use) }
          : {}),
        ...(layer.style?.fill !== undefined
          ? { fillOpacity: layer.style.fill / 100 }
          : {}),
        ...(layer.blendIf
          ? { blendingRanges: blendIfToPsd(layer.blendIf) }
          : {}),
        ...(layer.knockout ? { knockout: true } : {}),
        ...(layer.clipping ? { clipping: true } : {}),
        // A shape layer: Photoshop draws it from these, its pixels too.
        ...(layer.shape
          ? (shapeToPsd(layer.shape, report.frame, use) ?? {})
          : {}),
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
  const alphas: Float32Array[] = [];
  for (const channel of plan.channels) {
    const data = new Uint8Array(size.width * size.height);
    const alpha = new Float32Array(size.width * size.height);
    const mask = await areaPixels(photoId, channel.area);
    if (mask) {
      const { data: rgba } = await pixelsOf(mask.blob, size);
      for (let p = 0; p < data.length; p++) data[p] = rgba[p * 4 + 3];
      if (deep) {
        // The mask's one sample, as it was drawn.
        const drawn = await floatsOfFile(mask.blob);
        const spread = new Float32Array(drawn.width * drawn.height * 4);
        for (let p = 0; p < drawn.width * drawn.height; p++) {
          spread[p * 4 + 3] = drawn.data[p * drawn.samples + drawn.samples - 1];
        }
        const on = floatsOn(
          { width: drawn.width, height: drawn.height, data: spread },
          size,
          { x: 0, y: 0 },
        );
        for (let p = 0; p < alpha.length; p++) alpha[p] = on.data[p * 4 + 3];
      }
    }
    channels.push({ name: channel.name, data });
    alphas.push(alpha);
  }
  const inked =
    printed && (await spotPlates(withoutBlack(photo), async () => size));
  for (const { name, cmyk, data } of inked?.plates ?? []) {
    channels.push({ name, data, spot: cmyk });
    // As the file keeps a plate: black where there is ink.
    alphas.push(Float32Array.from(data, (amount) => 1 - amount / 255));
  }
  const ppi = photo.layout?.ppi;
  const eightBit = withPsdChannels(
    library.writePsdUint8Array(
      {
        ...size,
        // The light its effects using the document's share.
        imageResources: {
          globalAngle: globalLightOf(photo).angle,
          globalAltitude: globalLightOf(photo).altitude,
          ...(ppi
            ? {
                resolutionInfo: {
                  horizontalResolution: ppi,
                  horizontalResolutionUnit: 'PPI',
                  widthUnit: 'Inches',
                  verticalResolution: ppi,
                  verticalResolutionUnit: 'PPI',
                  heightUnit: 'Inches',
                },
              }
            : {}),
        },
        children,
        ...(linkedFiles.length ? { linkedFiles } : {}),
        ...(patterns.length ? { patterns } : {}),
        imageData: composite
          ? await pixelsOf(composite.blob, size, {
              x: composite.x,
              y: composite.y,
            })
          : new ImageData(size.width, size.height),
      },
      // Past 30,000 px a side, the large document format (up to 300,000).
      { psb: Math.max(size.width, size.height) > PSD_SIDE },
    ),
    channels,
  );
  // A deep file is a Blob of its parts: past 2 GB, more than one buffer holds.
  let file = new Blob([new Uint8Array(eightBit)], { type: PSD });
  if (deep) {
    const whole = composite
      ? floatsOn(await floatsOfFile(composite.blob), size, {
          x: composite.x,
          y: composite.y,
        })
      : floatsOn({ width: 0, height: 0, data: new Float32Array() }, size, {
          x: 0,
          y: 0,
        });
    cut ||= depth === 16 && past01(whole.data);
    file = await deepenPsd(
      eightBit,
      { depth, layers: deepLayers, composite: whole, alphas },
      // Deflated and inflated by the engine's file workers (RT-143).
      renderEngine.deflate,
      inflateOnFiles,
    );
  }
  return {
    blob: file,
    name: `${stripExtension(photo.name)}.psd`,
    ...(cut ? { smaller: sixteenBitCut() } : {}),
  };
}
