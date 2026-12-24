'use client';

import type { ColorProp } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { inputClass } from '@photo/ui-fields';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

/** A color's hex, typed; anything else is left as it was. */
export function HexInput({
  label,
  value,
  placeholder,
  onChange,
  className,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      className={cn(
        inputClass,
        'w-18.5 min-w-18.5 grow uppercase placeholder:normal-case',
        className,
      )}
      placeholder={placeholder}
      value={draft ?? value}
      onChange={(event) => {
        const text = event.target.value.trim();
        setDraft(text);
        const hex = text.startsWith('#') ? text : `#${text}`;
        if (/^#[0-9a-f]{6}$/i.test(hex)) onChange(hex.toLowerCase());
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/**
 * A color: a swatch that opens the picker, its hex, and None when it may be
 * clear. The hex is never narrower than a whole one: None goes under it.
 */
export function ColorControl({
  id,
  spec,
  value,
  onChange,
  className,
}: {
  id: string;
  spec: Pick<ColorProp, 'label' | 'alpha'>;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const t = useT();
  const transparent = value === 'transparent';
  return (
    <div
      className={cn('flex min-w-0 flex-wrap items-center gap-1.5', className)}
    >
      <div className="flex grow items-center gap-1.5">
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
        <HexInput
          label={t('{name} hex', { name: t(spec.label) })}
          placeholder={transparent ? t('None') : undefined}
          value={transparent ? '' : value}
          onChange={onChange}
        />
      </div>
      {spec.alpha ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={transparent}
          className="shrink-0 px-1.75 aria-pressed:bg-brand/10 aria-pressed:text-brand"
          onClick={() => onChange(transparent ? '#ffffff' : 'transparent')}
        >
          {t('None')}
        </Button>
      ) : null}
    </div>
  );
}
