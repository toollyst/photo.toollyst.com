import { deflate, inflateFile } from '../codecs/deflate';
import { deflateBand, inflateBand } from '../codecs/float-tiff';
import type { PortReply } from '../render/given-ports';
import { aligner, IDENTITY, type Warp } from '../stack/align';
import type { FilePortRequest } from './protocol';

/*
 * A file worker's answers on a port: bands deflated and inflated with the
 * codec's own functions, so the bytes are the ones the single-thread
 * writer makes. What it gives back is handed over, never copied.
 */

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The reference photos are lined up with, by the questions' key. */
let lining: { key: number; align: (moving: Float32Array) => Warp } | null =
  null;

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
      } else if (data.type === 'align') {
        if (lining?.key !== data.key) {
          lining = {
            key: data.key,
            align: aligner(data.reference, data.width, data.height),
          };
        }
        const warp = lining.align(data.moving);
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
