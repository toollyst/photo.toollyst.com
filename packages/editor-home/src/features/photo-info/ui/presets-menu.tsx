'use client';

import { type MetadataPreset, presetChange, type SharedInfo } from '@photo/doc';
import {
  metadataPresets,
  removeMetadataPreset,
  shortenMiddle,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import { changedWords, say } from '../../../shared/model/say';
import { askInfo } from '../model/asks';

/** What the photos say alike, as a preset says it. */
const changeOf = ({ texts, keywords }: SharedInfo, count: number) =>
  presetChange({
    ...Object.fromEntries(
      Object.entries(texts).map(([field, { value }]) => [field, value]),
    ),
    keywords: keywords
      .filter((each) => each.count === count)
      .map(({ name }) => name),
  });

/** What is said again and again, by its name: put on the photos chosen at a press. */
export function PresetsMenu({
  ids,
  shared,
}: {
  ids: readonly string[];
  shared: SharedInfo;
}) {
  const t = useT();
  const [presets, setPresets] = useState<MetadataPreset[]>([]);
  const change = changeOf(shared, ids.length);
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        // As the device has them now: an agent may have made some.
        if (open) setPresets(metadataPresets());
      }}
    >
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="xs"
            className="gap-1 text-muted-foreground pointer-coarse:h-11"
          />
        }
      >
        {t('Presets')}
        <ChevronDownIcon aria-hidden className="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72 min-w-52">
        {presets.map((preset) => (
          <DropdownMenuItem
            key={preset.name}
            onClick={() =>
              void say(ids, preset.change, changedWords(ids.length))
            }
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {preset.name}
            </span>
          </DropdownMenuItem>
        ))}
        {presets.length ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem
          disabled={!change}
          onClick={() => change && askInfo({ preset: change })}
        >
          {t('Keep what is said here…')}
        </DropdownMenuItem>
        {presets.length ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {t('Delete a preset')}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-w-72">
              {presets.map(({ name }) => (
                <DropdownMenuItem
                  key={name}
                  onClick={() => removeMetadataPreset(name)}
                >
                  {shortenMiddle(name)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
