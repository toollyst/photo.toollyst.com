import {
  CanceledError,
  DirectorClient,
  type JsonObject,
  type Mode,
  type ToolInfo,
  type ToolResult,
} from '@photo/director-mcp';
import {
  areaBytes,
  momentApart,
  momentColors,
  selectionKept,
  usePhotoStore,
  usePlayer,
} from '@photo/editor';
import {
  type BenchEngine,
  type BenchResult,
  layerSpecs,
  type ParityResult,
  renderEngine,
} from '@photo/engine';

import { type LoggedCall, useCallLog } from '../model/call-log';
import { pageCredential, windowDirector } from '../model/director';

/** What test builds put on `window.__photoE2E`: an MCP client in the page. */
export type TestClient = {
  /** Calls a tool as an agent in `mode` (Propose unless said). */
  callTool(name: string, args: JsonObject, mode?: Mode): Promise<ToolResult>;
  listTools(): Promise<ToolInfo[]>;
  /** How many photos are open now. */
  photosOpen(): number;
  /** Every call made in this window so far. */
  calls(): LoggedCall[];
  /** Every engine layer's kind. */
  layerKinds(): string[];
  /** How long one layer takes on a made-up picture (the speed budget's bench). */
  bench(
    kind: string,
    width: number,
    height: number,
    runs: number,
    engine?: BenchEngine,
  ): Promise<BenchResult>;
  /** How far one layer's GPU result is from its 8-bit one (G3). */
  parity(kind: string, width: number, height: number): Promise<ParityResult>;
  /** How far a GPU part (blend, blur) is from the 8-bit one, case by case (G3). */
  parityPart(
    part: string,
    width: number,
    height: number,
  ): Promise<Record<string, number>>;
  /** Runs a release gate's hook in the render worker (G3's goldens, the pipeline against the GPU layer, G8's device loss). */
  gate(name: string, input?: unknown): Promise<unknown>;
  /** The file workers' next band holds their thread `ms`, as a slow Deflate would; resolves when one starts. */
  holdFiles(ms: number): Promise<void>;
  /** The next trace holds the trace worker's thread `ms`, as a trace of minutes does; resolves when it starts. */
  holdTrace(ms: number): Promise<void>;
  /** The render worker keeps no more than `bytes` in memory from now on. */
  limitMemory(bytes: number): void;
  /** Starts a call that `cancelCall` can cancel (`notifications/cancelled`); its number. */
  startCall(name: string, args: JsonObject, mode?: Mode): number;
  /** Cancels a started call, as an agent does. */
  cancelCall(call: number): void;
  /** A started call's result, or `canceled`. */
  callResult(call: number): Promise<ToolResult | 'canceled'>;
  /** The progress a started call was told so far (`notifications/progress`), in order. */
  callProgress(call: number): CallProgress[];
  /**
   * How far the photo's long layer is right now, as the stage shows it
   * (its tiles done of all of them), with what it says; null when none.
   */
  photoProgress(photoId: string): {
    done: number;
    total: number;
    /** The seconds left, once that can be told. */
    left?: number;
    message: string | null;
  } | null;
  /**
   * What is selected on a photo (the one shown when not said) as its mask,
   * a byte a pixel, drawn by the render worker once the photo is
   * calculated: what a fill or a layer's mask is made of. Null with
   * nothing selected.
   */
  selectionMask(photoId?: string): Promise<{
    width: number;
    height: number;
    data: Uint8Array;
  } | null>;
  /** How far the timeline's moment `t` as it is played is from the one that is saved, in levels of 255: over the picture, and at most. */
  momentApart(t: number): Promise<{ mean: number; most: number } | null>;
  /** The colors at points (0–1) of a moment of the timeline, as it is seen while the timeline is open. */
  momentColors(
    t: number,
    points: readonly (readonly [number, number])[],
  ): Promise<number[][] | null>;
  /** The timeline as it plays: where it is, and the frames that came too late since it started. */
  player(): { time: number; isPlaying: boolean; missed: number };
};

/** One progress notification of a call. */
export type CallProgress = { done: number; total?: number; message?: string };

declare global {
  interface Window {
    __photoE2E?: TestClient;
  }
}

/**
 * Puts an MCP client of the window's Director on the page, for end-to-end
 * tests: they call the same tools an agent would, with no model and no
 * transport. Only test builds load this.
 */
export function installTestClient() {
  const clients = new Map<Mode, Promise<DirectorClient>>();
  const clientFor = (mode: Mode) => {
    let client = clients.get(mode);
    if (!client) {
      client = DirectorClient.connect(
        windowDirector(),
        pageCredential(
          { id: `test:${mode}`, kind: 'external', name: 'Test agent' },
          mode,
        ),
        { name: 'photo-e2e', version: '1.0.0' },
      );
      clients.set(mode, client);
    }
    return client;
  };
  const started = new Map<
    number,
    {
      stop: AbortController;
      result: Promise<ToolResult | 'canceled'>;
      progress: CallProgress[];
    }
  >();
  window.__photoE2E = {
    callTool: async (name, args, mode = 'propose') =>
      (await clientFor(mode)).callTool(name, args),
    listTools: async () => (await clientFor('ask')).listTools(),
    photosOpen: () => usePhotoStore.getState().order.length,
    calls: () => useCallLog.getState().calls,
    layerKinds: () => Object.keys(layerSpecs),
    bench: (kind, width, height, runs, engine) =>
      renderEngine.bench(kind, width, height, runs, engine),
    parity: (kind, width, height) => renderEngine.parity(kind, width, height),
    parityPart: (part, width, height) =>
      renderEngine.parityPart(part, width, height),
    gate: (name, input) => renderEngine.gate(name, input),
    holdFiles: (ms) => renderEngine.holdFiles(ms),
    holdTrace: (ms) => renderEngine.holdTrace(ms),
    limitMemory: (bytes) => renderEngine.limitMemory(bytes),
    startCall(name, args, mode = 'propose') {
      const stop = new AbortController();
      const progress: CallProgress[] = [];
      const result = clientFor(mode)
        .then((client) =>
          client.callTool(name, args, {
            signal: stop.signal,
            onProgress: (told) => progress.push(told),
          }),
        )
        .catch((error: unknown) => {
          if (error instanceof CanceledError) return 'canceled' as const;
          throw error;
        });
      const call = started.size + 1;
      started.set(call, { stop, result, progress });
      return call;
    },
    cancelCall: (call) => started.get(call)?.stop.abort(),
    callResult: (call) => {
      const found = started.get(call);
      if (!found) throw new Error(`There is no call ${call}.`);
      return found.result;
    },
    callProgress: (call) => [...(started.get(call)?.progress ?? [])],
    photoProgress: (photoId) => {
      const { progress, status } = usePhotoStore.getState();
      const found = progress[photoId];
      return found ? { ...found, message: status[photoId] ?? null } : null;
    },
    momentApart,
    momentColors,
    player: () => {
      const { time, isPlaying, missed } = usePlayer.getState();
      return { time, isPlaying, missed };
    },
    selectionMask: async (photoId) => {
      const store = usePhotoStore.getState();
      const id = photoId ?? store.activeId ?? '';
      await store.computePhoto(id);
      // As a tool does: what was found before a crop goes with it.
      await selectionKept(id);
      const photo = usePhotoStore.getState().photos[id];
      return photo?.area ? areaBytes(id, photo) : null;
    },
  };
}
