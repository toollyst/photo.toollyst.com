'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { Switch } from '@photo/ui/components/switch';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useId, useState } from 'react';

import { useWorksStore } from '../../../entities/work';
import { msg, translate, useT } from '../../../shared/i18n';
import { formatBytes, shortenMiddle } from '../../../shared/lib/format';
import { saveFolders } from '../../../shared/platform';
import type { WhenBoth } from '../lib/which';
import {
  bringIn,
  closePhotosFile,
  findInFolder,
  usePhotosFile,
} from '../model/ask';
import type { Brought, Look } from '../model/bring';
import { photosSize, savePhotosFile } from '../model/write';

const PRESS = 'pointer-coarse:h-11';

/** A library's file: made, brought in, and the photos it is about found here. */
export function PhotosFileDialog() {
  const t = useT();
  const { asking } = usePhotosFile();
  // What was shown stays as the dialog goes away.
  const [last, setLast] = useState(asking);
  if (asking && asking !== last) setLast(asking);
  return (
    <Dialog
      open={!!asking}
      onOpenChange={(open) => {
        if (!open) closePhotosFile();
      }}
    >
      <DialogContent className="max-h-[90svh] scrollbar-thin overflow-y-auto font-studio scrollbar-thumb-border scrollbar-track-transparent sm:max-w-md">
        {last?.kind === 'save' ? (
          <SaveForm ids={last.ids} />
        ) : last?.kind === 'bring' ? (
          <BringForm name={last.name} look={last.look} />
        ) : last?.kind === 'missing' ? (
          <MissingForm asking={last} />
        ) : last ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {last.kind === 'problem'
                  ? t('The photos couldn’t be brought in')
                  : last.kind === 'looking'
                    ? t('Looking for photos…')
                    : last.kind === 'reading'
                      ? t('Looking at the file…')
                      : t('Bringing photos in…')}
              </DialogTitle>
              <DialogDescription role="status" className="tabular-nums">
                {last.kind === 'problem'
                  ? last.message || t('Try again.')
                  : last.kind === 'reading'
                    ? shortenMiddle(last.name)
                    : last.kind === 'bringing'
                      ? t('{done} of {total}', {
                          done: last.done,
                          total: last.total,
                        })
                      : t('Each place they were is looked at.')}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="secondary"
                onClick={closePhotosFile}
                className={PRESS}
              >
                {last.kind === 'problem' ? t('Close') : t('Stop')}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Switched({
  label,
  hint,
  on,
  set,
}: {
  label: string;
  hint?: string;
  on: boolean;
  set: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <label htmlFor={id} className="text-sm">
          {label}
        </label>
        {hint ? (
          <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {hint}
          </p>
        ) : null}
      </div>
      <Switch id={id} checked={on} onCheckedChange={set} />
    </div>
  );
}

function SaveForm({ ids }: { ids: readonly string[] | null }) {
  const t = useT();
  const all = useWorksStore((s) => s.works?.length ?? 0);
  const count = ids?.length ?? all;
  const folders = saveFolders();
  const [photos, setPhotos] = useState(false);
  // A few photos may be for someone else: who is in them is said on asking.
  const [people, setPeople] = useState(ids === null);
  const [size, setSize] = useState(0);
  useEffect(() => {
    let isOpen = true;
    void photosSize(ids).then(
      (bytes) => {
        if (isOpen) setSize(bytes);
      },
      () => {},
    );
    return () => {
      isOpen = false;
    };
  }, [ids]);
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {ids === null ? t('Export the library') : t('Export as a library')}
        </DialogTitle>
        <DialogDescription>
          {count === 1
            ? t(
                '1 photo with its edits, stars, keywords, collections and history, in one file to bring in on another computer.',
              )
            : t(
                '{count} photos with their edits, stars, keywords, collections and history, in one file to bring in on another computer.',
                { count },
              )}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-4">
        {folders ? (
          <Switched
            label={t('The photos themselves too')}
            hint={
              size
                ? t('{size}, in a folder beside the file.', {
                    size: formatBytes(size),
                  })
                : t('In a folder beside the file.')
            }
            on={photos}
            set={setPhotos}
          />
        ) : (
          <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {t(
              'The photos themselves don’t go in it. Take them along as they are, and find them there once.',
            )}
          </p>
        )}
        <Switched
          label={t('Who is in them')}
          hint={t('The names you gave and the faces they are known by.')}
          on={people}
          set={setPeople}
        />
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={closePhotosFile} className={PRESS}>
          {t('Cancel')}
        </Button>
        <Button
          disabled={!count}
          onClick={() => void runSave({ ids, people, photos })}
          className={PRESS}
        >
          {photos ? t('Choose a folder…') : t('Export')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Makes the file while the person goes on, saying how far it is with Stop. */
async function runSave({
  ids,
  people,
  photos,
}: {
  ids: readonly string[] | null;
  people: boolean;
  photos: boolean;
}) {
  const folder = photos ? await saveFolders()?.pick() : null;
  if (folder === null && photos) return;
  closePhotosFile();
  const stop = new AbortController();
  const said = (done: number, total: number) => ({
    title: translate('Exporting the library…'),
    description: total
      ? translate('{done} of {total}', { done, total })
      : undefined,
  });
  const busy = toast.add({
    type: 'loading',
    ...said(0, 0),
    timeout: 0,
    actionProps: {
      children: translate('Stop'),
      onClick: () => stop.abort(),
    },
  });
  try {
    const written = await savePhotosFile({
      ids,
      people,
      folder: folder ?? null,
      signal: stop.signal,
      onDone: (done, total) => toast.update(busy, said(done, total)),
    });
    toast.close(busy);
    if (!written) return;
    const { missing } = written;
    toast.add({
      type: missing.length ? 'warning' : 'success',
      title:
        written.count === 1
          ? translate('1 photo is in the library’s file')
          : translate('{count} photos are in the library’s file', {
              count: written.count,
            }),
      description: missing.length
        ? missing.length === 1
          ? translate(
              '{name} isn’t where it was, so the photo itself stayed.',
              {
                name: shortenMiddle(missing[0]),
              },
            )
          : translate(
              '{count} aren’t where they were, so the photos themselves stayed.',
              { count: missing.length },
            )
        : shortenMiddle(written.name),
      ...(missing.length ? { timeout: 10_000 } : {}),
    });
  } catch (error) {
    toast.close(busy);
    if (stop.signal.aborted) return;
    toast.add({
      type: 'error',
      title: translate('Couldn’t export the library'),
      description: error instanceof Error ? error.message : undefined,
    });
  }
}

const WHEN_BOTH: { value: WhenBoth; name: string; hint: string }[] = [
  {
    value: 'both',
    name: msg('Keep both'),
    hint: msg('The one edited last, and the other beside it as a copy.'),
  },
  { value: 'newer', name: msg('The one edited last'), hint: '' },
  { value: 'mine', name: msg('The one here'), hint: '' },
];

function BringForm({ name, look }: { name: string; look: Look }) {
  const t = useT();
  const field = useId();
  const [whenBoth, setWhenBoth] = useState<WhenBoth>('both');
  const { count, fresh, differ } = look;
  return (
    <>
      <DialogHeader>
        <DialogTitle className="[overflow-wrap:anywhere]">
          {count === 1
            ? t('Bring in 1 photo')
            : t('Bring in {count} photos', { count })}
        </DialogTitle>
        <DialogDescription className="[overflow-wrap:anywhere]">
          {name}
          {' · '}
          {fresh === count
            ? t('All are new here.')
            : t('{fresh} new here, {known} here already.', {
                fresh,
                known: count - fresh,
              })}
        </DialogDescription>
      </DialogHeader>
      {differ ? (
        <fieldset className="m-0 grid min-w-0 grid-cols-1 gap-3 border-0 p-0">
          <legend className="mb-2 p-0 text-sm [overflow-wrap:anywhere]">
            {differ === 1
              ? t('1 was edited both here and there. Keep:')
              : t('{count} were edited both here and there. Keep:', {
                  count: differ,
                })}
          </legend>
          <RadioGroup
            value={whenBoth}
            onValueChange={(value) => setWhenBoth(value as WhenBoth)}
          >
            {WHEN_BOTH.map(({ value, name: label, hint }) => (
              <div
                key={value}
                className="flex items-start gap-2.5 pointer-coarse:min-h-11"
              >
                <RadioGroupItem
                  id={`${field}-${value}`}
                  value={value}
                  className="mt-0.5"
                />
                <div className="flex min-w-0 flex-col gap-[3px]">
                  <label htmlFor={`${field}-${value}`} className="text-sm">
                    {t(label)}
                  </label>
                  {hint ? (
                    <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      {t(hint)}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </RadioGroup>
        </fieldset>
      ) : null}
      <DialogFooter>
        <Button variant="secondary" onClick={closePhotosFile} className={PRESS}>
          {t('Cancel')}
        </Button>
        <Button
          disabled={!count}
          onClick={() => void bringIn(look, whenBoth)}
          className={PRESS}
        >
          {t('Bring in')}
        </Button>
      </DialogFooter>
    </>
  );
}

function useBroughtText(brought: Brought | null): string {
  const t = useT();
  if (!brought) return '';
  const { came, changed, copies, same, stopped } = brought;
  return [
    came.length
      ? came.length === 1
        ? t('1 photo came in.')
        : t('{count} photos came in.', { count: came.length })
      : '',
    changed.length
      ? changed.length === 1
        ? t('1 here is now as it was there.')
        : t('{count} here are now as they were there.', {
            count: changed.length,
          })
      : '',
    copies.length
      ? copies.length === 1
        ? t('1 is kept as a copy too.')
        : t('{count} are kept as copies too.', { count: copies.length })
      : '',
    same
      ? same === 1
        ? t('1 stayed as it is.')
        : t('{count} stayed as they are.', { count: same })
      : '',
    stopped ? t('The rest did not come in.') : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function MissingForm({
  asking,
}: {
  asking: Extract<
    NonNullable<ReturnType<typeof usePhotosFile.getState>['asking']>,
    { kind: 'missing' }
  >;
}) {
  const t = useT();
  const { count, brought, found } = asking;
  const said = useBroughtText(brought);
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {count
            ? count === 1
              ? t('1 photo isn’t where it was')
              : t('{count} photos aren’t where they were', { count })
            : brought
              ? t('The library is here')
              : t('Every photo is where it was')}
        </DialogTitle>
        <DialogDescription role="status">
          {said}
          {said && (found || count) ? ' ' : ''}
          {found
            ? found.unkept
              ? t('This browser can’t find photos in a folder again.')
              : found.found
                ? found.found === 1
                  ? t('1 was found.')
                  : t('{count} were found.', { count: found.found })
                : t('None of them was in that folder.')
            : ''}
          {found && count ? ' ' : ''}
          {count
            ? t(
                'Pick the folder they are in, or the disk: each is found by its name and size.',
              )
            : ''}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button
          variant={count ? 'secondary' : 'default'}
          onClick={closePhotosFile}
          className={PRESS}
        >
          {count ? t('Later') : t('Done')}
        </Button>
        {count ? (
          <Button onClick={() => void findInFolder(asking)} className={PRESS}>
            {t('Look in a folder…')}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}
