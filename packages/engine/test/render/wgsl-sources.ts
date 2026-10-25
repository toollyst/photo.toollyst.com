import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** The engine's sources, which hold its shaders. */
export const SRC = join(import.meta.dirname, '../../src');

/** Every source file under `dir`. */
export function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (entry.name.endsWith('.ts')) yield path;
  }
}

/** The template literals that read as WGSL: they declare a function or a binding. */
export function shaders(code: string): string[] {
  return [...code.matchAll(/`([^`]*)`/g)]
    .map((match) => match[1])
    .filter((text) =>
      /\bfn\s+\w+\s*\(|@group\(|@compute|\bvec[234][fiu]\b/.test(text),
    );
}
