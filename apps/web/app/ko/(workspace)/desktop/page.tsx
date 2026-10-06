import { DesktopPage, desktopMetadata } from '@photo/site/desktop';
import type { Metadata } from 'next';

export const metadata: Metadata = desktopMetadata('ko');

export default function Page() {
  return <DesktopPage locale="ko" />;
}
