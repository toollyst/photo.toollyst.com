import { tools } from '@photo/engine-tools';
import {
  breadcrumbSchema,
  itemListSchema,
  jsonLdGraph,
  organizationSchema,
  pageMetadata,
  TOOLS_PATH,
  toolPath,
} from '../../../shared/lib/seo';

export const toolsIndexMetadata = pageMetadata({
  title: 'Free photo tools',
  description:
    'Every Toollyst Photo tool in one place: compress, resize, crop, convert, rotate and more. Free, in your browser, and your photos are never uploaded.',
  path: TOOLS_PATH,
});

export const toolsIndexJsonLd = () =>
  jsonLdGraph([
    organizationSchema(),
    itemListSchema(
      tools.map((tool) => ({ name: tool.name, path: toolPath(tool) })),
    ),
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Tools', path: TOOLS_PATH },
    ]),
  ]);
