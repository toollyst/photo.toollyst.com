import { type Host, type HostWords, registerHost } from '@photo/editor/host';
import { registerPlatform } from '@photo/editor/platform';
import { createDesktopPlatform, windowBridge } from '@photo/platform-desktop';

/** The editor in the desktop app. */
const DESKTOP_WORDS: HostWords = {
  device: 'this app',
  window: 'the app',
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
  registerHost({
    Link,
    Image,
    words: DESKTOP_WORDS,
    // A window whose beforeunload asks would just stay open: the app asks
    // the editor before closing instead (platform `closing`, RT-170).
    asksBeforeClosing: false,
    version: process.env.NEXT_PUBLIC_APP_VERSION || undefined,
    // `pnpm dev`: the assets checkout (scripts/assets-server.mjs). Builds
    // always use the pinned CDN tag, even if the variable leaks into one.
    assets:
      process.env.NODE_ENV === 'development'
        ? process.env.NEXT_PUBLIC_ASSETS_URL || undefined
        : undefined,
  });
}
