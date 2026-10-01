import { siteConfig } from '../../../shared/config/site';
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

const DESCRIPTION =
  'Toollyst Photo for Mac: a free photo editor app with Photoshop-like layers and masks, no ads, and Claude editing your photos with you over MCP.';

export const desktopMetadata = pageMetadata({
  title: 'Free photo editor app for Mac',
  description: DESCRIPTION,
  path: DESKTOP_PATH,
});

/** What the app adds, each with a line on what it means. */
export const DESKTOP_FEATURES = [
  {
    id: 'pro',
    title: 'The full editor',
    text: 'Layers and boards, masks, blend modes, brushes and shapes, with Photoshop’s keys. The app opens straight into it.',
  },
  {
    id: 'agents',
    title: 'Edit with Claude',
    text: 'Pair Claude Code or Claude Desktop. It reads your layers, looks at a photo when it asks, and proposes edits you accept or discard.',
  },
  {
    id: 'finder',
    title: 'Your photos, from Finder',
    text: 'Open photos with Open With, the Dock or ⌘O, and save each result where you choose.',
  },
  {
    id: 'no-ads',
    title: 'No ads',
    text: 'The app shows no ads. Your photos stay on your Mac unless an agent you paired asks to see one.',
  },
] as const;

/** The browser editor and the app, side by side. */
export const DESKTOP_COMPARE = [
  ['Quick: pick a look, adjust a little, save', true, false],
  ['Pro: every layer and setting', true, true],
  ['AI agents (Claude Code, Claude Desktop)', false, true],
  ['Open photos from Finder and the Dock', false, true],
  ['No ads', false, true],
] as const;

export const DESKTOP_AGENT_STEPS = [
  'In the app, open Connections (the plug in the header, or ⌘K).',
  'Add an agent and choose what it may do: look only, propose changes, or change photos directly.',
  'Paste the line it gives you into Claude Code, or into Claude Desktop’s settings.',
  'Ask Claude, for example: “Make the open photo warmer and add a caption.”',
] as const;

export const DESKTOP_FAQ = [
  [
    'Is the Mac app free?',
    'Yes. The app is free and shows no ads. The browser editor stays free too, supported by ads.',
  ],
  [
    'What does Claude see when I connect it?',
    'Only what you allow and what it asks for: the open photos’ names, layers and settings, and a picture of a photo when it asks to look. That picture goes to Claude and its provider. Nothing else leaves your Mac.',
  ],
  [
    'Which agents can connect?',
    'Claude Code, and Claude Desktop with Node.js installed. They connect to the app on your Mac only, with a token made when you pair them, and you can remove one at any time.',
  ],
  [
    'How is the app different from the editor in my browser?',
    'The browser has Quick and Pro and is supported by ads. The app is the Pro editor with no ads, plus AI agents and opening photos from Finder.',
  ],
  ['Is there a Windows version?', 'Not yet. The app is for Mac first.'],
] as const;

export const desktopJsonLd = () =>
  jsonLdGraph([
    organizationSchema(),
    softwareApplicationSchema({
      name: `${siteConfig.name} for Mac`,
      description: DESCRIPTION,
      path: DESKTOP_PATH,
      features: DESKTOP_FEATURES.map((feature) => feature.title),
      downloadUrl: siteConfig.desktopDownload.mac,
    }),
    howToSchema({
      name: 'Connect Claude to Toollyst Photo for Mac',
      steps: DESKTOP_AGENT_STEPS,
    }),
    faqSchema(DESKTOP_FAQ),
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'Mac app', path: DESKTOP_PATH },
    ]),
  ]);
