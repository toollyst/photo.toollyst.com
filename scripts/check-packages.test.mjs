// The package checker's rules, each broken once (docs/repo-structure.md).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { check, nameProblem } from './check-packages.mjs';

const pkg = (name, { deps = [], dev = [], files = [], app = false } = {}) => ({
  name,
  app,
  deps,
  dev,
  files,
});
const file = (path, { test = false, imports = [], reaches = [] } = {}) => ({
  path,
  test,
  imports,
  reaches,
});

/** A small workspace that keeps every rule. */
const clean = () => [
  pkg('config'),
  pkg('platform', { dev: ['config'] }),
  pkg('platform-memory', { deps: ['platform'] }),
  pkg('platform-web', { deps: ['platform'] }),
  pkg('engine'),
  pkg('editor', {
    deps: ['engine', 'platform'],
    dev: ['platform-memory', 'test-assets'],
    files: [
      file('packages/editor/src/a.ts', { imports: ['engine'] }),
      file('packages/editor/test/a.test.ts', {
        test: true,
        imports: ['platform-memory', 'test-assets'],
      }),
    ],
  }),
  pkg('test-assets'),
  pkg('distribution-web', { deps: ['editor', 'platform-web'] }),
  pkg('web', { app: true, deps: ['distribution-web'] }),
];
const allowedOf = (packages) =>
  Object.fromEntries(
    packages.map((each) => [each.name, [...each.deps, ...each.dev]]),
  );
const run = (packages, allowed = allowedOf(packages)) =>
  check(packages, { allowed, notYet: {} });

describe('package names', () => {
  it('are an area, a domain of it or an implementation, and a part', () => {
    for (const name of [
      'doc',
      'engine-tools',
      'platform-web',
      'director-mcp-http',
      'editor-ai',
    ]) {
      assert.equal(nameProblem(name), null, name);
    }
  });

  it('are refused outside the table, or longer than three parts', () => {
    assert.match(nameProblem('photo-thing'), /no area/);
    assert.match(nameProblem('editor-things'), /no domain of editor/);
    assert.match(nameProblem('director-mcp-http-extra'), /three parts/);
  });
});

describe('package dependencies', () => {
  it('pass when every rule is kept', () => {
    assert.deepEqual(run(clean()), []);
  });

  it('need their line in ALLOWED', () => {
    const packages = clean();
    const allowed = allowedOf(packages);
    allowed.editor = ['engine', 'platform-memory', 'test-assets'];
    assert.deepEqual(
      run(packages, allowed).filter((problem) => /ALLOWED/.test(problem)),
      ['editor depends on platform, which its ALLOWED line does not list'],
    );
  });

  it('never go both ways, dev dependencies too', () => {
    const packages = clean();
    packages.find((each) => each.name === 'engine').dev.push('editor');
    assert.ok(
      run(packages).some((problem) =>
        /packages depend in a circle: .*engine.*editor/.test(problem),
      ),
    );
  });

  it('never go both ways between domains', () => {
    // No two packages in a circle, but editor-ai and director-tools are.
    const packages = [
      pkg('editor-ai', { deps: ['director-tools'] }),
      pkg('director-tools'),
      pkg('director-tools-panel', { deps: ['editor-ai-panel'] }),
      pkg('editor-ai-panel'),
    ];
    assert.ok(
      run(packages).some((problem) =>
        /domains depend in a circle/.test(problem),
      ),
    );
  });

  it('reach an implementation only from an assembly, an app or a test', () => {
    const packages = clean();
    packages.find((each) => each.name === 'editor').deps.push('platform-web');
    assert.ok(
      run(packages).includes(
        'editor depends on the implementation platform-web: only assemblies, apps and tests do',
      ),
    );
  });

  it('let a test fake (-memory) into tests only', () => {
    const packages = clean();
    const editor = packages.find((each) => each.name === 'editor');
    editor.dev = editor.dev.filter((dep) => dep !== 'platform-memory');
    editor.deps.push('platform-memory');
    assert.ok(
      run(packages).some((problem) =>
        /implementation platform-memory/.test(problem),
      ),
    );
  });

  it('keep test-* packages to tests', () => {
    const packages = clean();
    packages.find((each) => each.name === 'engine').deps.push('test-assets');
    assert.ok(
      run(packages).includes('engine depends on test-assets outside its tests'),
    );
  });
});

describe('a package’s tests', () => {
  it('stand only on what the package stands on', () => {
    const packages = clean();
    packages.find((each) => each.name === 'engine').dev.push('editor');
    packages.find((each) => each.name === 'editor').deps = ['platform'];
    assert.ok(
      run(packages).includes(
        "engine's tests use editor, which it does not stand on: a test-* package's test",
      ),
    );
  });
});

describe('the code', () => {
  it('imports only what its package declares', () => {
    const packages = clean();
    packages
      .find((each) => each.name === 'editor')
      .files.push(
        file('packages/editor/src/b.ts', { imports: ['test-assets'] }),
      );
    assert.ok(
      run(packages).includes(
        'packages/editor/src/b.ts imports @photo/test-assets, which editor does not declare (outside its dev dependencies)',
      ),
    );
  });

  it('never reaches into another package by a path', () => {
    const packages = clean();
    packages
      .find((each) => each.name === 'editor')
      .files.push(
        file('packages/editor/test/c.test.ts', {
          test: true,
          reaches: ['../../engine/src/x'],
        }),
      );
    assert.ok(
      run(packages).includes(
        'packages/editor/test/c.test.ts reaches into another package: ../../engine/src/x',
      ),
    );
  });
});
