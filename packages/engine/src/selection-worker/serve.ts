import type { Size } from '../core/types';
import { taken } from '../render/breath';
import type { KnownEdge, PaintedEdge, PixelBytes } from '../render/protocol';
import { type MaskLevels, maskHolds, maskLevels } from '../selection/edge';
import { finish, type Steps } from '../selection/edging/plane';
import type { Laid } from '../selection/spread/lay';
import type { SpreadStroke } from '../selection/spread/strokes';
import { Edging } from './edging';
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

type Area = Extract<SelectionWorkerRequest, { type: 'outline' }>['area'];

/** What is drawn of an area no pixel tells of. */
export type DrawOutline = {
  /** Its mask, a byte a pixel; `live`: whether it is still wanted. */
  mask(area: Area, size: Size, live?: () => boolean): Promise<Uint8Array>;
  /** What its edge is refined on, but for what is known. */
  edge(area: Area, size: Size, known?: KnownEdge): Promise<PaintedEdge>;
  /** Bytes kept for the next time. */
  kept(): number;
};

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** One after another: right away while nothing is under way, else after it. */
class Turns {
  private last: Promise<void> | null = null;

  take<T>(work: () => T | Promise<T>): T | Promise<T> {
    const going = this.last ? this.last.then(work) : work();
    if (going instanceof Promise) {
      const over = () => {
        if (this.last === last) this.last = null;
      };
      const last: Promise<void> = going.then(over, over);
      this.last = last;
    }
    return going;
  }
}

/** Answers the window's requests, telling it on `post`. */
export function serveSelections(
  post: Post,
  outline: DrawOutline,
  pixels: (bitmap: ImageBitmap, size?: Size) => PixelBytes,
): (request: SelectionWorkerRequest) => void {
  const masks = new Map<number, MaskLevels>();
  const wires = new Wires(pixels);
  const surfaces = new Map<number, Marching>();
  const painting = new Painting();
  const edging = new Edging();
  /** The last asked for, by who asks. */
  const wanted = new Map<string, number>();
  /** What is asked of edges: while one is worked on in pieces, what it goes by stays as it is. */
  const edges = new Turns();
  /** What is worked out in pieces and still wanted. */
  const wantedYet = new Set<number>();
  let held = 0;
  /** Where a brush is, while what it needs there is made ready; null once it is. */
  let near: { answer: number; stroke: SpreadStroke } | null = null;
  const tellEdges = () => {
    const bytes = edging.bytes + outline.kept() + painting.bytes;
    if (Math.abs(bytes - held) < 1 << 20 && bytes) return;
    held = bytes;
    post({ type: 'edges-hold', bytes });
  };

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
  /** All its steps at once, as a hand waits for it; or in pieces, given up once it isn't wanted. */
  const worked = <T>(steps: Steps<T>, id: number, inPieces: boolean) =>
    inPieces ? taken(steps, () => wantedYet.has(id)) : finish(steps);
  const levels = (value: unknown) =>
    (value as MaskLevels).levels.map(({ buffer }) => buffer as ArrayBuffer);

  return (request) => {
    switch (request.type) {
      case 'outline': {
        const { id, area, width, height, edge, of } = request;
        if (of !== undefined) wanted.set(of, id);
        const live = () => of === undefined || wanted.get(of) === id;
        void reply(
          id,
          async () => {
            const mask = await outline.mask(area, { width, height }, live);
            if (edge !== undefined) {
              await edges.take(() => edging.whole(edge, mask.slice()));
            }
            return maskLevels(mask, width, height);
          },
          levels,
        ).finally(tellEdges);
        break;
      }
      case 'leave':
        wanted.delete(request.of);
        break;
      case 'levels': {
        const { id, mask, width, height, edge } = request;
        void reply(
          id,
          async () => {
            if (edge !== undefined) {
              await edges.take(() => edging.whole(edge, mask.slice()));
            }
            return maskLevels(mask, width, height);
          },
          levels,
        ).finally(tellEdges);
        break;
      }
      case 'edge-keep':
        void reply(request.id, () =>
          edges.take(() => edging.keep(request.edge, request.said)),
        ).finally(tellEdges);
        break;
      case 'edge-outline': {
        const { id, edge, area, width, height, known } = request;
        void reply(id, async () => {
          const said = await outline.edge(area, { width, height }, known);
          await edges.take(() => edging.keep(edge, said));
          return { ...said, first: null, tiles: new Map() };
        }).finally(tellEdges);
        break;
      }
      case 'edge-picture': {
        const { edge, at, times, bitmap, data } = request;
        void edges.take(() => {
          if (bitmap && at) {
            const { data } = pixels(bitmap, at.box);
            edging.looksAt(edge, { ...at, data }, times);
            bitmap.close();
          } else if (data) edging.looksAtAll(edge, data);
          tellEdges();
        });
        break;
      }
      case 'edge-noise':
        void edges.take(() => edging.noisy(request.edge, request.noise));
        break;
      case 'edge-bare':
        void edges.take(() => {
          edging.bare(request.edge, request.mask);
          tellEdges();
        });
        break;
      case 'edge-cloth': {
        const { edge, at, times, bitmap } = request;
        void edges.take(() => {
          const { data } = pixels(bitmap, at.box);
          edging.shows(edge, { ...at, data }, times);
          bitmap.close();
          tellEdges();
        });
        break;
      }
      case 'edge-forget':
        void edges.take(() => {
          edging.forget(request.edge);
          tellEdges();
        });
        break;
      case 'edge-line': {
        const { id, edge, shown, view, rested = false } = request;
        if (rested) wantedYet.add(id);
        void reply(
          id,
          () =>
            edges.take(() =>
              worked(edging.line(edge, shown, view), id, rested),
            ),
          levels,
        ).finally(() => {
          wantedYet.delete(id);
          tellEdges();
        });
        break;
      }
      case 'edge-paint': {
        const { surface, turn, on, edge, job, rested = false } = request;
        if (rested) wantedYet.add(turn);
        const shown = (drawn: boolean) =>
          post({ type: 'shown', surface, turn, drawn });
        void (async () => {
          let painted = false;
          try {
            painted = await edges.take(() =>
              worked(
                painting.edge(surface, on, edging, edge, job, () =>
                  shown(true),
                ),
                turn,
                rested,
              ),
            );
          } catch (error) {
            // The window hears of it, and starts over.
            if (!rested || wantedYet.has(turn)) reportError(error);
          }
          wantedYet.delete(turn);
          if (!painted) shown(false);
          tellEdges();
        })();
        break;
      }
      case 'edge-ready': {
        const { id, edge, job } = request;
        wantedYet.add(id);
        void reply(id, async () => {
          await edges.take(() =>
            worked(edging.paint(edge, job, [0, 0, 0]), id, true),
          );
        }).finally(() => {
          wantedYet.delete(id);
          tellEdges();
        });
        break;
      }
      case 'edge-leave':
        wantedYet.delete(request.id);
        break;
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
        if (job.what.kind === 'spread') tellEdges();
        break;
      }
      case 'spread-ready': {
        const { answer, stroke } = request;
        const goesOn = near?.answer === answer;
        near = { answer, stroke };
        // One under way goes on from where the hand is now.
        if (goesOn) break;
        taken(
          painting.ready(answer, () => near?.stroke ?? stroke),
          () => near?.answer === answer,
          // A hand may be painting meanwhile: that comes first.
          2,
        ).then(
          () => {
            near = null;
            tellEdges();
          },
          () => {
            // Left for another picture, that is what is made ready now.
            if (near?.answer === answer) near = null;
          },
        );
        break;
      }
      case 'spread-laid': {
        const { id, answer, what } = request;
        void reply(
          id,
          () => painting.laid(answer, what),
          (laid) => (laid ? [(laid as Laid).data.buffer] : []),
        ).finally(tellEdges);
        break;
      }
      case 'march':
        surfaces.get(request.surface)?.march(request.on);
        break;
    }
  };
}
