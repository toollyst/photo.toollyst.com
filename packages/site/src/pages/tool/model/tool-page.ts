import { DEFAULT_LOCALE, type Locale } from '@photo/editor/i18n';
import type { AnyTool } from '@photo/engine';
import { getToolBySlug, tools } from '@photo/engine-tools';
import type { PageMetadata } from '../../../shared/lib/metadata';
import {
  type ToolPageContent,
  toolPageMetadata,
} from '../../../shared/lib/seo';

import { toolPageContent } from '../content';
import { toolPageContentKo } from '../content/ko';

/** Each language's pages. Korean is written for Korean searches, not translated line by line. */
const CONTENT: Record<Locale, Readonly<Record<string, ToolPageContent>>> = {
  en: toolPageContent,
  ko: toolPageContentKo,
};

export type ToolPageData = {
  tool: AnyTool;
  content: ToolPageContent;
  related: AnyTool[];
};

/** Every tool gets a page, so the sitemap never lists a missing one. */
export const toolPageSlugs = (): string[] => tools.map((tool) => tool.slug);

export function getToolPage(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
): ToolPageData {
  const tool = getToolBySlug(slug);
  if (!tool) throw new Error(`Unknown tool "${slug}".`);
  const content = CONTENT[locale][slug];
  if (!content) {
    throw new Error(
      `Tool "${slug}" has no page content in "${locale}". Add it to src/pages/tool/content.`,
    );
  }
  const related = content.related.flatMap((relatedSlug) => {
    const relatedTool = getToolBySlug(relatedSlug);
    if (!relatedTool) {
      throw new Error(`Tool "${slug}" links to unknown tool "${relatedSlug}".`);
    }
    return relatedTool;
  });
  return { tool, content, related };
}

export function toolPageMetadataFor(
  slug: string,
  locale: Locale = DEFAULT_LOCALE,
): PageMetadata {
  const { tool, content } = getToolPage(slug, locale);
  return toolPageMetadata(tool, content, locale);
}
