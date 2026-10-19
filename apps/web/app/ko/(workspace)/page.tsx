import { HomePage, homeMetadata } from '@photo/site/home';
import type { Metadata } from 'next';

export const metadata: Metadata = homeMetadata('ko');

export default function Page() {
  return <HomePage locale="ko" />;
}
