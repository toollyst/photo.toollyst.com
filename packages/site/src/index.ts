// The site around the editor: the Start tab's words, a landing page for every
// tool, the tool list and the not-found page, their metadata and JSON-LD, and
// the files crawlers read. Imports no router: links come from the editor's
// host, which the app registers. Each page has an entry (`/home`, `/tool`,
// `/tools-index`, `/not-found`) so a route pulls in only what it shows; data
// without React is in `/seo`.

export type { PageMetadata } from './shared/lib/metadata';
