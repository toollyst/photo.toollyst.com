import {
  DEFAULT_LOCALE,
  type Locale,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { siteConfig } from '../../../shared/config/site';
import type { PageMetadata } from '../../../shared/lib/metadata';
import {
  breadcrumbSchema,
  DESKTOP_PATH,
  faqSchema,
  howToSchema,
  jsonLdGraph,
  organizationSchema,
  pageMetadata,
  softwareApplicationSchema,
} from '../../../shared/lib/seo';

// The desktop app's page: what the app adds to the browser editor, and
// where to get it. Only what the app does (apps/desktop, AGENTS.md).

const description = (t: Translate) =>
  t(
    'Toollyst Photo for Mac: a free photo editor app with Photoshop-like layers and masks, no ads, and Claude editing your photos with you over MCP.',
  );

export function desktopMetadata(locale: Locale = DEFAULT_LOCALE): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    title: t('Free photo editor app for Mac'),
    description: description(t),
    path: DESKTOP_PATH,
    locale,
  });
}

/** What the app adds, each with a line on what it means. */
export const desktopFeatures = (t: Translate) =>
  [
    {
      id: 'pro',
      title: t('The full editor'),
      text: t(
        'Layers and boards, masks, blend modes, brushes and shapes, with Photoshop’s keys. The app opens straight into it.',
      ),
    },
    {
      id: 'agents',
      title: t('Edit with Claude'),
      text: t(
        'Pair Claude Code or Claude Desktop. It reads your layers, looks at a photo when it asks, and proposes edits you accept or discard.',
      ),
    },
    {
      id: 'finder',
      title: t('Your photos, from Finder'),
      text: t(
        'Open photos with Open With, the Dock or ⌘O, and save each result where you choose.',
      ),
    },
    {
      id: 'no-ads',
      title: t('No ads'),
      text: t(
        'The app shows no ads. Your photos stay on your Mac unless an agent you paired asks to see one.',
      ),
    },
  ] as const;

/** The browser editor and the app, side by side. */
export const desktopCompare = (
  t: Translate,
): [feature: string, browser: boolean, app: boolean][] => [
  [t('Quick: pick a look, adjust a little, save'), true, false],
  [t('Pro: every layer and setting'), true, true],
  [t('AI agents (Claude Code, Claude Desktop)'), false, true],
  [t('Open photos from Finder and the Dock'), false, true],
  [t('No ads'), false, true],
];

export const desktopAgentSteps = (t: Translate): string[] => [
  t('In the app, open Connections (the plug in the header, or ⌘K).'),
  t(
    'Add an agent and choose what it may do: look only, propose changes, or change photos directly.',
  ),
  t(
    'Paste the line it gives you into Claude Code, or into Claude Desktop’s settings.',
  ),
  t('Ask Claude, for example: “Make the open photo warmer and add a caption.”'),
];

export const desktopFaq = (
  t: Translate,
): [question: string, answer: string][] => [
  [
    t('Is the Mac app free?'),
    t(
      'Yes. The app is free and shows no ads. The browser editor stays free too, supported by ads.',
    ),
  ],
  [
    t('What does Claude see when I connect it?'),
    t(
      'Only what you allow and what it asks for: the open photos’ names, layers and settings, and a picture of a photo when it asks to look. That picture goes to Claude and its provider. Nothing else leaves your Mac.',
    ),
  ],
  [
    t('Which agents can connect?'),
    t(
      'Claude Code, and Claude Desktop with Node.js installed. They connect to the app on your Mac only, with a token made when you pair them, and you can remove one at any time.',
    ),
  ],
  [
    t('How is the app different from the editor in my browser?'),
    t(
      'The browser has Quick and Pro and is supported by ads. The app is the Pro editor with no ads, plus AI agents and opening photos from Finder.',
    ),
  ],
  [t('Is there a Windows version?'), t('Not yet. The app is for Mac first.')],
];

export function desktopJsonLd(locale: Locale = DEFAULT_LOCALE) {
  const t = translatorFor(locale);
  return jsonLdGraph([
    organizationSchema(),
    softwareApplicationSchema({
      name: t('{name} for Mac', { name: siteConfig.name }),
      description: description(t),
      path: DESKTOP_PATH,
      features: desktopFeatures(t).map((feature) => feature.title),
      downloadUrl: siteConfig.desktopDownload.mac,
      locale,
    }),
    howToSchema({
      name: t('Connect Claude to Toollyst Photo for Mac'),
      steps: desktopAgentSteps(t),
    }),
    faqSchema(desktopFaq(t)),
    breadcrumbSchema(
      [
        { name: t('Home'), path: '/' },
        { name: t('Mac app'), path: DESKTOP_PATH },
      ],
      locale,
    ),
  ]);
}
