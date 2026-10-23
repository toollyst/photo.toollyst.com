// Every message the main process takes from a window comes through here
// (RT-80): files, the clipboard, the generator, agents' pairings (an Auto
// token) are for the app's own window only. A handler answers a message
// only from a window's top frame on the app's own address; anything else
// is refused (handle) or ignored (listen). test-e2e/ipc.spec.ts checks that
// no other file registers a handler of its own.
import {
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  ipcMain,
  type WebContents,
  type WebFrameMain,
} from 'electron';

/** What a message says about where it came from. */
type Sent = {
  sender: Pick<WebContents, 'getType'>;
  senderFrame: Pick<WebFrameMain, 'url' | 'parent'> | null;
};

/** Whether a message is the app window's own: its top frame, on our address. */
export function trusted(event: Sent, own: (url: string) => boolean): boolean {
  const frame = event.senderFrame;
  return (
    !!frame &&
    // Its top frame: not a frame inside the page.
    frame.parent === null &&
    event.sender.getType() === 'window' &&
    own(frame.url)
  );
}

/** The app's addresses; until main says them, no message is trusted. */
let own: (url: string) => boolean = () => false;

/** Main says which addresses are the app's (the build's, or the dev server's). */
export const trustAddresses = (isOwn: (url: string) => boolean) => {
  own = isOwn;
};

/** `ipcMain.handle`, for the app window only: anyone else's call is refused. */
export function handle<Args extends unknown[], Result>(
  channel: string,
  listener: (event: IpcMainInvokeEvent, ...args: Args) => Result,
) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event, own)) {
      throw new Error('Only the app window may ask this.');
    }
    return listener(event, ...(args as Args));
  });
}

/** `ipcMain.on`, for the app window only: anyone else's message is ignored. */
export function listen<Args extends unknown[]>(
  channel: string,
  listener: (event: IpcMainEvent, ...args: Args) => void,
) {
  ipcMain.on(channel, (event, ...args) => {
    if (trusted(event, own)) listener(event, ...(args as Args));
  });
}
