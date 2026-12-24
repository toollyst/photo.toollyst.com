'use client';

import { useT } from '@photo/editor';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { useId } from 'react';

import { PROFILE, specOf } from '../lib/groups';

/**
 * The look under every value, on Light's own line, so it is said and picked
 * without a row of its own. Its word is only read where the line is short.
 */
export function ProfilePick({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const id = useId();
  const spec = specOf(PROFILE);
  if (spec?.type !== 'select') return null;
  return (
    <div className="flex items-center text-xs text-muted-foreground">
      <label htmlFor={id} className="whitespace-nowrap @max-[16.5rem]:sr-only">
        {t('Profile')}
      </label>
      <NativeSelect
        id={id}
        size="sm"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="[&>select]:h-7 [&>select]:bg-transparent [&>select]:pr-6 [&>select]:pl-1.5 [&>select]:text-xs [&>select]:text-foreground [&>svg]:right-1 [&>svg]:size-3.5 pointer-coarse:[&>select]:h-11"
      >
        {spec.options.map((option) => (
          <NativeSelectOption
            key={String(option.value)}
            value={String(option.value)}
          >
            {t(option.label)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
