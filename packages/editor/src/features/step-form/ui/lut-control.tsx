'use client';

import { type Lut, type LutProp, NO_LUT } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { toast } from '@photo/ui/components/toast';
import { IconButton } from '@photo/ui-fields';
import { FileUpIcon, XIcon } from 'lucide-react';
import { useRef } from 'react';
import { addAsset } from '../../../entities/photo';
import { translate, useT } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { lutFromFile } from '../../../shared/lib/lut-file';

/** A LUT from a `.cube` file: its name, a button to pick another, and one to take it off. */
export function LutControl({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: LutProp;
  value: Lut;
  onChange: (value: Lut) => void;
}) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const loaded = value.asset !== '';

  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await lutFromFile(file, addAsset));
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t read {name}', {
          name: shortenMiddle(file.name),
        }),
        description:
          error instanceof Error
            ? translate(error.message)
            : translate('It is not a .cube file.'),
      });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <p
          id={id}
          className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere] text-muted-foreground"
        >
          {loaded ? (
            <span className="font-medium text-foreground">
              {value.name || t('Unnamed LUT')}
            </span>
          ) : (
            t('No LUT loaded yet')
          )}
        </p>
        <IconButton
          label={t('Remove the {name}', { name: t(spec.label).toLowerCase() })}
          icon={<XIcon />}
          disabled={!loaded}
          className="shrink-0"
          onClick={() => onChange(NO_LUT)}
        />
      </div>
      <Button
        variant="outline"
        size="sm"
        className="w-full whitespace-nowrap"
        onClick={() => input.current?.click()}
      >
        <FileUpIcon />
        {loaded ? t('Load another .cube file') : t('Load a .cube file')}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".cube"
        aria-label={`${t(spec.label)} (.cube)`}
        className="hidden"
        onChange={(event) => {
          void load(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}
