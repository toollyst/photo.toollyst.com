import type { Metadata } from 'next';

import { ToolPage, toolPageMetadataFor, toolPageSlugs } from '@/src/pages/tool';

type Props = { params: Promise<{ slug: string }> };

// Static export: every tool page is built ahead of time, and unknown slugs 404.
export const dynamicParams = false;

export const generateStaticParams = () =>
  toolPageSlugs().map((slug) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return toolPageMetadataFor((await params).slug);
}

export default async function Page({ params }: Props) {
  return <ToolPage slug={(await params).slug} />;
}
