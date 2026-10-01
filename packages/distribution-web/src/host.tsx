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

let script: ComponentType<ScriptProps> | null = null;

export function setScript(next: ComponentType<ScriptProps>) {
  script = next;
}

/** The app's script loader. */
export function Script(props: ScriptProps) {
  if (!script) throw new Error('The web distribution was not started.');
  const AppScript = script;
  return <AppScript {...props} />;
}
