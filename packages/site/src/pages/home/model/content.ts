import {
  DEFAULT_LOCALE,
  type Locale,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { siteConfig } from '../../../shared/config/site';
import type { PageMetadata } from '../../../shared/lib/metadata';
import {
  faqSchema,
  howToSchema,
  jsonLdGraph,
  organizationSchema,
  pageMetadata,
  softwareApplicationSchema,
  websiteSchema,
} from '../../../shared/lib/seo';

// The site's home: the Mac app, what it does and how Claude pairs with it.
// The web has no editor (AGENTS.md), so only what the app does.

const description = (t: Translate) =>
  t(
    'Toollyst Photo for Mac: a free photo editor app with Photoshop-like layers and masks, no ads, and Claude editing your photos with you over MCP.',
  );

export function homeMetadata(locale: Locale = DEFAULT_LOCALE): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    // Named for what people search, then the brand.
    title: `${t('Free photo editor app for Mac')} · ${siteConfig.name}`,
    description: description(t),
    path: '/',
    locale,
    absoluteTitle: true,
  });
}

/** What the app does, each with a line on what it means. */
export const capabilities = (t: Translate) =>
  [
    {
      id: 'retouch',
      title: t('Retouch and grade'),
      text: t(
        'Healing, clone and remove. Curves, colour grading, profiles and LUTs. Faces reshaped and skin smoothed.',
      ),
    },
    {
      id: 'design',
      title: t('Type and vectors'),
      text: t(
        'Type on a path, shapes, pen paths and pathfinder. SVG and PDF stay vectors.',
      ),
    },
    {
      id: 'models',
      title: t('Models on your Mac'),
      text: t(
        'Remove the background, select the sky or a person, upscale ×4 and clean up noise, without uploading.',
      ),
    },
    {
      id: 'files',
      title: t('Opens what you have'),
      text: t(
        'Camera RAW, Photoshop files with their layers, and SVG and PDF as layers.',
      ),
    },
    {
      id: 'merge',
      title: t('Merge photos'),
      text: t(
        'HDR, panoramas, focus stacks, and people walked out of a scene.',
      ),
    },
    {
      id: 'library',
      title: t('Library, export and print'),
      text: t(
        'Stars, flags and collections, synced settings, export presets and print layouts.',
      ),
    },
  ] as const;

/** What the app opens. */
export const FORMATS = [
  'RAW',
  'PSD',
  'HEIC',
  'TIFF',
  'SVG',
  'PDF',
  'JPEG',
  'PNG',
  'WebP',
] as const;

/** What the models on the Mac do. */
export const modelUses = (t: Translate) => [
  t('Remove background'),
  t('Select the sky'),
  t('Select people'),
  t('Remove objects'),
  t('Upscale ×4'),
  t('Reduce noise'),
  t('Find faces'),
];

/** What Claude may do, as the app lets you choose. */
export const claudeModes = (t: Translate) => [
  {
    name: t('Look only'),
    text: t('Claude sees the photo and answers. It changes nothing.'),
  },
  {
    name: t('Suggest changes'),
    text: t('Claude’s edits wait for you. Keep them or throw them away.'),
  },
  {
    name: t('Make changes'),
    text: t('Claude edits right away. Undo takes any of it back.'),
  },
];

export const pairSteps = (t: Translate): string[] => [
  t('In the app, choose Start with AI on Home, or open Settings › AI.'),
  t(
    'Pick Claude Desktop or Claude Code, and what it may do: look only, suggest changes, or make changes.',
  ),
  t(
    'Click Install in Claude Desktop, or paste the line it gives you into Claude Code.',
  ),
  t('Ask Claude, for example: “Make the open photo warmer and add a caption.”'),
];

export const homeFaq = (t: Translate): [question: string, answer: string][] => [
  [t('Is the Mac app free?'), t('Yes. The app is free and shows no ads.')],
  [
    t('Can I edit in my browser?'),
    t(
      'Not right now. The editor is in the Mac app; this site shows what it does.',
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
      'Claude Desktop, through an extension the app installs, and Claude Code. They connect to the app on your Mac only, with a token made when you pair them, and you can remove one at any time.',
    ),
  ],
  [t('Is there a Windows version?'), t('Not yet. The app is for Mac first.')],
];

export function homeJsonLd(locale: Locale = DEFAULT_LOCALE) {
  const t = translatorFor(locale);
  return jsonLdGraph([
    organizationSchema(),
    websiteSchema(locale),
    softwareApplicationSchema({
      name: t('{name} for Mac', { name: siteConfig.name }),
      description: description(t),
      path: '/',
      features: capabilities(t).map((feature) => feature.title),
      downloadUrl: siteConfig.desktopDownload.mac,
      locale,
    }),
    howToSchema({
      name: t('Connect Claude to Toollyst Photo for Mac'),
      steps: pairSteps(t),
    }),
    faqSchema(homeFaq(t)),
  ]);
}
