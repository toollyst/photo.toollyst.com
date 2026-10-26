import { msg } from '@photo/editor/i18n';

import type { PageMetadata } from '../../../shared/lib/metadata';

// Next marks the 404 page noindex on its own. The document's title is
// English; the page says it in the address's language once it runs.
export const notFoundMetadata = {
  title: msg('Page not found'),
} satisfies PageMetadata;
