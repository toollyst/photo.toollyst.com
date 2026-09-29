import type { Metadata } from 'next';

import { HomePage } from '@/src/pages/home';
import { siteConfig } from '@/src/shared/config/site';

export const metadata: Metadata = {
  title: { absolute: `${siteConfig.name} · Photo tools in your browser` },
  description: siteConfig.description,
};

export default function Page() {
  return <HomePage />;
}
