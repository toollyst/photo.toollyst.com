'use client';

import type { ColorProp } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { inputClass } from '@photo/ui-fields';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

/** A color: a swatch that opens the picker, its hex, and None when it may be clear. */
export function ColorControl({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: Pick<ColorProp, 'label' | 'alpha'>;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const transparent = value === 'transparent';
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span
        className={cn(
          'relative size-8 shrink-0 overflow-hidden rounded-xl border',
          transparent && 'bg-checkerboard',
        )}
      >
        <input
          id={id}
          type="color"
          aria-label={t(spec.label)}
          value={transparent ? '#ffffff' : value}
          onChange={(event) => onChange(event.target.value)}
          className={cn(
            'absolute -inset-2 size-12 cursor-pointer border-0 bg-transparent p-0',
            transparent && 'opacity-0',
          )}
        />
      </span>
      <input
        aria-label={t('{name} hex', { name: t(spec.label) })}
        className={cn(inputClass, 'uppercase placeholder:normal-case')}
        placeholder={transparent ? t('None') : undefined}
        value={draft ?? (transparent ? '' : value)}
        onChange={(event) => {
          const text = event.target.value.trim();
          setDraft(text);
          const hex = text.startsWith('#') ? text : `#${text}`;
          if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
        }}
        onBlur={() => setDraft(null)}
      />
      {spec.alpha ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={transparent}
          className="shrink-0 aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => onChange(transparent ? '#ffffff' : 'transparent')}
        >
          {t('None')}
        </Button>
      ) : null}
    </div>
  );
}
