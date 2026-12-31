import { sha256 } from '../models/fetch';

/** How many times each address failed here. */
const failed = new Map<string, number>();

/**
 * A module from a public CDN, by its pinned address. A browser may keep that
 * a module couldn't be loaded and answer so for the same address from then
 * on (Chromium did in 2026), so once it failed the next try asks under
 * another: the connection may be back. Any thread.
 */
export async function importCode<T>(url: string): Promise<T> {
  const again = failed.get(url) ?? 0;
  const asked = again
    ? `${url}${url.includes('?') ? '&' : '?'}again=${again}`
    : url;
  try {
    return await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ asked
    );
  } catch (error) {
    failed.set(url, again + 1);
    throw error;
  }
}

/**
 * An address in this page for a worker's code on the CDN: a page that is
 * not on the web (the desktop app's) can't start one from the CDN's own.
 * The text runs as code from a blob: address, which no CSP path pins, so it
 * must be the file whose SHA-256 is `hash`. `after`: lines of ours put
 * at its end.
 */
export async function workerCode(
  url: string,
  hash: string,
  after = '',
): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if ((await sha256(bytes)) !== hash) {
    throw new Error(`${url} is not the file it pins (SHA-256).`);
  }
  return URL.createObjectURL(
    new Blob([bytes, after], { type: 'text/javascript' }),
  );
}
