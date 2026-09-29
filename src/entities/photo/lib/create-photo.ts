import { createImageAsset } from '@/src/shared/lib/image';

import type { Photo } from '../model/types';

export async function createPhoto(blob: Blob, name: string): Promise<Photo> {
  const source = await createImageAsset(blob);
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name,
    source,
    steps: [],
    groups: {},
    selection: { kind: 'output' },
    createdAt: now,
    updatedAt: now,
  };
}
