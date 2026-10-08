'use client';

import { useEffect, useState } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { editedText, worksKept } from '../../../entities/work';
import { useT } from '../../../shared/i18n';
import { useDelayed } from '../../../shared/lib/hooks/use-delayed';
import { useWorkSaving, type WorkSaving } from './save-state';

export type WorkSaveState = {
  /** Off: works aren't kept on this device (the setting). */
  status: 'off' | WorkSaving;
  /** When the photo was last edited. */
  editedAt: number | null;
};

/** How the open photo's work is kept: for the top bar's "Edited just now". */
export function useWorkSaveState(photoId: string): WorkSaveState {
  const saving = useWorkSaving((s) => s.state[photoId]);
  const editedAt = usePhotoStore((s) => s.photos[photoId]?.updatedAt ?? null);
  const [kept, setKept] = useState(true);
  // The setting is the device's: read once mounted, as the first HTML isn't.
  useEffect(() => setKept(worksKept()), []);
  return { status: kept ? (saving ?? 'saved') : 'off', editedAt };
}

const MINUTE = 60_000;

/**
 * The top bar's words for the open photo's work: "Saving…", "Edited just
 * now", "Edited 5 min ago", kept current as time passes; null when works
 * are off.
 */
export function useWorkSaveText(photoId: string): string | null {
  const t = useT();
  const { status, editedAt } = useWorkSaveState(photoId);
  // A quick save says nothing: only a slow one shows "Saving…".
  const slow = useDelayed(status === 'saving');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), MINUTE / 2);
    return () => clearInterval(tick);
  }, []);
  // An edit is "just now" from the moment it lands, not the last tick.
  const at = Math.max(now, editedAt ?? 0);
  if (status === 'off') return null;
  if (slow) return t('Saving…');
  if (status === 'error') return t('Couldn’t save');
  return editedAt === null ? null : editedText(editedAt, t, at);
}
