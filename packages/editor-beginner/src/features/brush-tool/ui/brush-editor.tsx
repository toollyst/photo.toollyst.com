'use client';

import { brushesOf } from '@photo/doc';
import { cn, useOwnBrushes, usePhotoStore, useT } from '@photo/editor';
import { stableStringify } from '@photo/engine';
import { ourBrush } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import { ChevronDownIcon, ChevronLeftIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import { BarTile } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { PenCurve } from '../../../shared/ui/stage/pen-curve';
import { resetBrush, useBrushInHand } from '../model/brush';
import {
  isChanged,
  keepInHand,
  ownIdOf,
  removeOwn,
  renameOwn,
  updateInHand,
} from '../model/keep';
import { BRUSH_FOLDS, type BrushFold, isUsed } from '../model/values';
import { BrushValue } from './brush-lines';
import { StrokePicture } from './brush-tile';

/** What the brush in hand is called. */
export function useBrushName(photoId: string): string {
  const t = useT();
  const key = useBrushInHand((s) => s.key);
  const own = useOwnBrushes((s) => s.brushes);
  const library = usePhotoStore((s) => s.photos[photoId]?.library);
  const id = key.slice(key.indexOf(':') + 1);
  const ours = key.startsWith('ours:') && ourBrush(id);
  if (ours) return t(ours.name, undefined, 'brush');
  const kept = key.startsWith('own:')
    ? own?.find((each) => each.id === id)
    : brushesOf({ library }).find((each) => each.id === id);
  return kept?.name ?? t('Brush');
}

function Fold({ fold, first }: { fold: BrushFold; first: boolean }) {
  const t = useT();
  const { brush, picked } = useBrushInHand();
  const [open, setOpen] = useState(first);
  const used = isUsed(fold, brush);
  return (
    <Collapsible open={open} onOpenChange={setOpen} data-brush-fold={fold.id}>
      <CollapsibleTrigger className="-mx-1.5 flex h-9 w-[calc(100%+0.75rem)] cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-(length:--text-ui) font-medium whitespace-nowrap outline-none hover:bg-accent/50 focus-visible:ring-3 focus-visible:ring-ring/30 pointer-coarse:h-11">
        {t(fold.name, undefined, 'brush')}
        <span
          aria-hidden="true"
          className={cn('size-1.5 rounded-full bg-brand', !used && 'invisible')}
        />
        {used ? <span className="sr-only">{t('In use')}</span> : null}
        <ChevronDownIcon
          className={cn(
            'ml-auto size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="grid grid-cols-1 pb-2">
        {fold.lines.map((line) => (
          <BrushValue
            key={line.key}
            line={line}
            brush={brush}
            picked={picked}
          />
        ))}
        {fold.id === 'pen' ? <PenCurve /> : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

const ACT =
  'h-9 rounded-lg px-2.5 text-(length:--text-ui) font-normal whitespace-nowrap pointer-coarse:h-11';

/** All of the brush in hand: what each thing does is seen in the stroke at the top as it is changed. */
export function BrushEditor({
  photoId,
  onBack,
}: {
  photoId: string;
  onBack: () => void;
}) {
  const t = useT();
  const { key, brush, picked, files } = useBrushInHand();
  const own = ownIdOf(key);
  const name = useBrushName(photoId);
  const changed = isChanged(brush, picked);
  return (
    <div className="grid grid-cols-1 gap-3" data-brush-editor>
      <div className="flex min-w-0 items-center gap-1.5">
        <BarTile
          label={t('Back to the brush')}
          icon={<ChevronLeftIcon className="size-4" />}
          onClick={onBack}
          className="-ml-1.5 shrink-0 pointer-coarse:size-11"
        />
        {own ? (
          <>
            <NameField
              label={t('Name of the brush')}
              value={name}
              onChange={(next) => void renameOwn(own, next)}
            />
            <BarTile
              label={t('Remove {name}', { name })}
              icon={<Trash2Icon className="size-4" />}
              onClick={() => {
                onBack();
                void removeOwn(own);
              }}
              className="shrink-0 pointer-coarse:size-11"
            />
          </>
        ) : (
          <h4 className="m-0 min-w-0 text-(length:--text-ui) font-medium [overflow-wrap:anywhere]">
            {name}
          </h4>
        )}
      </div>
      <StrokePicture
        load={async () => ({ brush, files })}
        of={stableStringify(brush)}
        className="h-20 rounded-lg ring-1 ring-border ring-inset"
      />
      <div className="flex flex-wrap gap-1.5">
        {own ? (
          <Button
            variant="outline"
            disabled={!changed}
            onClick={() => void updateInHand(photoId)}
            className={ACT}
          >
            {t('Keep the changes')}
          </Button>
        ) : null}
        <Button
          variant="outline"
          onClick={() => void keepInHand(photoId, name)}
          className={ACT}
        >
          {own ? t('Keep as another') : t('Keep as my brush')}
        </Button>
        <Button
          variant="ghost"
          disabled={!changed}
          onClick={resetBrush}
          className={ACT}
        >
          {t('As it was')}
        </Button>
      </div>
      <div className="grid grid-cols-1 border-t pt-1.5">
        {BRUSH_FOLDS.map((fold, index) => (
          <Fold key={fold.id} fold={fold} first={index === 0} />
        ))}
      </div>
    </div>
  );
}
