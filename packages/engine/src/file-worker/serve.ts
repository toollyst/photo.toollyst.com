import { deflate, inflateFile } from '../codecs/deflate';
import { deflateBand, inflateBand } from '../codecs/float-tiff';
import { packRows, unpackRows } from '../codecs/packed-picture';
import type { PortReply } from '../render/given-ports';
import { halfSteps } from '../retouch/quilt';
import { finish } from '../selection/edging/plane';
import { readSteps } from '../warp/read';
import { encodeAvif } from './avif';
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
      } else if (data.type === 'pack-rows') {
        const packed = await packRows(data.rows, data.stride);
        reply({ id: data.id, value: packed }, [packed.buffer]);
      } else if (data.type === 'unpack-rows') {
        const packed = new Uint8Array(await data.file.arrayBuffer());
        const rows = await unpackRows(packed, data.stride, data.count);
        reply({ id: data.id, value: rows }, [rows.buffer]);
      } else if (data.type === 'avif') {
        const { levels, width, height, quality } = data;
        const file = await encodeAvif(levels, width, height, quality);
        reply({ id: data.id, value: file }, [file.buffer]);
      } else if (data.type === 'quilt') {
        reply({ id: data.id, value: finish(halfSteps(data.half, data.of)) });
      } else if (data.type === 'read') {
        const { part, field, size, box, by } = data.job;
        const pixels = new Uint8ClampedArray(
          (box.right - box.left) * (box.bottom - box.top) * 4,
        );
        finish(readSteps(part, field, size, box, pixels, by));
        reply({ id: data.id, value: pixels }, [pixels.buffer]);
      } else {
        const packed = await deflate(data.bytes);
        reply({ id: data.id, value: packed }, [packed.buffer]);
      }
    } catch (error) {
      reply({ id: data.id, error: message(error) });
    }
  };
}
