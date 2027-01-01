'use client';

import {
  formatBytes,
  useT,
  useWorksStore,
  useWorkThumb,
  type Work,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Progress } from '@photo/ui/components/progress';
import { useMemo } from 'react';

import {
  endDuplicates,
  keepDuplicate,
  rejectRest,
  removeRest,
  restOf,
  useDuplicates,
} from '../model/duplicates';

/** Photos kept twice, each with its copies beside it, and which of them stay. */
export function DuplicatesDialog() {
  const t = useT();
  const { ids, going, groups, keep, read, failed, broke } = useDuplicates();
  const works = useWorksStore((s) => s.works);
  const byId = useMemo(
    () => new Map(works?.map((work) => [work.id, work])),
    [works],
  );
  const rest = restOf({ groups, keep }).length;
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) endDuplicates();
      }}
    >
      <DialogContent className="max-h-[min(90svh,48rem)] grid-rows-[auto_minmax(0,1fr)_auto] font-studio sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('Photos kept twice')}</DialogTitle>
          <DialogDescription>
            {t(
              'The same picture in another file, smaller or packed again. Shots of a burst aren’t. Compared on this device.',
            )}
          </DialogDescription>
        </DialogHeader>
        {going ? (
          <div className="grid grid-cols-1 content-start gap-2">
            <p role="status" className="m-0 text-xs tabular-nums">
              {t('Looking at photos: {done} of {total}', going)}
            </p>
            <Progress
              aria-label={t('Photos looked at')}
              value={going.total ? (going.done / going.total) * 100 : 0}
            />
          </div>
        ) : (
          <div className="grid min-h-0 grid-cols-1 content-start gap-5 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
            <p
              role="status"
              className="m-0 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
            >
              {broke
                ? t('The photos couldn’t be compared. Try again.')
                : groups.length
                  ? groups.length === 1
                    ? t('1 photo is kept twice or more.')
                    : t('{count} photos are kept twice or more.', {
                        count: groups.length,
                      })
                  : t('None of {count} photos is kept twice.', { count: read })}
              {failed
                ? ` ${t('{count} couldn’t be read.', { count: failed })}`
                : null}
            </p>
            {groups.map((group) => (
              <ul
                key={group[0]}
                className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 p-0"
              >
                {group.map((id) => {
                  const work = byId.get(id);
                  return work ? (
                    <li key={id} className="min-w-0">
                      <Copy work={work} isKept={keep.has(id)} />
                    </li>
                  ) : null;
                })}
              </ul>
            ))}
          </div>
        )}
        <DialogFooter>
          {going ? (
            <Button
              variant="secondary"
              onClick={endDuplicates}
              className="pointer-coarse:h-11"
            >
              {t('Stop')}
            </Button>
          ) : groups.length ? (
            <>
              <Button
                variant="secondary"
                disabled={!rest}
                onClick={removeRest}
                className="pointer-coarse:h-11"
              >
                {t('Remove {count} from Recent', { count: rest })}
              </Button>
              <Button
                disabled={!rest}
                onClick={() => void rejectRest()}
                className="pointer-coarse:h-11"
              >
                {t('Flag {count} as rejected', { count: rest })}
              </Button>
            </>
          ) : (
            <Button onClick={endDuplicates} className="pointer-coarse:h-11">
              {t('Done')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Copy({ work, isKept }: { work: Work; isKept: boolean }) {
  const t = useT();
  const picture = useWorkThumb(work.id, work.picture);
  const bytes = work.source.kind === 'file' ? work.source.size : null;
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is in it
    <label className="grid cursor-pointer grid-cols-1 gap-1.5 text-xs">
      <span className="relative block aspect-4/3 overflow-hidden rounded-lg bg-muted">
        {picture ? (
          <Image
            src={picture}
            alt=""
            fill
            unoptimized
            className={isKept ? 'object-contain' : 'object-contain opacity-35'}
          />
        ) : null}
      </span>
      <span className="flex items-center gap-2 whitespace-nowrap pointer-coarse:min-h-11">
        <Checkbox
          checked={isKept}
          onCheckedChange={(on) => keepDuplicate(work.id, on)}
          aria-label={t('Keep {name}', { name: work.name })}
        />
        {t('Keep this one')}
      </span>
      <span className="[overflow-wrap:anywhere]">{work.name}</span>
      <span className="text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
        {`${work.size.width} × ${work.size.height}`}
        {bytes === null ? null : ` · ${formatBytes(bytes)}`}
        {work.edited ? ` · ${t('Edited')}` : null}
      </span>
    </label>
  );
}
