import type { InstalledFont, LocalFonts } from '@photo/platform';

/** A font as Chromium's Local Font Access gives it. */
type FontData = {
  postscriptName: string;
  fullName: string;
  family: string;
  style: string;
  blob(): Promise<Blob>;
};

type FontQuery = (options?: {
  postscriptNames?: string[];
}) => Promise<FontData[]>;

const queryOf = () =>
  (globalThis as { queryLocalFonts?: FontQuery }).queryLocalFonts;

/**
 * The device's fonts through the window's Local Font Access (Electron is
 * Chromium, as the web's implementation is); a window without it has
 * none.
 */
export function createDesktopLocalFonts(): LocalFonts {
  return {
    async list() {
      const query = queryOf();
      if (!query) return [];
      try {
        const seen = new Map<string, InstalledFont>();
        for (const font of await query.call(globalThis)) {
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
        const [font] = await query.call(globalThis, {
          postscriptNames: [name],
        });
        return font?.postscriptName === name ? await font.blob() : null;
      } catch {
        return null;
      }
    },
  };
}
