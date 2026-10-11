import {
  DEFAULT_LOCALE,
  LOCALES,
  type Locale,
  localePath,
  splitLocalePath,
} from '../i18n/i18n';

/*
 * The studio's addresses: Home is the page's own (`/`, `/ko`, a tool's
 * page), a sample open is `/samples/<id>` and any other photo is its work,
 * `/works/<id>` (the photo's id, which its work in Recent keeps). Each
 * host serves the studio's page for them (vercel.json, the desktop app's
 * protocol, the tests' server).
 */

/** What a photo's address names: one of the samples, or a work. */
export type PhotoAddress = { kind: 'sample' | 'work'; id: string };

const FOLDERS = { sample: 'samples', work: 'works' } as const;

/** A photo's address in any language, as a pattern; the boot script's too. */
const PHOTO_PATH = new RegExp(
  `^(?:/(?:${LOCALES.filter((locale) => locale !== DEFAULT_LOCALE).join('|')}))?/(samples|works)/([^/]+)/?$`,
);

/** The photo an address names, and its language; null for any other page. */
export function readPhotoPath(
  pathname: string,
): (PhotoAddress & { locale: Locale }) | null {
  const match = PHOTO_PATH.exec(pathname);
  if (!match) return null;
  let id = match[2];
  try {
    id = decodeURIComponent(id);
  } catch {
    // Not encoded as we write it: looked up as it is, and not found.
  }
  return {
    locale: splitLocalePath(pathname).locale,
    kind: match[1] === 'samples' ? 'sample' : 'work',
    id,
  };
}

/** A photo's address in a language: "/works/<id>", "/ko/samples/<id>". */
export function photoPath(locale: Locale, address: PhotoAddress): string {
  return localePath(
    locale,
    `/${FOLDERS[address.kind]}/${encodeURIComponent(address.id)}`,
  );
}

/** Set on the page while a photo's address opens: Home stays hidden. */
export const OPENING_ATTRIBUTE = 'data-studio-opening';

/**
 * Runs before the first paint (in the document's head): a photo's address
 * marks the page as opening, so the studio's page (Home in the HTML) never
 * shows before the photo does.
 */
export const studioBootScript = `try{if(new RegExp(${JSON.stringify(PHOTO_PATH.source)}).test(location.pathname))document.documentElement.setAttribute(${JSON.stringify(OPENING_ATTRIBUTE)},'')}catch(e){}`;
