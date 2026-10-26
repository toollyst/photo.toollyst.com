import { deflate, inflateFile } from '../codecs/deflate';
import { deflateBand, inflateBand } from '../codecs/float-tiff';
import type { PortReply } from '../render/given-ports';
import { aligner, IDENTITY, type Warp, warmUpAligner } from '../stack/align';
import {
  type FilePortRequest,
  REFERENCE_GONE,
  REFERENCES_KEPT,
} from './protocol';

/*
 * A file worker's answers on a port: bands deflated and inflated with the
 * codec's own functions, so the bytes are the ones the single-thread
 * writer makes. What it gives back is handed over, never copied.
 */

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Whether this worker has lined up its made-up pictures (`warm`). */
let warmed = false;

/** The references photos are lined up with, by their key, the newest last. */
const references = new Map<number, (moving: Float32Array) => Warp>();

/** Answers the render worker on `port`; `beforeDeflate` runs first on each band (a test's hold). */
export function serveFiles(port: MessagePort, beforeDeflate?: () => void) {
  const reply = (answer: PortReply, transfer: Transferable[] = []) =>
    port.postMessage(answer, transfer);
  port.onmessage = async ({ data }: MessageEvent<FilePortRequest>) => {
    try {
      if (data.type === 'deflate') {
        beforeDeflate?.();
        const tiles = await deflateBand(
          data.band,
          data.width,
          data.rows,
          data.samples,
        );
        reply(
          { id: data.id, value: tiles },
          tiles.map((tile) => tile.buffer),
        );
      } else if (data.type === 'inflate') {
        const floats = await inflateBand(data.file, data.layout, data.band);
        reply({ id: data.id, value: floats }, [floats.buffer]);
      } else if (data.type === 'unpack') {
        const file = await inflateFile(data.file, data.raw, data.most);
        if (!file || !data.bytes) reply({ id: data.id, value: file });
        else {
          const bytes = new Uint8Array(await file.arrayBuffer());
          reply({ id: data.id, value: bytes }, [bytes.buffer]);
        }
      } else if (data.type === 'reference') {
        if (!references.has(data.key)) {
          references.set(
            data.key,
            aligner(data.reference, data.width, data.height),
          );
          for (const key of references.keys()) {
            if (references.size <= REFERENCES_KEPT) break;
            references.delete(key);
          }
        }
        reply({ id: data.id, value: null });
      } else if (data.type === 'warm') {
        if (!warmed) warmUpAligner();
        warmed = true;
        reply({ id: data.id, value: null });
      } else if (data.type === 'align') {
        const align = references.get(data.key);
        if (!align) throw new Error(REFERENCE_GONE);
        const warp = align(data.moving);
        reply({ id: data.id, value: warp === IDENTITY ? null : warp });
      } else {
        const packed = await deflate(data.bytes);
        reply({ id: data.id, value: packed }, [packed.buffer]);
      }
    } catch (error) {
      reply({ id: data.id, error: message(error) });
    }
  };
}
