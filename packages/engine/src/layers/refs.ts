import {
  type Area,
  areaAssets,
  areaLayerIds,
  areaUsesModel,
} from '../core/area/area';
import { patternArtId } from '../core/paint/pattern-tiling';
import { mixFonts } from '../core/text/font-mix';
import type { LayerData, Stroke } from '../core/types';
import type { StepJob } from '../render/protocol';
import { tipAssets } from '../render/strokes/brush-tips';
import type { PropSet } from '../schema';
import { brushArtIds, graphArtIds, threeDArtIds } from './brushes';
import { isMaskable, layerSchema } from './define';
import { getLayerSpec } from './index';
import { faceArtIds, facePictureIds } from './live-paint/fills';
import { MODEL_MASKS } from './mask';
import { fileFontAsset } from './text/fonts';

/** Whether this layer loads a model or other large code to run, e.g. for a subject mask. */
export function isHeavyLayer(layer: LayerData): boolean {
  const spec = getLayerSpec(layer.kind);
  if (!spec) return false;
  return (
    spec.heavy === true ||
    (typeof spec.heavy === 'function' && spec.heavy(layer.props)) ||
    (isMaskable(spec) &&
      (MODEL_MASKS.includes(String(layer.props.mask)) ||
        (layer.props.mask === 'area' &&
          areaUsesModel(layer.props.maskSelection as Area | null))))
  );
}

/** Whether any of these layers loads a model or other large code to run. */
export const hasHeavyLayer = (layers: readonly LayerData[]): boolean =>
  layers.some(isHeavyLayer);

/** Fills the area from a model, which its spec doesn't say (`heavy`) yet. */
export const fillsByModel = ({ kind, props }: LayerData): boolean =>
  props.fill === 'model' &&
  (kind === 'inpaint' || (kind === 'patch' && props.mode === 'move'));

/**
 * Whether a layer runs a model, or other work of seconds, again each time
 * what is under it changes. Not an enlarging: over 2560 px its preview is
 * the copy scaled up, without the model.
 */
export const runsAgain = (layer: LayerData): boolean =>
  layer.kind !== 'upscale' && (isHeavyLayer(layer) || fillsByModel(layer));

/** Whether a job does (`runsAgain`): one of its layers, or of those it draws besides. A hidden one runs nothing. */
export const jobRunsAgain = (job: StepJob): boolean =>
  job.enabled &&
  (job.layers.some(runsAgain) ||
    Object.values(job.clips ?? {}).some((jobs) => jobs.some(jobRunsAgain)));

/** The props of each kind that name other photos: asked of thousands of layers as one is dragged. */
const photoProps = new Map<string, readonly string[]>();
export function photoPropsOf(kind: string): readonly string[] {
  let keys = photoProps.get(kind);
  if (!keys) {
    const spec = getLayerSpec(kind);
    keys = spec
      ? Object.entries(layerSchema(spec)).flatMap(([key, prop]) =>
          prop.type === 'photos' ? [key] : [],
        )
      : [];
    photoProps.set(kind, keys);
  }
  return keys;
}

/** Ids of other photos these layers read, from their `photos` props. */
export function photoRefs(layers: readonly LayerData[]): string[] {
  const ids = new Set<string>();
  for (const layer of layers) {
    for (const key of photoPropsOf(layer.kind)) {
      const value = layer.props[key];
      if (Array.isArray(value)) {
        for (const id of value) if (typeof id === 'string' && id) ids.add(id);
      }
    }
  }
  return [...ids];
}

/** Ids of the assets (kept pixels, font files) these layers draw, from their `asset` props and fonts. */
export function assetRefs(layers: readonly LayerData[]): string[] {
  const ids = new Set<string>();
  for (const layer of layers) {
    const spec = getLayerSpec(layer.kind);
    if (!spec) continue;
    for (const [key, prop] of Object.entries(layerSchema(spec))) {
      const value = layer.props[key];
      if (prop.type === 'asset' && typeof value === 'string' && value) {
        ids.add(value);
      }
      if (prop.type === 'area') {
        for (const id of areaAssets(value as Area | null)) ids.add(id);
      }
      // What strokes were painted with, and kept inside of.
      if (prop.type === 'strokes' && Array.isArray(value)) {
        for (const id of tipAssets(value as Stroke[])) ids.add(id);
        const seen = new Set<Area>();
        for (const { within } of value as Stroke[]) {
          if (!within || seen.has(within)) continue;
          seen.add(within);
          for (const id of areaAssets(within)) ids.add(id);
        }
      }
      // More effects than one of each, their patterns' pictures.
      if (prop.type === 'sets' && Array.isArray(value)) {
        for (const { of, values } of value as PropSet[]) {
          for (const [name, each] of Object.entries(prop.of[of]?.props ?? {})) {
            const asset = values[name];
            if (each.type === 'asset' && asset) ids.add(String(asset));
          }
        }
      }
      // The pictures a Live Paint's faces repeat.
      if (prop.type === 'paints') {
        for (const id of facePictureIds(layer.props)) ids.add(id);
      }
      // A LUT's table.
      if (prop.type === 'lut') {
        const asset = (value as { asset?: unknown } | null)?.asset;
        if (typeof asset === 'string' && asset) ids.add(asset);
      }
      // Font files the photo holds: the layer's, and its letters' own.
      if (prop.type === 'select' && prop.preview === 'font') {
        const font = fileFontAsset(value);
        if (font) ids.add(font);
      }
      if (prop.type === 'runs' && Array.isArray(value)) {
        for (const run of value as { font?: unknown; mix?: unknown }[]) {
          for (const each of [run?.font, ...mixFonts(run?.mix)]) {
            const font = fileFontAsset(each);
            if (font) ids.add(font);
          }
        }
      }
      if (key === 'mix') {
        for (const each of mixFonts(value)) {
          const font = fileFontAsset(each);
          if (font) ids.add(font);
        }
      }
    }
  }
  return [...ids];
}

/**
 * Ids of the other layers of the photo this layer draws: the layer an
 * instance draws again, what a clipping mask clips by, the layers a live
 * mask's area draws or looks at, a brush's artwork and tiles. A step's job
 * carries them (`StepJob.clips`).
 */
export function layerReads(layer: LayerData): string[] {
  const { props } = layer;
  const ids =
    layer.kind === 'instance'
      ? [props.of]
      : [
          ...(props.mask === 'layer' ? [props.maskLayer] : []),
          ...(props.mask === 'area'
            ? areaLayerIds(props.maskSelection as Area | null)
            : []),
          ...(getLayerSpec(layer.kind)?.props.brushType
            ? brushArtIds(props)
            : []),
          ...(getLayerSpec(layer.kind)?.props.fillPatternArt
            ? [patternArtId(props)]
            : []),
          ...(layer.kind === 'live-paint' ? faceArtIds(props) : []),
          ...(layer.kind === 'graph' ? graphArtIds(props) : []),
          ...(layer.kind === 'match' ? [props.layer, props.within] : []),
          ...(getLayerSpec(layer.kind)?.props.threeDArt
            ? threeDArtIds(props)
            : []),
        ];
  return ids.filter((id): id is string => typeof id === 'string' && !!id);
}
