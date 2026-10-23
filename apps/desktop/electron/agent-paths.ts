// The path rules of agent-files.ts, kept pure: they take the platform's
// `path` (posix on a Mac, win32 on Windows) so a test checks both anywhere.
import type { PlatformPath } from 'node:path';

const windows = (paths: PlatformPath) => paths.sep === '\\';

/**
 * "~/Pictures/a.jpg" → "/Users/me/Pictures/a.jpg" (and "~\Pictures" on
 * Windows); a relative path is refused.
 */
export function absolutePath(
  path: string,
  { home, paths }: { home: string; paths: PlatformPath },
): string {
  const fromHome =
    path === '~' ||
    path.startsWith('~/') ||
    (windows(paths) && path.startsWith('~\\'));
  const expanded = fromHome ? paths.join(home, path.slice(1)) : path;
  if (!paths.isAbsolute(expanded)) {
    throw new Error(`Give a full path (from / or ~): ${path}`);
  }
  return expanded;
}

/**
 * Whether `child` is `parent` or inside it, both already real. Windows
 * paths are the same whatever their case.
 */
export function insidePath(
  child: string,
  parent: string,
  paths: PlatformPath,
): boolean {
  const fold = (path: string) => (windows(paths) ? path.toLowerCase() : path);
  const [real, root] = [fold(child), fold(parent)];
  return (
    real === root ||
    real.startsWith(root.endsWith(paths.sep) ? root : root + paths.sep)
  );
}
