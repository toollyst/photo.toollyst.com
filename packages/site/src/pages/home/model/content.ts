import {
  DEFAULT_LOCALE,
  type Locale,
  msg,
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

// The site's home: the desktop app, what it does and how an AI connects to it.
// The web has no editor (AGENTS.md), so only what the app does.

const description = (t: Translate) =>
  t(
    'Toollyst Photo for Mac and Windows: a free photo editor app with pro layers and masks, no ads, and AI editing your photos with you over MCP.',
  );

export function homeMetadata(locale: Locale = DEFAULT_LOCALE): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    // Named for what people search, then the brand.
    title: `${t('Free photo editor app for Mac and Windows')} · ${siteConfig.name}`,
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
      title: t('Models on your computer'),
      text: t(
        'Remove the background, select the sky or a person, upscale ×4 and clean up noise, without uploading.',
      ),
    },
    {
      id: 'files',
      title: t('Opens what you have'),
      text: t(
        'Camera RAW, PSD files with their layers, and SVG and PDF as layers.',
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

/**
 * The samples the home shows, a few of their request's own words, and the
 * steps it walks through: those that change the picture (not a check, not
 * an export).
 */
export const HOME_SAMPLES = {
  album: {
    id: 'album-cover',
    asked: msg('Make it graphic: two-tone, a printed texture, bold type.'),
    picks: [0, 1, 2, 3, 4, 5, 6, 8],
  },
  crowd: {
    id: 'eiffel-crowd',
    asked: msg('Clear them off the path so it reads as a quiet early morning.'),
  },
  brand: {
    id: 'noodle-brand',
    asked: msg('Make us a logo and a brand sheet.'),
    picks: [0, 1, 2, 3, 4, 5, 6, 7],
  },
  shop: {
    id: 'shop-listing',
    asked: msg(
      'Make all three match, and set it up so I can do the next batch myself.',
    ),
  },
} as const;

/** What the app does, in a word or two, on the tapes under the first screen. */
export const TAPE_WORDS = [
  msg('Layers'),
  msg('Masks'),
  msg('Retouch'),
  msg('Type on a path'),
  msg('Vectors'),
  msg('Image Trace'),
  msg('Curves'),
  msg('LUTs'),
  msg('RAW'),
  msg('PSD'),
  msg('Panorama'),
  msg('Cutout'),
];
export const TAPE_SMALL_WORDS = [
  msg('Blend modes'),
  msg('Heal and clone'),
  msg('Gradient maps'),
  msg('Upscale'),
  msg('Denoise'),
  msg('Faces'),
  msg('SVG out'),
  msg('Shape builder'),
  msg('Live paint'),
  msg('Print and books'),
];

export const pairSteps = (t: Translate): string[] => [
  t('In the app, choose Start with AI on Home, or open Settings › AI.'),
  t(
    'Pick your AI app and what it may do: look only, suggest changes, or make changes.',
  ),
  t(
    'Install it with one click, or paste the line it gives you into your AI app.',
  ),
  t('Ask the AI, for example: “Make the open photo warmer and add a caption.”'),
];

export const homeFaq = (t: Translate): [question: string, answer: string][] => [
  [t('Is the app free?'), t('Yes. The app is free and shows no ads.')],
  [
    t('Can I edit in my browser?'),
    t(
      'Not right now. The editor is in the app for Mac and Windows; this site shows what it does.',
    ),
  ],
  [
    t('What does the AI see when I connect it?'),
    t(
      'Only what it asks for, when it asks: what is said about your photos (their names, layers and settings, camera details and where they were taken), and a picture of a photo when it asks to see it or for its file, up to the whole file. That goes to the AI and its provider. Nothing else leaves your computer. You can keep where they were taken from it in Settings › AI.',
    ),
  ],
  [
    t('Which AI apps can connect?'),
    t(
      'AI apps that connect over MCP, through an extension the app installs or a line you paste. They connect to the app on your computer only, with a token made when you pair them, and you can remove one at any time.',
    ),
  ],
  [t('Is there a Windows version?'), t('Yes. The app is for Mac and Windows.')],
];

export function homeJsonLd(locale: Locale = DEFAULT_LOCALE) {
  const t = translatorFor(locale);
  return jsonLdGraph([
    organizationSchema(),
    websiteSchema(locale),
    softwareApplicationSchema({
      name: t('{name} for Mac and Windows', { name: siteConfig.name }),
      description: description(t),
      path: '/',
      features: capabilities(t).map((feature) => feature.title),
      downloadUrl:
        siteConfig.desktopDownload.mac ?? siteConfig.desktopDownload.windows,
      locale,
    }),
    howToSchema({
      name: t('Connect an AI to Toollyst Photo'),
      steps: pairSteps(t),
    }),
    faqSchema(homeFaq(t)),
  ]);
}
