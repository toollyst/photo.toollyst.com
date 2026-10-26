import { SamplesPage, samplesMetadata } from '@photo/site/samples';
import type { Metadata } from 'next';

export const metadata: Metadata = samplesMetadata('ko');

export default function Page() {
  return <SamplesPage locale="ko" />;
}
