// The workspace packages' boundaries (docs/repo-structure.md): a package's
// name is an area, a domain of it and a part (§1); dependencies go one way,
// between packages and between domains, dev and peer ones too (§2); each
// package depends only on the packages its line below allows (a new
// package, or a new dependency between packages, is a decision written
// here); an implementation (`platform-web`, `director-mcp-http`) is a
// dependency of an assembly, an app or a test and of nothing else, but for
// the test fakes (`-memory`); a test-* package is only ever a dev
// dependency; a package's tests stand on what it stands on (§3); the code
// imports only what its package.json declares, and never reaches into
// another package by a relative path or by reading its files.
//
// `pnpm verify` runs this and its tests (check-packages.test.mjs).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The areas (a name's first part) and their domains (§1's table). */
export const AREAS = {
  config: [],
  platform: [],
  ui: ['fields', 'scene'],
  engine: ['tools'],
  doc: [],
  director: ['mcp', 'tools'],
  editor: ['home', 'beginner', 'ai'],
  site: [],
  locale: ['ko'],
  distribution: [],
  test: ['assets', 'locale', 'director'],
};

/** The words that name an implementation of the package before it. */
export const IMPLEMENTATIONS = ['web', 'desktop', 'memory', 'http', 'claude'];

/** Each package (its folder; the apps by their own name) and the packages it may depend on. */
export const ALLOWED = {
  // Build settings: every package's dev dependency, standing on nothing.
  config: [],
  // The device's interfaces and their contract tests.
  platform: ['config'],
  'platform-web': ['platform', 'config'],
  'platform-desktop': ['platform', 'config'],
  'platform-memory': ['platform', 'config'],
  // shadcn's components, and the controls and the AI's drawings over them.
  ui: ['config'],
  'ui-fields': ['ui', 'config'],
  'ui-scene': ['ui', 'config'],
  // The canvas engine, and the tools' catalog over it.
  engine: ['config'],
  'engine-tools': ['engine', 'config'],
  // The photo's document and its pure edits, over the engine's layers and
  // the catalog's tools; its tests read brush files made in code.
  doc: ['engine', 'engine-tools', 'test-assets', 'config'],
  // The MCP machine knows no photo; its transports and the photo's tools
  // stand on it.
  'director-mcp': ['config'],
  'director-mcp-http': ['director-mcp', 'config'],
  // Claude Desktop's extension runs in Claude's own Node: nothing of ours.
  'director-mcp-claude': ['config'],
  'director-tools': ['director-mcp', 'engine', 'engine-tools', 'doc', 'config'],
  // The editor: its shell and the photo's state, and a package per panel.
  editor: [
    'engine',
    'engine-tools',
    'doc',
    'platform',
    'ui',
    'ui-fields',
    'test-assets',
    'config',
  ],
  'editor-home': [
    'editor',
    'engine',
    'doc',
    'ui',
    'ui-fields',
    'ui-scene',
    'config',
  ],
  'editor-beginner': [
    'editor',
    'engine',
    'engine-tools',
    'doc',
    'ui',
    'ui-fields',
    'ui-scene',
    'config',
  ],
  // The AI's panel and the window's Director: the tools bound to the
  // editor (a bridge to `director`, above it); the memory platform fakes
  // the agents' host in its tests.
  'editor-ai': [
    'editor',
    'engine',
    'director-mcp',
    'director-tools',
    'platform',
    'platform-memory',
    'ui',
    'ui-fields',
    'ui-scene',
    'config',
  ],
  // The site's pages, over the editor's host; the AI's orb on the home.
  site: ['editor', 'ui', 'ui-scene', 'config'],
  // A language's set: data, standing on nothing.
  'locale-ko': ['config'],
  // The assemblies: they choose panels, platforms, ads and analytics.
  'distribution-web': [
    'editor',
    'editor-ai',
    'editor-beginner',
    'editor-home',
    'locale-ko',
    'platform-web',
    'ui',
    'ui-scene',
    'config',
  ],
  'distribution-desktop': [
    'editor',
    'editor-ai',
    'editor-beginner',
    'editor-home',
    'platform-desktop',
    'ui',
    'config',
  ],
  // Test images made in code, for the E2E (§3).
  'test-assets': ['config'],
  // Tests across packages (§3): every text the code says, in Korean.
  'test-locale': [
    'distribution-web',
    'doc',
    'editor',
    'editor-ai',
    'editor-beginner',
    'editor-home',
    'engine',
    'engine-tools',
    'locale-ko',
    'site',
    'config',
  ],
  // Tests across packages (§3): the extension's bridge on the real server.
  'test-director': [
    'director-mcp',
    'director-mcp-claude',
    'director-mcp-http',
    'config',
  ],
  // The apps: the web's routes, and the desktop's window and main process.
  web: [
    'distribution-web',
    'editor',
    'engine',
    'engine-tools',
    'site',
    'ui',
    'test-assets',
  ],
  desktop: [
    'distribution-desktop',
    'director-mcp',
    'director-mcp-claude',
    'director-mcp-http',
    'editor',
    'engine',
    'platform',
    'platform-desktop',
    'ui',
    'config',
    'test-assets',
  ],
};

/**
 * What still breaks a rule, with what fixes it (docs/repo-structure.md §6).
 * A package listed here is not checked for that rule; fixing it removes the
 * line.
 */
export const NOT_YET = {
  tests: {},
  reach: {},
};

const SCOPE = '@photo/';
const short = (name) =>
  name.startsWith(SCOPE) ? name.slice(SCOPE.length) : name;
const isApp = (pkg) => pkg.app;

/** What is wrong with a package's name, or null. */
export function nameProblem(name) {
  const parts = name.split('-');
  const [area, domain, third] = parts;
  if (!(area in AREAS)) return `${name}: "${area}" is no area (§1's table)`;
  if (parts.length > 3) return `${name}: a name has three parts at most`;
  if (
    domain &&
    !AREAS[area].includes(domain) &&
    !IMPLEMENTATIONS.includes(domain)
  ) {
    return `${name}: "${domain}" is no domain of ${area}, nor an implementation`;
  }
  if (third && !domain) return `${name}: no domain before "${third}"`;
  return null;
}

const isImplementation = (name) => {
  const parts = name.split('-');
  return parts.length > 1 && IMPLEMENTATIONS.includes(parts.at(-1));
};

/** A domain: a name's first two parts (an implementation's is the area's). */
const domainOf = (pkg) => {
  if (isApp(pkg)) return `app:${pkg.name}`;
  const [area, domain] = pkg.name.split('-');
  return domain && !IMPLEMENTATIONS.includes(domain)
    ? `${area}-${domain}`
    : area;
};

/** The first cycle in a graph (node → nodes), as a path; null when none. */
function cycleIn(graph) {
  const state = new Map();
  const path = [];
  const visit = (node) => {
    state.set(node, 'open');
    path.push(node);
    for (const next of graph.get(node) ?? []) {
      if (state.get(next) === 'open') {
        return [...path.slice(path.indexOf(next)), next];
      }
      if (!state.has(next)) {
        const found = visit(next);
        if (found) return found;
      }
    }
    path.pop();
    state.set(node, 'done');
    return null;
  };
  for (const node of graph.keys()) {
    if (state.has(node)) continue;
    const found = visit(node);
    if (found) return found;
  }
  return null;
}

/**
 * Every problem of a workspace: packages as `readWorkspace` reads them
 * (`{ name, app, deps, dev, files }`, names without the scope).
 */
export function check(packages, { allowed = ALLOWED, notYet = NOT_YET } = {}) {
  const problems = [];
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const all = (pkg) => [...new Set([...pkg.deps, ...pkg.dev])];

  for (const pkg of packages) {
    if (!isApp(pkg)) {
      const wrong = nameProblem(pkg.name);
      if (wrong) problems.push(wrong);
    }
    const allows = allowed[pkg.name];
    if (!allows) {
      problems.push(
        `${pkg.name}: no line in ALLOWED (a new package is a decision)`,
      );
    } else {
      for (const dep of all(pkg)) {
        if (!allows.includes(dep)) {
          problems.push(
            `${pkg.name} depends on ${dep}, which its ALLOWED line does not list`,
          );
        }
      }
    }
  }

  // One way: packages, then domains.
  const graph = new Map(packages.map((pkg) => [pkg.name, all(pkg)]));
  const cycle = cycleIn(graph);
  if (cycle) problems.push(`packages depend in a circle: ${cycle.join(' → ')}`);
  const domains = new Map();
  for (const pkg of packages) {
    const from = domainOf(pkg);
    if (!domains.has(from)) domains.set(from, new Set());
    for (const dep of all(pkg)) {
      const target = byName.get(dep);
      const to = target ? domainOf(target) : null;
      if (to && to !== from) domains.get(from).add(to);
    }
  }
  const domainCycle = cycleIn(
    new Map([...domains].map(([key, set]) => [key, [...set]])),
  );
  if (domainCycle) {
    problems.push(`domains depend in a circle: ${domainCycle.join(' → ')}`);
  }

  for (const pkg of packages) {
    for (const dep of all(pkg)) {
      const target = byName.get(dep);
      if (!target) continue;
      // An implementation: for assemblies, apps and tests (fakes too).
      if (isImplementation(dep)) {
        const fits =
          isApp(pkg) ||
          pkg.name.startsWith('distribution') ||
          pkg.name.startsWith('test') ||
          (dep.endsWith('-memory') && !pkg.deps.includes(dep)) ||
          (dep.startsWith(`${pkg.name}-`) && !pkg.deps.includes(dep));
        if (!fits && !notYet.tests?.[pkg.name]) {
          problems.push(
            `${pkg.name} depends on the implementation ${dep}: only assemblies, apps and tests do`,
          );
        }
      }
      if (dep.startsWith('test') && pkg.deps.includes(dep)) {
        problems.push(`${pkg.name} depends on ${dep} outside its tests`);
      }
    }
    // Its tests stand on what it stands on (and test helpers, fakes, config).
    if (
      !isApp(pkg) &&
      !pkg.name.startsWith('test') &&
      !notYet.tests?.[pkg.name]
    ) {
      const below = new Set();
      const walk = (name) => {
        for (const dep of byName.get(name)?.deps ?? []) {
          if (!below.has(dep)) {
            below.add(dep);
            walk(dep);
          }
        }
      };
      walk(pkg.name);
      for (const dep of pkg.dev) {
        const fits =
          below.has(dep) ||
          dep === 'config' ||
          dep.startsWith('test') ||
          dep.endsWith('-memory');
        if (!fits) {
          problems.push(
            `${pkg.name}'s tests use ${dep}, which it does not stand on: a test-* package's test`,
          );
        }
      }
    }
    // The code: declared imports only, nothing of another package's by path.
    for (const file of pkg.files) {
      // An app bundles what it builds (the desktop's packages are all dev
      // dependencies, so none ships as node_modules): its code may use both.
      const may = new Set([
        pkg.name,
        ...pkg.deps,
        ...(file.test || isApp(pkg) ? pkg.dev : []),
      ]);
      for (const imported of file.imports) {
        if (!may.has(imported)) {
          problems.push(
            `${file.path} imports ${SCOPE}${imported}, which ${pkg.name} does not declare${file.test ? '' : ' (outside its dev dependencies)'}`,
          );
        }
      }
      if (!notYet.reach?.[pkg.name]) {
        for (const reach of file.reaches) {
          problems.push(`${file.path} reaches into another package: ${reach}`);
        }
      }
    }
  }
  return problems;
}

/* ---------- reading the workspace ---------- */

const SKIP = new Set([
  'node_modules',
  '.next',
  '.turbo',
  'out',
  'dist',
  'release',
  'test-results',
  'playwright-report',
]);
const CODE = /\.(m?[jt]sx?|cjs)$/;
const TEST = /(^|\/)(test|test-e2e|bench)\//;
const IMPORT =
  /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\brequire\(\s*)["'](@photo\/[a-z0-9-]+|\.{1,2}\/[^"']*)["']/g;
/** A path built upward out of the package: join(…, '..', '..', …). */
const CLIMB = /['"]\.\.['"]\s*,\s*['"]\.\.['"]/;

function codeFiles(dir, root, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) codeFiles(path, root, out);
    else if (CODE.test(entry.name)) out.push(path);
  }
  return out;
}

/** Whether `path` is inside a package other than the one at `dir`. */
const inOtherPackage = (root, dir, path) =>
  !path.startsWith(dir + sep) &&
  ['packages', 'apps'].some((top) => path.startsWith(join(root, top) + sep));

/** The workspace's packages and what their code imports. */
export function readWorkspace(at) {
  const root = resolve(at);
  const folders = ['packages', 'apps'].flatMap((top) =>
    existsSync(join(root, top))
      ? readdirSync(join(root, top)).map((name) => join(root, top, name))
      : [],
  );
  return folders
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => {
      const json = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      const ours = (deps) =>
        Object.keys(deps ?? {})
          .filter((name) => name.startsWith(SCOPE))
          .map(short);
      const files = codeFiles(dir, dir).map((file) => {
        const path = relative(root, file);
        const text = readFileSync(file, 'utf8');
        const test = TEST.test(relative(dir, file).split(sep).join('/'));
        const imports = [];
        const reaches = [];
        for (const [, spec] of text.matchAll(IMPORT)) {
          if (spec.startsWith(SCOPE)) imports.push(short(spec));
          else if (inOtherPackage(root, dir, resolve(dirname(file), spec))) {
            reaches.push(spec);
          }
        }
        if (test && CLIMB.test(text))
          reaches.push("a file read through '..', '..'");
        return { path, test, imports: [...new Set(imports)], reaches };
      });
      return {
        name: short(json.name),
        app: relative(root, dir).startsWith('apps'),
        deps: [
          ...new Set([
            ...ours(json.dependencies),
            ...ours(json.peerDependencies),
          ]),
        ],
        dev: ours(json.devDependencies),
        files,
      };
    });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = check(readWorkspace(root));
  if (problems.length) {
    console.error(
      `${problems.length} package problems (docs/repo-structure.md):`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log('packages: names and dependencies one way');
}
