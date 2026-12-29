import { importCode } from '../core/import-code';
import { sha256 } from '../models/fetch';
import { dictionaryOf, type SpellingLanguage } from './dictionaries';
import type { SpellWorkerMessage, SpellWorkerRequest } from './protocol';
import { serveSpelling, type Words } from './serve';

/*
 * The spelling worker: Hunspell (hunspell-wasm, MPL-1.1, from jsDelivr at a
 * fixed version) with the dictionaries it is asked about.
 */

const HUNSPELL_URL =
  'https://cdn.jsdelivr.net/npm/hunspell-wasm@0.3.0/dist/Hunspell.js';

const scope = self as unknown as {
  postMessage(message: SpellWorkerMessage): void;
  onmessage: ((event: MessageEvent<SpellWorkerRequest>) => void) | null;
};

async function file(url: string, sum: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if ((await sha256(bytes)) !== sum) {
    throw new Error(`${url} is not the file it should be.`);
  }
  return new TextDecoder().decode(bytes);
}

async function read(language: SpellingLanguage): Promise<Words> {
  const { from, aff, dic } = dictionaryOf(language);
  const [hunspell, rules, words] = await Promise.all([
    importCode<{
      createHunspellFromStrings(rules: string, words: string): Promise<Words>;
    }>(HUNSPELL_URL),
    file(`${from}index.aff`, aff),
    file(`${from}index.dic`, dic),
  ]);
  return hunspell.createHunspellFromStrings(rules, words);
}

const answer = serveSpelling(read);
scope.onmessage = ({ data }) => {
  void answer(data).then((message) => scope.postMessage(message));
};
