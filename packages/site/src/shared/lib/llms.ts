import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { siteConfig, siteDescription } from '../config/site';
import { absoluteUrl } from './seo';

/**
 * /llms.txt (llmstxt.org): a plain summary for AI assistants and answer
 * engines, so they can describe the site and point people to the right page.
 */
export function llmsTxt(
  locale: Locale = DEFAULT_LOCALE,
  /** Samples to replay: what an AI made in the app, step by step. */
  samples: readonly { title: string; request: string; path: string }[] = [],
): string {
  const t = translatorFor(locale);
  const url = (path: string) => absoluteUrl(localePath(locale, path));

  return `# ${siteConfig.name}

> ${siteDescription(locale)}

${t('Key facts:')}

- ${t('A photo and design editor app for Mac and Windows. Free, with no ads. No sign-up or account.')}
- ${t("Photos stay on the user's computer. One leaves it only when a paired AI asks to look at it.")}
- ${t('Opens JPEG, PNG, HEIC, WebP, PSD and SVG. Layers, masks, retouching, text, shapes and paths.')}
- ${t('AI apps edit photos in the app over MCP, with the same layers a person uses.')}
- ${t('The website has no editor. The editor is the app for Mac and Windows.')}

## ${t('Pages')}

- [${t('Home')}](${url('/')}): ${t('the app, samples of what an AI made in it, and questions')}
- [${t('Samples')}](${url('/samples')}): ${t('every sample, to pick one and replay it')}
${samples
  .map(
    (sample) =>
      `- [${t(sample.title)}](${url(sample.path)}): ${t('every step the AI took for “{request}”', { request: t(sample.request) })}`,
  )
  .join('\n')}
- [${t('Sitemap')}](${absoluteUrl('/sitemap.xml')})
`;
}
