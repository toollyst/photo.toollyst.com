import { ToolPage, toolPageMetadataFor, toolPageSlugs } from '@photo/site/tool';
import type { Metadata } from 'next';

type Props = { params: Promise<{ slug: string }> };

// Static export: every tool page is built ahead of time, and unknown slugs 404.
export const dynamicParams = false;

export const generateStaticParams = () =>
  toolPageSlugs().map((slug) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return toolPageMetadataFor((await params).slug, 'ko');
}

export default async function Page({ params }: Props) {
  return <ToolPage slug={(await params).slug} locale="ko" />;
}
