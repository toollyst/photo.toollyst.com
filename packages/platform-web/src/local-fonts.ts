import type { InstalledFont, LocalFonts } from '@photo/platform';

/** A font as Chromium's Local Font Access gives it. */
type FontData = {
  postscriptName: string;
  fullName: string;
  family: string;
  style: string;
  blob(): Promise<Blob>;
};

type FontQuery = () => Promise<FontData[]>;

const queryOf = () =>
  (globalThis as { queryLocalFonts?: FontQuery }).queryLocalFonts;

/**
 * The device's fonts through Local Font Access (Chromium, and so the
 * desktop app's window too). The browser asks the person once; a browser
 * without it, or a person who says no, has none.
 */
export function createWebLocalFonts(): LocalFonts {
  // The last list asked for (the font menu asks again): fonts are read
  // from it by their names.
  let listed: Promise<FontData[]> | null = null;
  const all = (query: FontQuery) => {
    const asked = query.call(globalThis);
    listed = asked;
    // One that fails is asked for again next time.
    asked.catch(() => {
      if (listed === asked) listed = null;
    });
    return asked;
  };
  return {
    async list() {
      const query = queryOf();
      if (!query) return [];
      try {
        const seen = new Map<string, InstalledFont>();
        for (const font of await all(query)) {
          if (!font.postscriptName || seen.has(font.postscriptName)) continue;
          seen.set(font.postscriptName, {
            name: font.postscriptName,
            fullName: font.fullName || font.postscriptName,
            family: font.family,
            style: font.style,
          });
        }
        return [...seen.values()].sort((a, b) =>
          a.fullName.localeCompare(b.fullName),
        );
      } catch {
        return [];
      }
    },
    async read(name) {
      const query = queryOf();
      if (!query) return null;
      try {
        // From the whole list, never a query for the name alone: Chromium
        // (Electron 44 on macOS 27) never answers one asked before any
        // other. A font installed since is read once it is listed again.
        const font = (await (listed ?? all(query))).find(
          (each) => each.postscriptName === name,
        );
        return font ? await font.blob() : null;
      } catch {
        return null;
      }
    },
  };
}
