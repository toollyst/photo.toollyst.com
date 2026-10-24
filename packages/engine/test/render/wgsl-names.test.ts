import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * WGSL reserves many words JavaScript doesn't (`from`, `set`, `filter` …).
 * A shader naming one fails to compile on the device, which only a GPU run
 * shows; this reads the engine's shader sources and names them here.
 */

// WGSL's keywords and reserved words (W3C WGSL, §15.1–15.2).
const RESERVED = new Set(
  `alias break case const const_assert continue continuing default diagnostic
  discard else enable false fn for if let loop override requires return struct
  switch true var while NULL Self abstract active alignas alignof as asm
  asm_fragment async attribute auto await become cast catch class co_await
  co_return co_yield coherent column_major common compile compile_fragment
  concept const_cast consteval constexpr constinit crate debugger decltype
  delete demote demote_to_helper do dynamic_cast enum explicit export extends
  extern external fallthrough filter final finally friend from fxgroup get goto
  groupshared highp impl implements import inline instanceof interface layout
  lowp macro macro_rules match mediump meta mod module move mut mutable
  namespace new nil noexcept noinline nointerpolation non_coherent noncoherent
  noperspective null nullptr of operator package packoffset partition pass
  patch pixelfragment precise precision premerge priv protected pub public
  readonly ref regardless register reinterpret_cast require resource restrict
  self set shared sizeof smooth snorm static static_assert static_cast std
  subroutine super target template this thread_local throw trait try type
  typedef typeid typename typeof union unless unorm unsafe unsized use using
  varying virtual volatile wgsl where with writeonly yield`.split(/\s+/),
);

const SRC = join(import.meta.dirname, '../../src');

function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (entry.name.endsWith('.ts')) yield path;
  }
}

/** The template literals that read as WGSL: they declare a function or a binding. */
function shaders(code: string): string[] {
  return [...code.matchAll(/`([^`]*)`/g)]
    .map((match) => match[1])
    .filter((text) =>
      /\bfn\s+\w+\s*\(|@group\(|@compute|\bvec[234][fiu]\b/.test(text),
    );
}

/** The names a shader gives: its lets, vars, consts, functions and parameters. */
function namesIn(shader: string): string[] {
  const names = [
    ...shader.matchAll(
      /\b(?:let|var|const|override|fn|alias|struct)(?:<[^>]*>)?\s+(\w+)/g,
    ),
  ].map((match) => match[1]);
  for (const params of shader.matchAll(/\bfn\s+\w+\s*\(([^)]*)\)/g)) {
    for (const param of params[1].matchAll(
      /(?:^|,)\s*(?:@\w+(?:\([^)]*\))?\s*)*(\w+)\s*:/g,
    )) {
      names.push(param[1]);
    }
  }
  return names;
}

describe('WGSL names', () => {
  it('finds the shaders it reads', () => {
    const found = [...sources(SRC)].flatMap((path) =>
      shaders(readFileSync(path, 'utf8')),
    );
    expect(found.length).toBeGreaterThan(20);
  });

  it('names no word WGSL reserves', () => {
    const wrong: string[] = [];
    for (const path of sources(SRC)) {
      for (const shader of shaders(readFileSync(path, 'utf8'))) {
        for (const name of namesIn(shader)) {
          if (RESERVED.has(name)) wrong.push(`${relative(SRC, path)}: ${name}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('catches a reserved name', () => {
    expect(
      namesIn('fn f(from: u32) -> u32 { let set = from; return set; }'),
    ).toEqual(expect.arrayContaining(['from', 'set']));
  });
});

/** The lines of `shader` that call `atan2` with no `select` choosing for (0, 0). */
const unguardedAtan2 = (shader: string) =>
  shader
    .split('\n')
    .map((line) => line.replace(/\/\/.*/, ''))
    .filter((line) => /\batan2\s*\(/.test(line) && !/\bselect\s*\(/.test(line));

describe('WGSL atan2', () => {
  // WGSL leaves atan2(0, 0) undefined (Metal gives 0, others may not),
  // where JavaScript's Math.atan2 gives 0: a gray's hue, the pixel at an
  // angle gradient's center. Each call chooses for it, as Math.atan2 does.
  it('is never asked for the angle of (0, 0)', () => {
    const wrong: string[] = [];
    for (const path of sources(SRC)) {
      for (const shader of shaders(readFileSync(path, 'utf8'))) {
        for (const line of unguardedAtan2(shader)) {
          wrong.push(`${relative(SRC, path)}: ${line.trim()}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('catches an unguarded call', () => {
    expect(unguardedAtan2('let h = atan2(lab.z, lab.y);')).toHaveLength(1);
    expect(
      unguardedAtan2('let h = select(atan2(y, x), 0.0, x == 0.0 && y == 0.0);'),
    ).toEqual([]);
  });
});
