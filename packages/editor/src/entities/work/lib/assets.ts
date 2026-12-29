import type { AssetLink, WorkRecord, WorkSource } from '../model/types';

/**
 * What a work keeps of each asset its document draws: the person's file it
 * is read from again (`linked`), or, when no file has it (pasted, baked, a
 * browser that can't find the file again), the pixels themselves
 * (`assets`). A file once linked stays linked while the asset is used, even
 * when it wasn't found this time: the person may find it next time.
 */
export function workAssets({
  used,
  linkOf,
  has,
  before,
}: {
  /** The assets the document draws. */
  used: readonly string[];
  /** The file the asset came from in this window, when the device finds it again. */
  linkOf: (id: string) => AssetLink | null;
  /** Whether the asset's pixels are here to keep. */
  has: (id: string) => boolean;
  before: Pick<WorkRecord, 'assets' | 'linked'> | null;
}): Pick<WorkRecord, 'assets' | 'linked'> {
  const assets: string[] = [];
  const linked: Record<string, AssetLink> = {};
  for (const id of new Set(used)) {
    const link = linkOf(id) ?? before?.linked[id] ?? null;
    if (link) linked[id] = link;
    else if (has(id) || before?.assets.includes(id)) assets.push(id);
  }
  return { assets, linked };
}

/** The pixels a work's photo itself is, when the app made them: an asset of its own. */
export const madeAsset = ({ kind, ...source }: WorkSource): string[] =>
  kind === 'made' && 'asset' in source ? [source.asset] : [];

/** Every reference a work holds to the person's files: its photo's and its assets'. */
export function workRefs(record: WorkRecord): string[] {
  const refs = Object.values(record.linked).map((link) => link.ref);
  if (record.source.kind === 'file' && record.source.ref) {
    refs.push(record.source.ref);
  }
  return refs;
}
