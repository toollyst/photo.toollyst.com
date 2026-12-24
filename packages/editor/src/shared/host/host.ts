import type {
  AnchorHTMLAttributes,
  ComponentType,
  ReactEventHandler,
} from 'react';

import { cdnConfig } from '../config/cdn';
import { type Locale, msg } from '../i18n';

// The host: what the page around the editor decides, not the editor. Links
// belong to its router and images to its renderer. The app registers one at
// start, next to the distribution's services.

export type HostLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
};

/**
 * A picture that fills its box. Never sent through an image optimizer.
 * Lazy unless said otherwise; `loading` and `fetchPriority` are the
 * `<img>`'s own, so any renderer passes them on.
 */
export type HostImageProps = {
  src: string;
  alt: string;
  fill: true;
  unoptimized: true;
  className?: string;
  hidden?: boolean;
  /** `eager` for the first screen's main picture (its largest paint). */
  loading?: 'eager' | 'lazy';
  /** `high` for the first screen's main picture, ahead of the others. */
  fetchPriority?: 'high' | 'low' | 'auto';
  /** `sync` where it must not show a frame later than what is round it. */
  decoding?: 'sync' | 'async';
  onLoad?: ReactEventHandler<HTMLImageElement>;
  onError?: ReactEventHandler<HTMLImageElement>;
};

/** How the editor names where it runs, in what people read. */
export type HostWords = {
  /** Where it edits and keeps things: "this browser", "this app". */
  device: string;
  /** What closing ends: "this tab", "the app". */
  window: string;
};

/** The web's words: the editor in a browser tab. Said where they are shown. */
const WEB_WORDS: HostWords = {
  device: msg('this browser'),
  window: msg('this tab'),
};

export type Host = {
  /** A link to another of the host's pages. */
  Link: ComponentType<HostLinkProps>;
  Image: ComponentType<HostImageProps>;
  /**
   * A hook giving a function that goes to another of the host's pages
   * without reloading (open photos stay). Without one, the page reloads.
   */
  useNavigate?: () => (href: string) => void;
  /** Where the editor runs, in words; the web's when not given. */
  words?: HostWords;
  /**
   * The languages it has pages in: English at the root, the others under
   * their code ("/ko"). Only English when not given, and nowhere to switch.
   */
  locales?: readonly Locale[];
  /**
   * The app's version, for Settings › About: the desktop app's. None on the
   * web, which is new with every page.
   */
  version?: string;
  /**
   * Whether closing the window asks first when that would lose something
   * (the browser's own "Leave site?"). Yes when not given: the web. The
   * desktop app says no: a window's beforeunload that asks keeps it from
   * closing without a word, so the app asks the editor itself (the
   * platform's `closing`).
   */
  asksBeforeClosing?: boolean;
  /**
   * Where our own images are: the pinned CDN tag when not given. In
   * development, the assets checkout, so what isn't published yet shows.
   */
  assets?: string;
};

let host: Host | null = null;

export function registerHost(next: Host) {
  host = next;
}

/** Where one of our images is: the host's own copy, or the pinned CDN tag. */
export const assetUrl = (path: string): string =>
  `${host?.assets ?? cdnConfig.assets}/${path}`;

/** The origin our images come from, for a page to connect to early. */
export const assetsOrigin = (): string =>
  new URL(host?.assets ?? cdnConfig.assets).origin;

export function getHost(): Host {
  if (!host) throw new Error('No host was registered.');
  return host;
}

const useReload = () => (href: string) => window.location.assign(href);

/** Goes to another of the host's pages, keeping the open photos where it can. */
export function useHostNavigate(): (href: string) => void {
  const useNavigate = host?.useNavigate ?? useReload;
  return useNavigate();
}

/** Whether closing the window asks first when that would lose something. */
export const hostAsksBeforeClosing = (): boolean =>
  host?.asksBeforeClosing ?? true;

/** The app's version, where the host has one (the desktop app). */
export const hostVersion = (): string | undefined => host?.version;

/** The languages the host has pages in. */
export const hostLocales = (): readonly Locale[] => host?.locales ?? ['en'];

/** How to name where the editor runs, as the host says. */
export const hostWords = (): HostWords => host?.words ?? WEB_WORDS;

/** "This browser", at the start of a sentence. */
export const deviceTitle = () => {
  const { device } = hostWords();
  return device[0].toUpperCase() + device.slice(1);
};
