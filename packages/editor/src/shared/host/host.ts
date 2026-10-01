import type {
  AnchorHTMLAttributes,
  ComponentType,
  ReactEventHandler,
} from 'react';

// The host: what the page around the editor decides, not the editor. Links
// belong to its router and images to its renderer. The app registers one at
// start, next to the distribution's services (docs/ai-and-platform.md §3).

export type HostLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
};

/** A picture that fills its box. Never sent through an image optimizer. */
export type HostImageProps = {
  src: string;
  alt: string;
  fill: true;
  unoptimized: true;
  className?: string;
  hidden?: boolean;
  onLoad?: ReactEventHandler<HTMLImageElement>;
  onError?: ReactEventHandler<HTMLImageElement>;
};

export type Host = {
  /** A link to another of the host's pages. */
  Link: ComponentType<HostLinkProps>;
  Image: ComponentType<HostImageProps>;
};

let host: Host | null = null;

export function registerHost(next: Host) {
  host = next;
}

export function getHost(): Host {
  if (!host) throw new Error('No host was registered.');
  return host;
}
