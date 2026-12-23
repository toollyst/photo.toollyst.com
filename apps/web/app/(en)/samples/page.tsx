import { SamplesPage, samplesMetadata } from '@photo/site/samples';
import type { Metadata } from 'next';

export const metadata: Metadata = samplesMetadata();

export default function Page() {
  return <SamplesPage />;
}
