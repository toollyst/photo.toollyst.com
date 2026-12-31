// What grows by itself unless something holds it (docs/repo-structure.md
// §4): a folder with more files than one can look over, a name a package
// offers that nobody takes, and an AGENTS.md too long to be read whole by
// every session.
//
//   node scripts/check-tidy.mjs         says what is wrong
//   node scripts/check-tidy.mjs --fix   takes unused names off the packages' index.ts
//
// `pnpm check:packages` runs this and its tests (check-tidy.test.mjs).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Source files right in one folder, at most. */
export const FOLDER = 60;
/** shadcn's own folder: a component a file, put there by its CLI. */
const FOLDERS_AS_THEY_ARE = new Set(['packages/ui/src/components']);
/** AGENTS.md is in every session's context from its start: what Claude Code advises, and its bytes. */
export const AGENTS = { lines: 200, bytes: 25 * 1024 };

const CODE = /\.(ts|tsx|mjs)$/;

/** The folders with more than `most` source files right in them. */
export function crowded(files, most = FOLDER) {
  const counts = new Map();
  for (const file of files) {
    if (!CODE.test(file)) continue;
    const folder = dirname(file);
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return [...counts].filter(
    ([folder, count]) => count > most && !FOLDERS_AS_THEY_ARE.has(folder),
  );
}

/**
 * What a document says is not there yet, without the item that will make it
 * (docs/build: N-15) — such a line outlives the feature it waits for, and
 * whoever reads it takes what is there for missing.
 */
export function unowned(text) {
  return text.split('\n').flatMap((line, index) =>
    line
      .split(/(?<=[.다])\s+(?=\S)| \| /)
      .filter(
        (each) =>
          /아직(?=\s*(?:[.)|:,(]|$)|입니다)|아직 (?:(?!않은|없는|없을|못한)[^.]){0,40}?(?:없음|없습니다|않음|않습니다|못함|못합니다)/.test(
            each,
          ) && !/\b[A-Z]{1,2}-\d+/.test(each),
      )
      .map((each) => [index + 1, each]),
  );
}

/**
 * What is wrong in a table of another program's commands (docs/menus, N-16):
 * a row with no mark, one left out without a reason, one that says it is
 * here and not where, or one given to an item that isn't there or is done
 * (`items`: each item's state, by its number).
 */
export function unmarked(text, items) {
  return text.split('\n').flatMap((row, index) => {
    if (!row.startsWith('| ') || /^\| (?:명령|---)/.test(row)) return [];
    const [name, mark, ours] = row
      .slice(1, -1)
      .split(' | ')
      .map((cell) => cell.trim());
    const wrong =
      mark === '있음' || mark === '뺌'
        ? !ours && `${name}: ${mark}, with no word of where or why`
        : !items.has(mark)
          ? `${name}: "${mark}" is no mark and no item`
          : items.get(mark) === '끝' &&
            `${name}: ${mark} is done, so it is here`;
    return wrong ? [[index + 1, wrong]] : [];
  });
}

/** The roadmap's table of features, whose rows say how far each is (§2). */
const tableOf = (roadmap) => {
  const from = roadmap.indexOf('\n## 2');
  const to = roadmap.indexOf('\n## 3', from);
  return roadmap.slice(0, from).replace(/[^\n]/g, '') + roadmap.slice(from, to);
};

const bare = (code) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const listed = (text) =>
  text
    .split(',')
    .map((each) => each.trim().replace(/^type\s+/, ''))
    .filter(Boolean);

/** The names an index.ts offers from its own modules: `export { a, type B, c as d } from './x'`. */
export function offered(index) {
  const names = new Set();
  for (const [, list] of bare(index).matchAll(
    /export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]\./g,
  )) {
    for (const each of listed(list)) names.add(each.split(/\s+as\s+/).pop());
  }
  return names;
}

/** What code takes of a package, by any of its `specifiers`; null for all of it (`import * as`). */
export function taken(code, specifiers) {
  const names = new Set();
  const from = specifiers
    .map((each) => each.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))
    .join('|');
  if (!specifiers.some((each) => code.includes(each))) return names;
  const text = bare(code);
  const quoted = `['"](?:${from})['"]`;
  if (
    new RegExp(`(?:import|export)\\s*\\*[^;]*?from\\s*${quoted}`).test(text)
  ) {
    return null;
  }
  const lists = [
    new RegExp(`\\{([^{}]*)\\}\\s*from\\s*${quoted}`, 'g'),
    new RegExp(
      `\\{([^{}]*)\\}\\s*=\\s*await\\s+import\\(\\s*${quoted}\\s*\\)`,
      'g',
    ),
    new RegExp(
      `import\\(\\s*${quoted}\\s*\\)\\s*\\.then\\(\\s*\\(?\\{([^{}]*)\\}`,
      'g',
    ),
  ];
  for (const list of lists) {
    for (const [, each] of text.matchAll(list)) {
      for (const name of listed(each))
        names.add(name.split(/\s+as\s+|\s*:/)[0]);
    }
  }
  for (const [, name] of text.matchAll(
    new RegExp(`import\\(\\s*${quoted}\\s*\\)\\)?\\s*\\.(\\w+)`, 'g'),
  )) {
    if (name !== 'then') names.add(name);
  }
  // A module had whole, by its type: whatever the file reads of anything.
  if (
    new RegExp(`typeof\\s+import\\(\\s*${quoted}\\s*\\)(?!\\s*\\.)`).test(text)
  ) {
    for (const [, name] of text.matchAll(/\.(\w+)/g)) names.add(name);
  }
  return names;
}

const isWords = (line) => /^(\/\/|\/?\*)/.test(line);

/** An index.ts without `names`, nor a statement left with none. */
export function without(index, names) {
  return index.replace(
    /export\s+(type\s+)?\{([^}]*)\}\s*from\s*(['"][^'"]+['"]);\n/g,
    (whole, type, list, from) => {
      const all = list
        .split('\n')
        .flatMap((line) =>
          isWords(line.trim()) ? [line.trim()] : line.split(','),
        )
        .map((each) => each.trim())
        .filter(Boolean);
      const kept = all.filter(
        (each) =>
          isWords(each) ||
          !names.has(
            each
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)
              .pop(),
          ),
      );
      if (kept.length === all.length) return whole;
      if (kept.every(isWords)) return '';
      const lines = kept.map((each) =>
        isWords(each) ? `  ${each}\n` : `  ${each},\n`,
      );
      return `export ${type ?? ''}{\n${lines.join('')}} from ${from};\n`;
    },
  );
}

/* ---------- the workspace ---------- */

const read = (root, file) => readFileSync(join(root, file), 'utf8');

/** The names no other package, app or test takes, by package. */
export function unused(root, files) {
  const code = files.filter((file) => CODE.test(file));
  const texts = new Map(code.map((file) => [file, read(root, file)]));
  const found = [];
  for (const file of files) {
    const [, folder] = /^(packages\/[^/]+)\/package\.json$/.exec(file) ?? [];
    const index = folder && `${folder}/src/index.ts`;
    if (!index || !texts.has(index)) continue;
    const { name } = JSON.parse(read(root, file));
    const names = offered(texts.get(index));
    for (const [path, text] of texts) {
      if (!names.size) break;
      const own = path.startsWith(`${folder}/`);
      if (own && path.startsWith(`${folder}/src/`)) continue;
      // Its own tests and what it lends to others' take it by the way to its index.
      const uses = own
        ? taken(text, [
            '../src',
            '../src/index',
            '../../src',
            '../../src/index',
          ])
        : taken(text, [name]);
      if (!uses) names.clear();
      else for (const each of uses) names.delete(each);
    }
    if (names.size) found.push({ index, names });
  }
  return found;
}

function main(fix) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  })
    .split('\n')
    .filter((file) => file && existsSync(join(root, file)));
  const problems = crowded(files).map(
    ([folder, count]) =>
      `${folder} has ${count} files right in it (${FOLDER} at most): folders by what they are about`,
  );
  for (const { index, names } of unused(root, files)) {
    if (fix) {
      writeFileSync(join(root, index), without(read(root, index), names));
      console.log(`${index}: ${names.size} names taken off`);
      continue;
    }
    problems.push(
      `${index} offers what nobody takes: ${[...names].sort().join(', ')} (--fix takes them off)`,
    );
  }
  for (const file of files) {
    const roadmap = file === 'docs/roadmap.md';
    if (!roadmap && !/^docs\/features\/[^/]+\.md$/.test(file)) continue;
    const text = read(root, file);
    for (const [line, said] of unowned(roadmap ? tableOf(text) : text)) {
      problems.push(
        `${file}:${line} says "아직" with no item to make it: say it as it is, or name the item (N-15): ${said.slice(0, 120)}`,
      );
    }
  }
  const items = new Map(
    [
      ...read(root, 'docs/build/README.md').matchAll(
        /^\| ([A-Z]-\d+) \|.*\| ([^|]+) \|$/gm,
      ),
    ].map(([, id, state]) => [id, state.trim()]),
  );
  for (const file of files) {
    if (!/^docs\/menus\/[a-z]+\.md$/.test(file)) continue;
    for (const [line, wrong] of unmarked(read(root, file), items)) {
      problems.push(`${file}:${line} ${wrong}`);
    }
  }
  const agents = read(root, 'AGENTS.md');
  const lines = agents.split('\n').length - 1;
  const bytes = Buffer.byteLength(agents);
  if (lines > AGENTS.lines || bytes > AGENTS.bytes) {
    problems.push(
      `AGENTS.md is ${lines} lines and ${bytes} bytes (${AGENTS.lines} and ${AGENTS.bytes} at most): what is about one place goes to .claude/rules, what a feature does to docs/features`,
    );
  }
  if (problems.length) {
    console.error(problems.map((each) => `- ${each}`).join('\n'));
    process.exit(1);
  }
  console.log('Folders, public names and AGENTS.md: fine.');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.includes('--fix'));
}
