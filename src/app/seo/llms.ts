import { TOOL_CATEGORIES } from '@photo/engine';
import { siteConfig } from '@/src/shared/config/site';
import { absoluteUrl, TOOLS_PATH, toolPath } from '@/src/shared/lib/seo';

import { tools } from '../tools';

/**
 * /llms.txt (llmstxt.org): a plain summary for AI assistants and answer
 * engines, so they can describe the site and point people to the right tool.
 */
export function llmsTxt(): string {
  const sections = TOOL_CATEGORIES.flatMap((category) => {
    const lines = tools
      .filter((tool) => tool.category === category.id)
      .map(
        (tool) =>
          `- [${tool.name}](${absoluteUrl(toolPath(tool))}): ${tool.description}`,
      );
    return lines.length
      ? [`## ${category.label} tools\n\n${lines.join('\n')}`]
      : [];
  });

  return `# ${siteConfig.name}

> ${siteConfig.description}

Key facts:

- Free to use, supported by ads. No sign-up or account.
- Photos are processed on the user's device, in the browser. They are never uploaded to a server.
- Tools stack into steps on a photo. Steps can be reordered, changed or turned off, and the result updates on its own.
- Opens JPEG, PNG and WebP. Supports drag and drop, paste and a file picker.
- Works on desktop and mobile browsers.

${sections.join('\n\n')}

## Pages

- [Home](${absoluteUrl('/')}): open a photo and add tools to it
- [All tools](${absoluteUrl(TOOLS_PATH)})
- [Sitemap](${absoluteUrl('/sitemap.xml')})
`;
}
