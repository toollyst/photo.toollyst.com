'use client';

import type { Anchor } from '@photo/doc';
import { ANCHOR_OPTIONS } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import { useId, useRef } from 'react';

import { ColorControl } from '../../../features/step-form';
import { msg, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { Row } from '../../../shared/ui/setting-rows';

export function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Row label={label}>
      <ColorControl
        id={id}
        spec={{ label, alpha: false }}
        value={value}
        onChange={onChange}
      />
    </Row>
  );
}

/** Words of the person's own. */
export function TextRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-8 pointer-coarse:h-11"
    />
  );
}

const TOKENS = [
  { token: '{name}', label: msg('Name') },
  { token: '{n:3}', label: msg('Number') },
  { token: '{taken}', label: msg('Date taken') },
  { token: '{date}', label: msg('Today') },
  { token: '{title}', label: msg('Title') },
  { token: '{camera}', label: msg('Camera') },
] as const;

/** Words of the person's own, with what a photo's can say put in at a press. */
export function TokenField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const add = (token: string) => {
    const input = ref.current;
    const from = input?.selectionStart ?? value.length;
    const to = input?.selectionEnd ?? from;
    onChange(`${value.slice(0, from)}${token}${value.slice(to)}`);
  };
  return (
    <div className="flex flex-col gap-2">
      <Input
        ref={ref}
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 font-mono text-xs pointer-coarse:h-11"
      />
      <div className="flex flex-wrap gap-1.5">
        {TOKENS.map(({ token, label: name }) => (
          <Button
            key={token}
            type="button"
            variant="outline"
            size="sm"
            // The place in the words stays where it is.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => add(token)}
            className="h-7 px-2.5 text-xs pointer-coarse:h-11"
          >
            {t(name)}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Where on a photo or a page something is, of nine places. */
export function AnchorGrid({
  value,
  onChange,
}: {
  value: Anchor;
  onChange: (value: Anchor) => void;
}) {
  const t = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t('Position')}
      className="grid w-24 grid-cols-3 gap-1 rounded-lg bg-muted p-1.5 pointer-coarse:w-40"
    >
      {ANCHOR_OPTIONS.map((option) => (
        // biome-ignore lint/a11y/useSemanticElements: nine places in their places, each a press
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-label={t(option.label)}
          onClick={() => onChange(option.value as Anchor)}
          className={cn(
            'h-4.5 rounded-sm bg-background outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring pointer-coarse:h-11',
            option.value === value && 'bg-primary hover:bg-primary',
          )}
        />
      ))}
    </div>
  );
}
