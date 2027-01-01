'use client';

import { modelBytes } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Progress } from '@photo/ui/components/progress';
import { toast } from '@photo/ui/components/toast';
import { CpuIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  getLensData,
  lensDataBytes,
  readLensData,
  removeLensData,
  useLensData,
} from '../../../features/lens-profile';
import { deviceTitle } from '../../../shared/host';
import { translate, useT } from '../../../shared/i18n';
import { formatBytes } from '../../../shared/lib/format';
import {
  cancelModelDownload,
  deviceAbilities,
  downloadModel,
  ModelNotKeptError,
  type ModelState,
  modelStates,
  removeModel,
  updateModel,
  useModelDownloads,
} from '../../../shared/models';
import { SettingsRow } from '../../../shared/settings';

/** Runs a model action; a failure is said, not thrown. */
async function run(action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    // Cancelled on purpose: nothing to say.
    if (error instanceof DOMException && error.name === 'AbortError') return;
    toast.add({
      type: 'error',
      title: translate('Couldn’t download it'),
      description:
        error instanceof ModelNotKeptError
          ? translate(
              'It came, but this device could not keep it. Its disk may be full.',
            )
          : translate('Check the connection and try again.'),
    });
  }
}

/** The list's badge: a download's progress, while one runs. */
export function DeviceBadge() {
  const downloads = useModelDownloads((s) => s.downloads);
  const running = Object.values(downloads).flatMap((download) =>
    download.status === 'downloading' ? [download] : [],
  );
  if (!running.length) return null;
  const received = running.reduce((sum, each) => sum + each.received, 0);
  const total = running.reduce((sum, each) => sum + each.total, 0);
  return (
    <span className="font-mono text-2xs text-brand tabular-nums">
      {Math.floor((received / Math.max(1, total)) * 100)}%
    </span>
  );
}

/**
 * The longest a download's count gets on the way to `total`: the total
 * itself, or just under 1 MB ("1024 KB") when that is written longer.
 */
function widestReceived(total: number): string {
  const whole = formatBytes(total);
  const underMb = formatBytes(Math.min(total, 1024 * 1024 - 1));
  return underMb.length > whole.length ? underMb : whole;
}

/** One item's state at the row's end: on the device, downloading, or not. */
function ModelAction({
  state,
  onChanged,
}: {
  state: ModelState;
  /** After an action ends: what is on the device changed. */
  onChanged: () => void;
}) {
  const t = useT();
  const act = (action: () => Promise<void>) =>
    void run(action).finally(onChanged);
  const download = useModelDownloads((s) => s.downloads[state.item.id]);
  const id = state.item.id;
  const name = t(state.item.name);
  if (download?.status === 'downloading') {
    const percent = Math.floor(
      (download.received / Math.max(1, download.total)) * 100,
    );
    return (
      <>
        <div className="flex flex-col gap-1.5">
          <Progress
            value={percent}
            aria-label={t('Downloading the {name} model', { name })}
            className="[&_[data-slot=progress-track]]:h-1"
          />
          {/* The line holds the room of its longest value, so it never grows while it counts. */}
          <span className="grid font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
            <span aria-hidden className="invisible [grid-area:1/1]">
              {t('{received} of {total}', {
                received: widestReceived(download.total),
                total: formatBytes(download.total),
              })}
            </span>
            <span className="[grid-area:1/1]">
              {t('{received} of {total}', {
                received: formatBytes(download.received),
                total: formatBytes(download.total),
              })}
            </span>
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-(length:--text-ui) font-normal text-muted-foreground"
          aria-label={t('Stop downloading the {name} model', { name })}
          onClick={() => cancelModelDownload(id)}
        >
          {t('Cancel')}
        </Button>
      </>
    );
  }
  if (state.update) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-(length:--text-ui)"
        aria-label={t('Update the {name} model', { name })}
        onClick={() => act(() => updateModel(id))}
      >
        {t('Update')}
      </Button>
    );
  }
  if (state.onDevice.length) {
    return (
      <>
        <span className="flex items-center gap-2 whitespace-nowrap text-muted-foreground">
          <span aria-hidden className="size-[7px] rounded-full bg-success" />
          {t('On device')}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-(length:--text-ui) font-normal text-muted-foreground"
          aria-label={t('Remove the {name} model', { name })}
          onClick={() => act(() => removeModel(id))}
        >
          {t('Remove')}
        </Button>
      </>
    );
  }
  return (
    <Button
      variant="outline"
      size="sm"
      className="h-7 px-2.5 text-(length:--text-ui)"
      aria-label={t('Download the {name} model', { name })}
      onClick={() => act(() => downloadModel(id))}
    >
      {download?.status === 'failed' ? t('Try again') : t('Download')}
    </Button>
  );
}

/** The lens data: how much of it is here, all of it to get ahead of a trip with no network, or to take off. */
function LensDataRow() {
  const t = useT();
  const here = useLensData((s) => s.here);
  const getting = useLensData((s) => s.getting);
  useEffect(() => void readLensData(), []);
  const button = 'h-7 px-2.5 text-(length:--text-ui)';
  return (
    <SettingsRow className="gap-3 rounded-lg px-3 py-1.5">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="[overflow-wrap:anywhere]">
          {t('Lens data')}
          <span className="text-muted-foreground">
            {' · '}
            {t('undo what a lens does to a photo')}
          </span>
        </span>
        <span
          role="status"
          className="font-mono text-2xs text-faint [overflow-wrap:anywhere]"
        >
          {getting !== null
            ? t('{count} of {total} files', {
                count: getting,
                total: here?.of ?? 0,
              })
            : here?.files === here?.of
              ? `lensfun · CC BY-SA 3.0 · ${formatBytes(here?.bytes ?? lensDataBytes)}`
              : t('{size} of {total} here; the rest comes when it is needed', {
                  size: formatBytes(here?.bytes ?? 0),
                  total: formatBytes(lensDataBytes),
                })}
        </span>
      </div>
      <div className="flex items-center justify-end gap-1.5">
        {here && here.files < here.of ? (
          <Button
            variant="outline"
            size="sm"
            className={button}
            disabled={getting !== null}
            aria-label={t('Download all of the lens data')}
            onClick={() => void run(getLensData)}
          >
            {t('Download')}
          </Button>
        ) : null}
        {here?.files ? (
          <Button
            variant="ghost"
            size="sm"
            className={`${button} font-normal text-muted-foreground`}
            disabled={getting !== null}
            aria-label={t('Remove the lens data')}
            onClick={() => void run(removeLensData)}
          >
            {t('Remove')}
          </Button>
        ) : null}
      </div>
    </SettingsRow>
  );
}

/**
 * On this device: the models the app runs here, each to download, cancel,
 * update or remove, what it does, its name, license and size, and how much
 * room they take.
 */
export function DevicePane() {
  const t = useT();
  const [states, setStates] = useState<ModelState[] | null>(null);
  const [gpu, setGpu] = useState<boolean | null>(null);
  // Read again when a download starts, ends or fails, not on each byte.
  const changes = useModelDownloads((s) =>
    Object.entries(s.downloads)
      .map(([item, download]) => `${item}:${download.status}`)
      .join(),
  );
  const [read, setRead] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again when a download starts or ends (`changes`) or an action ends (`read`)
  useEffect(() => {
    let live = true;
    void deviceAbilities().then((can) => live && setGpu(!!can.webgpu));
    void modelStates().then(
      (next) => live && setStates(next),
      () => live && setStates([]),
    );
    return () => {
      live = false;
    };
  }, [changes, read]);
  const used = states?.reduce((sum, state) => sum + state.bytes, 0) ?? null;

  return (
    <>
      <SettingsRow className="gap-3 rounded-xl p-3">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/5"
        >
          <CpuIcon className="size-5 text-muted-foreground" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="[overflow-wrap:anywhere]">
            {gpu === null
              ? deviceTitle()
              : gpu
                ? t('{device} · runs on the GPU (WebGPU)', {
                    device: deviceTitle(),
                  })
                : t('{device} · runs on the processor', {
                    device: deviceTitle(),
                  })}
          </span>
          <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {used === null
              ? ' '
              : used === 0
                ? t('Nothing downloaded yet. Each downloads when first needed.')
                : t('Using {size} · works offline once downloaded', {
                    size: formatBytes(used),
                  })}
          </span>
        </div>
      </SettingsRow>
      <ul
        aria-label={t('Models')}
        aria-busy={states === null}
        className="m-0 flex list-none flex-col gap-1.5 p-0"
      >
        {(states ?? []).map((state) => (
          <li
            key={state.item.id}
            className="grid min-h-[52px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg bg-foreground/[0.03] py-1.5 pr-1.5 pl-3 @md/settings:grid-cols-[minmax(0,1fr)_4.5rem_auto]"
          >
            <div className="flex min-w-0 flex-col gap-[3px]">
              <span className="[overflow-wrap:anywhere]">
                {t(state.item.name)}
                <span className="text-muted-foreground">
                  {' · '}
                  {t(state.item.does)}
                </span>
              </span>
              <span className="font-mono text-2xs text-faint [overflow-wrap:anywhere]">
                {`${state.current.model} · ${state.current.license}`}
              </span>
            </div>
            <span className="hidden text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums @md/settings:block">
              {formatBytes(modelBytes(state.current))}
            </span>
            <div className="flex items-center justify-end gap-1.5">
              <ModelAction
                state={state}
                onChanged={() => setRead((count) => count + 1)}
              />
            </div>
          </li>
        ))}
      </ul>
      <LensDataRow />
    </>
  );
}
