import {
  SamplePage,
  sampleById,
  sampleIds,
  sampleMetadata,
} from '@photo/site/sample';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = sampleIds;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const sample = sampleById((await params).id);
  return sample ? sampleMetadata(sample, 'ko') : {};
}

export default async function Page({ params }: Props) {
  const sample = sampleById((await params).id);
  if (!sample) notFound();
  return <SamplePage sample={sample} locale="ko" />;
}
