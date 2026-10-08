import { type Host, registerHost } from '@photo/editor/host';
import { LOCALES } from '@photo/editor/i18n';
import { registerPlatform } from '@photo/editor/platform';
import { createWebPlatform } from '@photo/platform-web';
import type { ComponentType } from 'react';

import { type ScriptProps, setScript } from './host';

export type WebRouter = Host & { Script: ComponentType<ScriptProps> };

/**
 * Starts the web distribution: the browser's platform services and the app's
 * router parts. Call it from a
 * module that both the server components and the client providers import, so
 * it runs in both module graphs before anything renders.
 */
export function startWebDistribution({
  Link,
  Image,
  Script,
  useNavigate,
}: WebRouter) {
  registerPlatform(createWebPlatform());
  registerHost({
    Link,
    Image,
    useNavigate,
    locales: LOCALES,
    // `pnpm dev`: the assets checkout (scripts/assets-server.mjs).
    assets: process.env.NEXT_PUBLIC_ASSETS_URL || undefined,
  });
  setScript(Script);
}
