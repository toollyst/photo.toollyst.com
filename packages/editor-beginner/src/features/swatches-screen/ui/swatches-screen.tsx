'use client';

import {
  ColorButton,
  ColorSwatchButton,
  deleteSwatch,
  downloadSwatches,
  editSwatch,
  importSwatches,
  newSwatch,
  type Photo,
  translate,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { readSwatchFile } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import {
  DownloadIcon,
  FolderOpenIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';
import { useRef, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { usePhotoPalette } from '../../../shared/lib/use/use-photo-palette';
import { BarChip } from '../../../shared/ui/glass';
import { KeepOwn } from '../../../shared/ui/keep-own';
import { NameField } from '../../../shared/ui/name-field';
import { ColorGuide } from './color-guide';
import { InkFields } from './ink-fields';

const NEW = '#3366ff';

/** The photo's swatches: named, changed, put in groups and taken away, from a file and to one, and colors that go with one of them. */
function SwatchesScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const swatches =
    usePhotoStore((s) => s.photos[photo.id]?.library?.swatches) ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const files = useRef<HTMLInputElement>(null);
  const [first = NEW] = usePhotoPalette(photo, 1);
  const now = swatches.find(({ id }) => id === picked);
  const groups = [...new Set(swatches.map(({ group }) => group ?? ''))].sort(
    (a, b) => Number(a !== '') - Number(b !== ''),
  );
  const open = async (file: File) => {
    const found = readSwatchFile(new Uint8Array(await file.arrayBuffer()));
    if (!found) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t read {name}', { name: file.name }),
        description: translate('No colors were found in it.'),
      });
      return;
    }
    const made = importSwatches(photo.id, found);
    if (made) setPicked(made[0]);
    else {
      toast.add({
        type: 'info',
        title: translate('The photo has these swatches already'),
      });
    }
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      {groups.map((group) => (
        <section
          key={group}
          aria-label={group || t('Swatches')}
          className="grid grid-cols-1 gap-1.5"
        >
          {group ? (
            <h3 className="m-0 text-xs font-medium [overflow-wrap:anywhere]">
              {group}
            </h3>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {swatches
              .filter((each) => (each.group ?? '') === group)
              .map((each) => (
                <ColorSwatchButton
                  key={each.id}
                  color={each.color}
                  label={each.name}
                  global={each.global}
                  selected={each.id === picked}
                  onClick={() => setPicked(each.id === picked ? null : each.id)}
                  className="size-8"
                />
              ))}
          </div>
        </section>
      ))}
      {now ? (
        <section
          key={now.id}
          aria-label={now.name}
          data-swatch={now.id}
          className="grid grid-cols-1 gap-1.5 rounded-lg bg-foreground/5 p-2"
        >
          <div className="flex items-center gap-1.5">
            <ColorButton
              label={t('Color')}
              value={now.ink?.solid ?? now.color}
              onChange={(color) => editSwatch(photo.id, now.id, { color })}
            />
            <NameField
              label={t('Name')}
              value={now.name}
              onChange={(name) => editSwatch(photo.id, now.id, { name })}
            />
          </div>
          <NameField
            label={t('Group')}
            value={now.group ?? ''}
            empty
            onChange={(group) => editSwatch(photo.id, now.id, { group })}
          />
          <InkFields photo={photo} swatch={now} onPick={setPicked} />
          <div className="flex flex-wrap gap-1">
            <BarChip
              pressed={now.global}
              onClick={() =>
                editSwatch(photo.id, now.id, { global: !now.global })
              }
            >
              {t('What it is on follows it')}
            </BarChip>
            <KeepOwn photo={photo} kind="swatches" own={now.id} />
            <BarChip
              onClick={() => {
                setPicked(null);
                deleteSwatch(photo.id, now.id);
              }}
            >
              <Trash2Icon className="size-4" />
              {t('Remove')}
            </BarChip>
          </div>
        </section>
      ) : null}
      <div className="flex flex-wrap gap-1">
        <BarChip
          onClick={() =>
            setPicked(
              newSwatch(photo.id, {
                name: t('New swatch'),
                color: first,
                global: true,
              }),
            )
          }
        >
          <PlusIcon className="size-4" />
          {t('New swatch')}
        </BarChip>
        <BarChip onClick={() => files.current?.click()}>
          <FolderOpenIcon className="size-4" />
          {t('From a file')}
        </BarChip>
        {swatches.length ? (
          <BarChip onClick={() => void downloadSwatches(photo.id)}>
            <DownloadIcon className="size-4" />
            {t('Save as a file')}
          </BarChip>
        ) : null}
        <input
          ref={files}
          type="file"
          accept=".ase,.aco,.css,.scss,.less,.html,.htm,.svg"
          hidden
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            event.target.value = '';
            if (file) void open(file);
          }}
        />
      </div>
      <ColorGuide photoId={photo.id} from={now?.color ?? first} />
    </div>
  );
}

export const swatchesScreen: FeatureScreen = {
  id: 'swatches',
  Screen: SwatchesScreen,
};
