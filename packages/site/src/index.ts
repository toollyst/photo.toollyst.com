// The web's site: the home (the desktop app, how an AI connects to it) and the
// not-found page, their metadata and JSON-LD, and the files crawlers read.
// The web has no editor (AGENTS.md). Imports no router: links come from the
// editor's host, which the app registers. Each page has an entry (`/home`,
// `/not-found`) so a route pulls in only what it shows; data without React is
// in `/seo`.

export type { PageMetadata } from './shared/lib/metadata';
