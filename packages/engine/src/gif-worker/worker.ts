/*
 * GIF worker only: writes the frames it is given, in turn (`protocol.ts`).
 */

import { GifWriter } from '../codecs/gif';
import type { GifReply, GifRequest } from './protocol';

let writer: GifWriter | null = null;

function answer(request: GifRequest): Uint8Array | undefined {
  if (request.type === 'start') {
    writer = new GifWriter(request.plan);
    return undefined;
  }
  if (!writer) throw new Error('The GIF was not started.');
  if (request.type === 'look') writer.look(request.data);
  else if (request.type === 'add') writer.add(request.data, request.delay);
  else return writer.done();
  return undefined;
}

self.onmessage = ({ data }: MessageEvent<GifRequest>) => {
  let reply: GifReply;
  try {
    const file = answer(data);
    reply = file ? { file: file as Uint8Array<ArrayBuffer> } : {};
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply, { transfer: reply.file ? [reply.file.buffer] : [] });
};
