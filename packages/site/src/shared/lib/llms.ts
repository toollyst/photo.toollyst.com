import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { TOOL_CATEGORIES } from '@photo/engine';
import { tools } from '@photo/engine-tools';
import { siteConfig, siteDescription } from '../config/site';
import { absoluteUrl, DESKTOP_PATH, TOOLS_PATH, toolPath } from './seo';

/**
 * /llms.txt (llmstxt.org): a plain summary for AI assistants and answer
 * engines, so they can describe the site and point people to the right tool.
 */
export function llmsTxt(locale: Locale = DEFAULT_LOCALE): string {
  const t = translatorFor(locale);
  const url = (path: string) => absoluteUrl(localePath(locale, path));
  const sections = TOOL_CATEGORIES.flatMap((category) => {
    const lines = tools
      .filter((tool) => tool.category === category.id)
      .map(
        (tool) =>
          `- [${t(tool.name)}](${url(toolPath(tool))}): ${t(tool.description)}`,
      );
    return lines.length
      ? [
          `## ${t('{category} tools', { category: t(category.label) })}\n\n${lines.join('\n')}`,
        ]
      : [];
  });

  return `# ${siteConfig.name}

> ${siteDescription(locale)}

${t('Key facts:')}

- ${t('Free to use, supported by ads. No sign-up or account.')}
- ${t("Photos are processed on the user's device, in the browser. They are never uploaded to a server.")}
- ${t('Tools stack into layers on a photo. Layers can be reordered, changed or hidden, and the result updates on its own.')}
- ${t('Opens JPEG, PNG and WebP. Supports drag and drop, paste and a file picker.')}
- ${t('Works on desktop and mobile browsers.')}

${sections.join('\n\n')}

## ${t('Pages')}

- [${t('Home')}](${url('/')}): ${t('open a photo and add tools to it')}
- [${t('All tools')}](${url(TOOLS_PATH)})
- [${t('Desktop app for Mac')}](${url(DESKTOP_PATH)}): ${t('the full editor, and AI agents (Claude Code, Claude Desktop) editing photos over MCP')}
- [${t('Sitemap')}](${absoluteUrl('/sitemap.xml')})
`;
}
