import { type Host, registerHost } from '@photo/editor/host';
import type { ComponentType } from 'react';

import { type ScriptProps, setScript } from './host';

export type WebRouter = Host & { Script: ComponentType<ScriptProps> };

/**
 * Starts the web distribution with the app's router parts. Call it from a
 * module that both the server components and the client providers import, so
 * it runs in both module graphs before anything renders.
 */
export function startWebDistribution({ Link, Image, Script }: WebRouter) {
  registerHost({ Link, Image });
  setScript(Script);
}
