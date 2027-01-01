'use client';

import { msg, useT } from '@photo/editor';
import type { PdfLock } from '@photo/engine';
import { inputClass } from '@photo/ui-fields';

import { SwitchLine } from '../../../shared/ui/switch-line';

const PASSWORDS = [
  { key: 'open', label: msg('Password to open it') },
  { key: 'owner', label: msg('Password to change what is allowed') },
] as const;

const ALLOWED = [
  { key: 'print', label: msg('Allow printing') },
  { key: 'copy', label: msg('Allow copying from it') },
  { key: 'change', label: msg('Allow changes') },
] as const;

/** Whether a password is set: a PDF is locked with one. */
export const isLocked = ({ open, owner }: PdfLock) => !!open || !!owner;

/** What it takes to open a PDF, and what those who do may do with it. */
export function PdfLockFields({
  lock,
  onChange,
}: {
  lock: PdfLock;
  onChange: (lock: PdfLock) => void;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {PASSWORDS.map(({ key, label }) => (
        <input
          key={key}
          type="password"
          autoComplete="new-password"
          aria-label={t(label)}
          placeholder={t(label)}
          value={lock[key] ?? ''}
          onChange={(event) => onChange({ ...lock, [key]: event.target.value })}
          className={`${inputClass} min-w-0 pointer-coarse:h-11`}
        />
      ))}
      {isLocked(lock)
        ? ALLOWED.map(({ key, label }) => (
            <SwitchLine
              key={key}
              name={t(label)}
              checked={!!lock[key]}
              onChange={(on) => onChange({ ...lock, [key]: on })}
            />
          ))
        : null}
    </div>
  );
}
