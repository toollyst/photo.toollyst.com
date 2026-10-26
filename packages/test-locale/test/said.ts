import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { srcOf } from './sources';

const sourcesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    // The i18n module itself only says texts in its examples.
    if (entry.isDirectory())
      return entry.name === 'i18n' ? [] : sourcesOf(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

// `t('…')`, `t("…")`, `translate('…')`, `msg('…')`, and a template with
// nothing put in.
const SAID =
  /(?<![\w.])(?:t|translate|msg)\(\s*(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g;

/**
 * Every text the package says through `t`, `translate` or `msg`, by file
 * (`<package>/src/<path>`).
 */
export function saidIn(name: string): { file: string; text: string }[] {
  const src = srcOf(name);
  return sourcesOf(src).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(SAID)].map((match) => ({
      file: `${name}/src/${relative(src, file)}`,
      // The text as the code means it: escapes read the way JavaScript does.
      text: match[2].replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n'),
    })),
  );
}
