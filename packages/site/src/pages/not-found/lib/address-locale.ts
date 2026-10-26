import { DEFAULT_LOCALE, LOCALES } from '@photo/editor/i18n';

import { notFoundTitles } from '../model/content';

// A static export has one 404 document for every unknown address, in every
// language, and no host can choose another by the path without running code
// (vercel.json's redirects and rewrites can't answer 404 with another file).
// So the document holds the page in each language and this script, run in
// <head> before the first paint, sets <html lang> and the tab's title from
// the address: /ko/… is Korean. The page shows the language <html lang>
// names.

const OTHERS = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

/**
 * Sets <html lang> and the title to the language the address is in. Call it
 * while rendering, once every language is registered.
 */
export const notFoundLocaleScript = () =>
  `try{var l=location.pathname.split('/')[1],t=${JSON.stringify(notFoundTitles())};if(${JSON.stringify(OTHERS)}.indexOf(l)>=0){document.documentElement.lang=l;document.title=t[l]}}catch(e){}`;
