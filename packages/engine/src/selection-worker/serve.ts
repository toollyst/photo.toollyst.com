import type { Size } from '../core/types';
import type { PixelBytes } from '../render/protocol';
import { type MaskLevels, maskHolds, maskLevels } from '../selection/edge';
import { Marching } from './marching';
import { Painting } from './painting';
import type {
  SelectionWorkerMessage,
  SelectionWorkerRequest,
} from './protocol';
import { Wires } from './wires';

/*
 * A selection worker's answers. `outline` draws an area no pixel tells of
 * as a mask, a byte a pixel, and `pixels` reads a picture's: the worker
 * gives the engine's own (`outline.ts`), tests their own.
 */

type Post = (
  message: SelectionWorkerMessage,
  transfer?: Transferable[],
) => void;

export type DrawOutline = (
  area: Extract<SelectionWorkerRequest, { type: 'outline' }>['area'],
  size: Size,
) => Promise<Uint8Array>;

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Answers the window's requests, telling it on `post`. */
export function serveSelections(
  post: Post,
  outline: DrawOutline,
  pixels: (bitmap: ImageBitmap) => PixelBytes,
): (request: SelectionWorkerRequest) => void {
  const masks = new Map<number, MaskLevels>();
  const wires = new Wires(pixels);
  const surfaces = new Map<number, Marching>();
  const painting = new Painting();

  const reply = async (
    id: number,
    work: () => unknown,
    handOver: (value: unknown) => Transferable[] = () => [],
  ) => {
    try {
      const value = await work();
      post({ type: 'reply', id, value }, handOver(value));
    } catch (error) {
      post({ type: 'reply', id, error: message(error) });
    }
  };
  const levels = (value: unknown) =>
    (value as MaskLevels).levels.map(({ buffer }) => buffer as ArrayBuffer);

  return (request) => {
    switch (request.type) {
      case 'outline': {
        const { id, area, width, height } = request;
        void reply(
          id,
          async () =>
            maskLevels(await outline(area, { width, height }), width, height),
          levels,
        );
        break;
      }
      case 'levels': {
        const { id, mask, width, height } = request;
        void reply(id, () => maskLevels(mask, width, height), levels);
        break;
      }
      case 'part': {
        const { id, part, bitmap } = request;
        void reply(id, () => wires.take(part, bitmap));
        break;
      }
      case 'forget-part':
        wires.forget(request.part);
        break;
      case 'wire': {
        const { id, part, ask } = request;
        void reply(id, () => wires.find(part, ask));
        break;
      }
      case 'keep':
        masks.set(request.mask, request.levels);
        break;
      case 'let-go':
        masks.delete(request.mask);
        break;
      case 'inside': {
        const mask = masks.get(request.mask);
        void reply(
          request.id,
          () => !!mask && maskHolds(mask, request.x, request.y),
        );
        break;
      }
      case 'canvases':
        surfaces.set(request.surface, new Marching(request.canvases));
        break;
      case 'close':
        surfaces.get(request.surface)?.close();
        surfaces.delete(request.surface);
        break;
      case 'show': {
        const { surface, turn, on, view, ratio } = request;
        const mask = masks.get(request.mask);
        const stage = surfaces.get(surface);
        const shown = (drawn: boolean) =>
          post({ type: 'shown', surface, turn, drawn });
        if (mask && stage) {
          stage.show(on, mask, view, ratio, () => shown(true));
        } else shown(false);
        break;
      }
      case 'keep-answer':
        painting.keep(request.answer, request.said);
        break;
      case 'forget-answer':
        painting.forget(request.answer);
        break;
      case 'told': {
        const { id, answer, x, y } = request;
        void reply(id, () => painting.told(answer, x, y));
        break;
      }
      case 'paint-canvases':
        painting.open(request.surface, request.canvases);
        break;
      case 'paint-close':
        painting.close(request.surface);
        break;
      case 'paint': {
        const { surface, turn, on, answer, job } = request;
        const shown = (drawn: boolean) =>
          post({ type: 'shown', surface, turn, drawn });
        let painted = false;
        try {
          painted = painting.paint(surface, on, answer, job, () => shown(true));
        } finally {
          if (!painted) shown(false);
        }
        break;
      }
      case 'march':
        surfaces.get(request.surface)?.march(request.on);
        break;
    }
  };
}
