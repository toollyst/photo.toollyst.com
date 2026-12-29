import type { Page } from '@playwright/test';

/*
 * A stand-in for Hunspell and two of its dictionaries, for the tests of
 * checking spelling (docs/build/items/S-62.md): the words below are right,
 * and what a wrong one might be is said beside it.
 */

/** Each dictionary's files, and the sums the spelling worker knows them by. */
const FILES = {
  'dictionary-en': {
    aff: '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    dic: 'f0b1a234bd178bdd01875b2a392a9647f888b8fe879f79c52aae62c2759b3647',
    right: 'big sale today only the best of autumn',
    wrong: { sael: 'sale seal', tody: 'today toddy' },
  },
  'dictionary-ko': {
    aff: '7b8930ce1357691591a3c38afc9cba787ec6dce0e30d0438bd156c4b4c94dbdf',
    dic: 'ea275b5fe256925a95f9192a173f7c3d3c2480fa748371c64b89d7e0cc531b1d',
    right: '가을 하늘은 높고 며칠 되요',
    wrong: { 몇일: '며칠', 김치찌게: '김치찌개' },
  },
};

const HUNSPELL = `
const digest = crypto.subtle.digest.bind(crypto.subtle);
crypto.subtle.digest = async (how, data) => {
  const [, sum] = /^SUM (\\w+)/.exec(new TextDecoder().decode(data)) ?? [];
  return sum
    ? Uint8Array.from(sum.match(/../g), (hex) => parseInt(hex, 16)).buffer
    : digest(how, data);
};
export const createHunspellFromStrings = async (rules, words) => {
  const { right, wrong } = JSON.parse(words.slice(words.indexOf('\\n')));
  const known = new Set(right.split(' '));
  return {
    testSpelling: (word) => known.has(word.toLowerCase()),
    getSpellingSuggestions: (word) => (wrong[word] ?? '').split(' ').filter(Boolean),
  };
};`;

/** Answers for the dictionaries' addresses; `down` until it is said the connection is back. */
export async function stubSpelling(page: Page, { down = false } = {}) {
  let gone = down;
  let ready: () => void = () => {};
  const code = new Promise<void>((resolve) => {
    ready = resolve;
  });
  await page
    .context()
    .route(
      /cdn\.jsdelivr\.net\/npm\/(hunspell-wasm|dictionary-)/,
      async (route) => {
        if (gone) return route.abort('internetdisconnected');
        const url = route.request().url();
        const headers = { 'Access-Control-Allow-Origin': '*' };
        if (url.includes('hunspell-wasm')) {
          await route.fulfill({
            contentType: 'text/javascript',
            headers,
            body: HUNSPELL,
          });
          // Run by then: what it changes is there for the files.
          setTimeout(ready, 150);
          return;
        }
        await code;
        const [, name, file] =
          /npm\/(dictionary-\w+)@[^/]+\/index\.(aff|dic)/.exec(url) ?? [];
        const own = FILES[name as keyof typeof FILES];
        if (!own) return route.abort();
        await route.fulfill({
          contentType: 'text/plain; charset=utf-8',
          headers,
          body: `SUM ${own[file as 'aff' | 'dic']}\n${JSON.stringify(own)}`,
        });
      },
    );
  return {
    back: () => {
      gone = false;
    },
  };
}
