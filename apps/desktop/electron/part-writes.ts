// Files the window writes in parts (RT-188): an Export can be larger than
// one buffer of the window holds (about 2 GB), and one of hundreds of MB
// holds the window up as it crosses, so the window sends it a part at a time
// after main has opened it (the save dialog, an agent's save, a large file of
// the data folder). The file it replaces is replaced only when the last part
// is in. A write is only the window's that it was opened for; one left open
// when that window goes is stopped, the file as it was.
import type { WholeWrite } from '@photo/platform-desktop/main';
import type { WebContents } from 'electron';

import { CHANNELS } from './channels';
import { handle } from './ipc';

type PartWrite = { owner: number; whole: WholeWrite; done: () => void };

const writes = new Map<number, PartWrite>();
let last = 0;

/** Keeps `whole` for the window `owner` to send its parts to; its id. */
export function addPartWrite(owner: WebContents, whole: WholeWrite): number {
  const id = ++last;
  const gone = () => {
    writes.delete(id);
    void whole.abort();
  };
  owner.once('destroyed', gone);
  writes.set(id, {
    owner: owner.id,
    whole,
    done: () => owner.off('destroyed', gone),
  });
  return id;
}

/** The write `id` of `sender`'s; with `end`, no longer kept. */
function writeOf(sender: WebContents, id: number, end: boolean) {
  const write = writes.get(Number(id));
  if (!write || write.owner !== sender.id) {
    throw new Error('That file is not being written.');
  }
  if (end) {
    writes.delete(Number(id));
    write.done();
  }
  return write.whole;
}

export function handlePartWrites() {
  handle(CHANNELS.partWrites.part, (event, id: number, part: Uint8Array) =>
    writeOf(event.sender, id, false).write(part),
  );
  handle(CHANNELS.partWrites.finish, (event, id: number) =>
    writeOf(event.sender, id, true).finish(),
  );
  handle(CHANNELS.partWrites.abort, (event, id: number) =>
    writeOf(event.sender, id, true).abort(),
  );
}
