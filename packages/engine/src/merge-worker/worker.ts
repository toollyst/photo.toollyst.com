import { letGoOfBytes } from '../core/let-go';
import type { PortReply } from '../render/given-ports';
import type { MergePortRequest, MergeWorkerRequest } from './protocol';
import { buffersOf, mergeWork } from './work';

/*
 * A merge worker, one of a few the window starts (`render/worker-pool.ts`)
 * the first time photos are merged: it works out pieces of the merge the
 * render worker asks for over a port (`render/merging.ts`), on a thread of
 * its own.
 */

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<MergeWorkerRequest>) => void) | null;
};

scope.onmessage = ({ data: { port } }) => {
  const answer = mergeWork();
  port.onmessage = ({ data }: MessageEvent<MergePortRequest>) => {
    const { id } = data;
    try {
      const value = answer(data);
      port.postMessage({ id, value } satisfies PortReply, buffersOf(value));
      // What came with the question is done with.
      letGoOfBytes(...buffersOf(data));
    } catch (error) {
      port.postMessage({
        id,
        error: error instanceof Error ? error.message : String(error),
      } satisfies PortReply);
    }
  };
};
