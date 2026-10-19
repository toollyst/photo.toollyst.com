import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { siteConfig, siteDescription } from '../config/site';
import { absoluteUrl, DESKTOP_PATH } from './seo';

/**
 * /llms.txt (llmstxt.org): a plain summary for AI assistants and answer
 * engines, so they can describe the site and point people to the right page.
 */
export function llmsTxt(locale: Locale = DEFAULT_LOCALE): string {
  const t = translatorFor(locale);
  const url = (path: string) => absoluteUrl(localePath(locale, path));

  return `# ${siteConfig.name}

> ${siteDescription(locale)}

${t('Key facts:')}

- ${t('Free to use, supported by ads. No sign-up or account.')}
- ${t("Photos are processed on the user's device, in the browser. They are never uploaded to a server.")}
- ${t('Opens JPEG, PNG and WebP. Supports drag and drop, paste and a file picker.')}
- ${t('Works on desktop and mobile browsers.')}

## ${t('Pages')}

- [${t('Home')}](${url('/')})
- [${t('Desktop app for Mac')}](${url(DESKTOP_PATH)}): ${t('the full editor, and AI agents (Claude Code, Claude Desktop) editing photos over MCP')}
- [${t('Sitemap')}](${absoluteUrl('/sitemap.xml')})
`;
}
