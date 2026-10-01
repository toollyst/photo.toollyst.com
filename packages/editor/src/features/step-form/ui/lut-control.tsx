'use client';

import { type Lut, type LutProp, NO_LUT } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { toast } from '@photo/ui/components/toast';
import { FileUpIcon, XIcon } from 'lucide-react';
import { useRef } from 'react';
import { shortenMiddle } from '../../../shared/lib/format';
import { lutFromFile } from '../../../shared/lib/lut-file';
import { IconButton } from '../../../shared/ui/icon-button';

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
  const input = useRef<HTMLInputElement>(null);
  const loaded = value.data !== '';

  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(await lutFromFile(file));
    } catch (error) {
      toast.add({
        type: 'error',
        title: `Couldn’t read ${shortenMiddle(file.name)}`,
        description:
          error instanceof Error ? error.message : 'It is not a .cube file.',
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
              {value.name || 'Unnamed LUT'}
            </span>
          ) : (
            'No LUT loaded yet'
          )}
        </p>
        <IconButton
          label={`Remove the ${spec.label.toLowerCase()}`}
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
        {loaded ? 'Load another .cube file' : 'Load a .cube file'}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".cube"
        aria-label={`${spec.label} (.cube)`}
        className="hidden"
        onChange={(event) => {
          void load(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}
