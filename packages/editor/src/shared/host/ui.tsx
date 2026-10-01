import { getHost, type HostImageProps, type HostLinkProps } from './host';

/** The host's link. */
export function Link(props: HostLinkProps) {
  const HostLink = getHost().Link;
  return <HostLink {...props} />;
}

/** The host's image. */
export function Image(props: HostImageProps) {
  const HostImage = getHost().Image;
  return <HostImage {...props} />;
}
