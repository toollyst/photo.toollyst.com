'use client';

import type { TableColor } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import { PlusIcon, XIcon } from 'lucide-react';

import { useT } from '../../../shared/i18n';
import { ColorButton } from '../../../shared/ui/color-picker';

/** A list of colors: each pressed to change it, or taken out. */
export function ColorsControl({
  id,
  value,
  most,
  onChange,
}: {
  id: string;
  value: readonly TableColor[];
  most: number;
  onChange: (value: TableColor[]) => void;
}) {
  const t = useT();
  const add = () => {
    // One that isn't there yet: a list has each once.
    const there = new Set(value.map(({ color }) => color));
    let gray = 128;
    const hex = () => `#${gray.toString(16).padStart(2, '0').repeat(3)}`;
    while (there.has(hex())) gray = (gray + 37) % 256;
    onChange([...value, { color: hex() }]);
  };
  return (
    <div id={id} className="grid grid-cols-1 gap-2">
      {value.length ? (
        <ul className="flex flex-wrap gap-x-2 gap-y-1.5">
          {value.map((each, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a color has no id; the list is theirs
              key={index}
              className="flex items-center"
            >
              <ColorButton
                label={t('Color {number}', { number: index + 1 })}
                value={each.color}
                onChange={(color) =>
                  onChange(
                    value.map((other, i) =>
                      i === index ? { ...other, color } : other,
                    ),
                  )
                }
              />
              <IconButton
                label={t('Remove color {number}', { number: index + 1 })}
                icon={<XIcon />}
                onClick={() => onChange(value.filter((_, i) => i !== index))}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={value.length >= most}
        onClick={add}
      >
        <PlusIcon />
        {t('Add color')}
      </Button>
    </div>
  );
}
