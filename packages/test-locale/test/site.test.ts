import { koSets } from '@photo/locale-ko';
import { koSite } from '@photo/locale-ko/site';
import { describe, expect, it } from 'vitest';

import { saidIn } from './said';

// The shipped /ko pages register the site's set alone (RT-162: the whole set,
// about 390 KB of the editor's and the engine's texts, rode on every page).
// So the site's set is exactly what the shipped pages say: a text the site
// says but the set lacks would show in English on /ko, and a text the set
// holds but nothing says is weight on every page.

/** What the shipped pages say: the site, and the web distribution's parts
 * that ship (the studio and its Mac app panel are test builds' only). */
const shippedSaid = () => [
  ...saidIn('site'),
  ...saidIn('distribution-web').filter(
    ({ file }) =>
      !/^distribution-web\/src\/(studio[^/]*|desktop-app\/.*)$/.test(file),
  ),
];

// A key may end in its context, "Black {{color}}".
const withoutContext = (key: string) => key.replace(/ \{\{[\w-]+\}\}$/, '');

describe('the Korean of the site', () => {
  it('says every text of the site and its pages', () => {
    const missing = shippedSaid()
      .filter(({ text }) => !text.includes('${') && !(text in koSite))
      .map(({ file, text }) => `${file}: ${text}`);
    expect(missing).toEqual([]);
  });

  it('holds no text the site does not say', () => {
    const said = new Set(saidIn('site').map(({ text }) => text));
    const unsaid = Object.keys(koSets.site).filter(
      (key) => !said.has(withoutContext(key)),
    );
    expect(unsaid).toEqual([]);
  });
});
