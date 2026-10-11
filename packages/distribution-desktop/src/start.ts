import { type Host, type HostWords, registerHost } from '@photo/editor/host';
import { registerPlatform } from '@photo/editor/platform';
import { createDesktopPlatform, windowBridge } from '@photo/platform-desktop';

/** The editor in the desktop app: history goes to the app's data folder. */
const DESKTOP_WORDS: HostWords = {
  device: 'this app',
  window: 'the app',
  history: {
    storage: 'History uses the app’s data folder on this computer.',
    notSynced: 'It isn’t synced. Other computers won’t see it.',
    removedBy: 'Turning history off here deletes it.',
  },
};

/**
 * Starts the desktop distribution: the app's platform over its preload
 * bridge, and the app's link and image. Call it from a module that both the
 * server components and the client providers import, so it runs in both
 * module graphs before anything renders.
 */
export function startDesktopDistribution({
  Link,
  Image,
}: Pick<Host, 'Link' | 'Image'>) {
  registerPlatform(createDesktopPlatform(windowBridge));
  // Pro only: the app is the full editor; Quick is the web's.
  registerHost({
    Link,
    Image,
    words: DESKTOP_WORDS,
    // A window whose beforeunload asks would just stay open: the app's
    // works are in its data folder, and in-app leaving still asks.
    asksBeforeClosing: false,
    version: process.env.NEXT_PUBLIC_APP_VERSION || undefined,
    // `pnpm dev`: the assets checkout (scripts/assets-server.mjs).
    assets: process.env.NEXT_PUBLIC_ASSETS_URL || undefined,
  });
}
