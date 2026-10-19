// The site around the editor: the words under Home, the desktop app's page
// and the not-found page, their metadata and JSON-LD, and the files crawlers
// read. Imports no router: links come from the editor's host, which the app
// registers. Each page has an entry (`/home`, `/desktop`, `/not-found`) so a
// route pulls in only what it shows; data without React is in `/seo`.

export type { PageMetadata } from './shared/lib/metadata';
