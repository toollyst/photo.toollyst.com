import type { BrushArt } from '../../layers/brushes';
import type { RenderContext } from '../../layers/define';
import type { PropSchema, PropsOf } from '../../schema';
import type { OtherPhoto } from './other-photo';
import type { Picture } from './picture';

/*
 * Worker only. What a layer computes on the GPU: its input picture and
 * settings in, a new picture out (or the input itself when it changes
 * nothing). The layer's `gpu.ts` holds it; `layers/gpu-renderers.ts` lists
 * them, as `renderers.ts` lists the 8-bit ones until the engine moves.
 */

/**
 * What output layers set (`encode`, `split`, `pdf`, `artboards`), carried
 * from step to step as the 8-bit engine carries them (`RenderContext`):
 * a renderer writes its own; the last one wins.
 */
export type GpuSettings = Pick<
  RenderContext,
  'output' | 'split' | 'pdf' | 'artboards'
>;

export type GpuContext = GpuSettings & {
  device: GPUDevice;
  /** Pixels of this picture per pixel of the full-size one (`RenderContext.scale`). */
  scale: number;
  /** Tells the user what a slow layer is doing. */
  status: (message: string) => void;
  /** How far a long layer is (`RenderContext.progress`); nothing is told when left out. */
  progress?: RenderContext['progress'];
  /** Throws when the result is no longer wanted (`RenderContext.check`); never when left out. */
  check?: RenderContext['check'];
  /**
   * The latest result of another photo in the workspace where the engine
   * keeps it (`other-photo.ts`: its picture, or a band of its rows), or
   * null when it is not open (`RenderContext.photo`).
   */
  photo: (photoId: string) => OtherPhoto | null;
  /**
   * On a layer (board), the picture under the layer; null elsewhere
   * (`RenderContext.under`).
   */
  under: Picture | null;
  /**
   * Pixels kept apart from the steps (an asset) as a picture, or null when
   * the worker has none by that id (`RenderContext.asset`). Kept by whoever
   * gave it (`asset-pictures.ts`): read it right away, never close it.
   * Nothing is found when left out.
   */
  asset?: (assetId: string) => Promise<Picture | null>;
  /**
   * Another layer of this photo (a step or a layer's id its job carries),
   * drawn alone on a clear picture the input's size, hidden or not: what
   * an instance draws again (`RenderContext.layer`). Null when the job
   * carries no such layer; nothing is found when left out. The renderer
   * closes it.
   */
  layer?: (id: string) => Promise<Picture | null>;
  /**
   * Another layer of this photo as a brush or a pattern draws it, or null
   * (`RenderContext.art`); nothing is found when left out.
   */
  art?: (id: string) => Promise<BrushArt | null>;
};

export type GpuRenderer<S extends PropSchema> = (
  input: Picture,
  props: PropsOf<S>,
  context: GpuContext,
) => Picture | Promise<Picture>;
