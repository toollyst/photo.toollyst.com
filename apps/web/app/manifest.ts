import { manifest } from '@photo/site/seo';
import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function Route(): MetadataRoute.Manifest {
  return manifest();
}
