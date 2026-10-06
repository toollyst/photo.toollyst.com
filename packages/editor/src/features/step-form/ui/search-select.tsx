'use client';

import { ensureFont, fontFamilyOf, type SelectProp } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@photo/ui/components/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { everyWord } from '../../../shared/lib/command-filter';
import { cn } from '../../../shared/lib/utils';

type Props = {
  id: string;
  spec: SelectProp;
  value: string | number;
  onChange: (value: string | number) => void;
};

/** A font's name, set in that font once it has loaded. */
function FontName({ value, label }: { value: string | number; label: string }) {
  return <span style={{ fontFamily: fontFamilyOf(value) }}>{label}</span>;
}

/**
 * A long list of options, picked with a search and read by group. Fonts
 * show in their own typeface: opening the list loads each family's letters
 * of its own name, a few kilobytes each.
 */
export function SearchSelect({ id, spec, value, onChange }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const current = spec.options.find((option) => option.value === value);
  const groups: { title: string; options: typeof spec.options }[] = [];
  for (const option of spec.options) {
    const title = option.group ?? '';
    let group = groups.find((each) => each.title === title);
    if (!group) {
      group = { title, options: [] };
      groups.push(group);
    }
    (group.options as (typeof option)[]).push(option);
  }
  const fonts = spec.preview === 'font';

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && fonts) {
          for (const option of spec.options) {
            void ensureFont(option.value, 400, option.label);
          }
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant="outline"
            size="sm"
            role="combobox"
            aria-expanded={open}
            aria-label={`${t(spec.label)}: ${current ? t(current.label) : String(value)}`}
            className="w-full justify-between bg-input/50 font-normal"
          />
        }
      >
        <span className="min-w-0 [overflow-wrap:anywhere] text-left">
          {current ? (
            fonts ? (
              <FontName value={current.value} label={t(current.label)} />
            ) : (
              t(current.label)
            )
          ) : (
            t('Custom ({value})', { value: String(value) })
          )}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command filter={everyWord}>
          <CommandInput
            placeholder={t('Search {name}s', {
              name: t(spec.label).toLowerCase(),
            })}
          />
          <CommandList className="max-h-80">
            <CommandEmpty>{t('Nothing by that name.')}</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup
                key={group.title}
                heading={group.title ? t(group.title) : undefined}
              >
                {group.options.map((option) => (
                  <CommandItem
                    key={String(option.value)}
                    value={`${option.label} ${group.title}`}
                    // Found by what is shown too, in another language.
                    keywords={
                      t(option.label) === option.label &&
                      t(group.title) === group.title
                        ? undefined
                        : [t(option.label), t(group.title)]
                    }
                    onSelect={() => {
                      onChange(option.value);
                      setOpen(false);
                    }}
                  >
                    <CheckIcon
                      className={cn(
                        'size-4 shrink-0',
                        option.value === value ? 'opacity-100' : 'opacity-0',
                      )}
                    />
                    {fonts ? (
                      <FontName value={option.value} label={t(option.label)} />
                    ) : (
                      t(option.label)
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
