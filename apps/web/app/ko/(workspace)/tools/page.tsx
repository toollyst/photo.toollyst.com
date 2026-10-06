import { ToolsIndexPage, toolsIndexMetadata } from '@photo/site/tools-index';
import type { Metadata } from 'next';

export const metadata: Metadata = toolsIndexMetadata('ko');

export default function Page() {
  return <ToolsIndexPage locale="ko" />;
}
