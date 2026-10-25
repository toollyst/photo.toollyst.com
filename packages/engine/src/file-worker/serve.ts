import { deflateBand, inflateBand } from '../codecs/float-tiff';
import type { PortReply } from '../render/given-ports';
import type { FilePortRequest } from './protocol';

/*
 * A file worker's answers on a port: bands deflated and inflated with the
 * codec's own functions, so the bytes are the ones the single-thread
 * writer makes. What it gives back is handed over, never copied.
 */

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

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
      } else {
        const floats = await inflateBand(data.file, data.layout, data.band);
        reply({ id: data.id, value: floats }, [floats.buffer]);
      }
    } catch (error) {
      reply({ id: data.id, error: message(error) });
    }
  };
}
