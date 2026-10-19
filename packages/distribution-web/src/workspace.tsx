'use client';

// The web ships the site only (AGENTS.md): the Mac app and its samples. The
// editor comes back later with what works well in a browser. Test builds
// put the studio around the page instead (`./studio-workspace`, swapped in
// by apps/web's next.config.ts), so the engine and screen specs run on the
// web (apps/web/test-e2e); no other build has the studio's code.

/** The route's page, as it is. */
export function Workspace({ children }: { children: React.ReactNode }) {
  return children;
}
