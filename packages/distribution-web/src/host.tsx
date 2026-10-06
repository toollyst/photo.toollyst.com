import type { ComponentType, ReactNode } from 'react';

// What the web distribution takes from the app around it: the router's link
// and image (handed on to the editor's host) and the page's script loader for
// the ad and analytics tags. Next's components fit these; the distribution
// itself imports no router.

/** A third-party script, loaded after the page or when the browser is idle. */
export type ScriptProps = {
  src?: string;
  id?: string;
  strategy: 'afterInteractive' | 'lazyOnload';
  children?: ReactNode;
};

// Capitalized where it is kept: React Compiler folds a local alias back into
// this name, and a lowercase one compiles to a real <script> tag.
let AppScript: ComponentType<ScriptProps> | null = null;

export function setScript(next: ComponentType<ScriptProps>) {
  AppScript = next;
}

/** The app's script loader. */
export function Script(props: ScriptProps) {
  if (!AppScript) throw new Error('The web distribution was not started.');
  return <AppScript {...props} />;
}
