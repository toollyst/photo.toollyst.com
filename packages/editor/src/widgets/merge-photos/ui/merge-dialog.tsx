'use client';

import {
  MERGE_KINDS,
  type Merged,
  type MergeKind,
  type MergeSettings,
  normalizeMerge,
} from '@photo/doc';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { useEffect, useMemo, useRef, useState } from 'react';

import { msg, useT } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { PageCanvas } from '../../../shared/ui/page-canvas';
import { SplitDialog, SplitScreen } from '../../../shared/ui/split-dialog';
import { Stage } from '../../../shared/ui/split-stage';
import { closeMerge, useMergeAsk } from '../model/ask';
import { keepMerge, lastMerge } from '../model/kept';
import { leftOutWords, runMerge } from '../model/run';
import type { HeldShot, MergeAsk } from '../model/shots';
import { MergeForm } from './merge-form';
import { ShotStrip } from './shot-strip';
import { ownReference, usePreview, useShots } from './use-merge';

const NAMES: Record<MergeKind, string> = {
  hdr: msg('HDR'),
  panorama: msg('Panorama'),
  'hdr-panorama': msg('HDR panorama'),
  focus: msg('Focus stack'),
  stack: msg('One over another'),
};

const WHAT: Record<MergeKind, string> = {
  hdr: msg('Shots at several exposures: the light of all of them in one.'),
  panorama: msg('Shots beside each other, joined into one wide picture.'),
  'hdr-panorama': msg(
    'Places beside each other, each at several exposures: every bracket merged, then joined.',
  ),
  focus: msg('Shots focused at several distances: sharp all over.'),
  stack: msg('Shots of one place: without who passed by, or less noise.'),
};

/** The shot the kind says, no photo's id. */
const AUTO = 'auto';

const NONE: readonly HeldShot[] = [];

function MergeScreen({
  asked,
}: {
  asked: { ids: readonly string[]; again?: Merged };
}) {
  const t = useT();
  const { again } = asked;
  const { shots, done, failed: unread } = useShots(asked.ids);
  const [picked, setPicked] = useState<MergeKind | null>(again?.kind ?? null);
  const [settings, setSettings] = useState<MergeSettings>(
    () => again?.settings ?? lastMerge(),
  );
  const [reference, setReference] = useState<string | null>(
    again?.reference ?? null,
  );
  const [showGhosts, setShowGhosts] = useState(false);
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const kind = picked ?? shots?.judged.kind ?? 'hdr';
  const isIn = useMemo(
    () => shots?.held.filter(({ id }) => !out.has(id)) ?? NONE,
    [shots, out],
  );
  const ask = useMemo<MergeAsk>(
    () => ({ kind, settings, reference, showGhosts }),
    [kind, settings, reference, showGhosts],
  );
  // The keys, on the kinds as it opens, go to the one the photos look to be.
  const kinds = useRef<HTMLDivElement>(null);
  const isJudged = !!shots;
  useEffect(() => {
    if (!isJudged || !kinds.current?.contains(document.activeElement)) return;
    kinds.current.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }, [isJudged]);
  const { preview, failed, isBusy, far } = usePreview(shots, isIn, ask);
  const why = unread ?? failed;
  const own = shots && ownReference(shots, isIn, ask);
  const lost = new Map(
    (preview?.of === isIn ? preview.leftOut : []).map(({ id, why: said }) => [
      id,
      said ?? '',
    ]),
  );
  const on = isIn.find(({ id }) => id === reference) ?? own;
  const canMerge = isIn.length > 1 && !why;

  const run = () => {
    keepMerge(settings);
    closeMerge();
    void runMerge(
      isIn.map(({ id }) => id),
      {
        kind,
        settings,
        reference: on?.id ?? null,
      },
    );
  };

  const note = () => {
    if (!shots) {
      return t('Reading the photos… {done} of {total}', {
        done,
        total: asked.ids.length,
      });
    }
    const words = [
      ...(shots.unread.length
        ? [t('Left out: {photos}', { photos: leftOutWords(shots.unread) })]
        : []),
      ...(lost.size && preview
        ? [t('Left out: {photos}', { photos: leftOutWords(preview.leftOut) })]
        : []),
    ];
    if (words.length) {
      return (
        <span role="status" className="text-foreground">
          {words.join(' ')}
        </span>
      );
    }
    if (isBusy && far?.total) {
      return t('{what} {percent}%', {
        what: t(far.message),
        percent: Math.round((100 * (far.done ?? 0)) / far.total),
      });
    }
    return preview
      ? t('{count} photos · {width} × {height}', {
          count: isIn.length,
          width: preview.size.width,
          height: preview.size.height,
        })
      : ' ';
  };

  return (
    <SplitScreen
      title={again ? t('Merge again') : t('Merge photos')}
      description={t(WHAT[kind])}
      head={
        <ToggleGroup
          ref={kinds}
          aria-label={t('How they are merged')}
          value={[kind]}
          onValueChange={(value) => {
            const [next] = value as MergeKind[];
            if (next) setPicked(next);
          }}
          variant="outline"
          className="max-w-full scrollbar-none justify-start overflow-x-auto"
        >
          {MERGE_KINDS.map((id) => (
            <ToggleGroupItem
              key={id}
              value={id}
              className="shrink-0 px-3 whitespace-nowrap pointer-coarse:h-11"
            >
              {t(NAMES[id])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
      photos={
        <div
          data-merge-view={kind}
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 px-5 pb-4 max-sm:h-[42dvh] max-sm:flex-none max-sm:px-3 max-sm:pb-2"
        >
          <Stage
            width={preview?.picture.width ?? 3}
            height={preview?.picture.height ?? 2}
            isBusy={!why && isBusy}
            failed={why}
          >
            <PageCanvas
              picture={preview?.picture ?? null}
              className="absolute inset-0 size-full bg-checkerboard"
              // Turned by hand as it goes; drawn so once the hand rests.
              turned={
                kind === 'panorama' && preview?.ask.kind === 'panorama'
                  ? settings.turn - preview.ask.settings.turn
                  : 0
              }
            />
          </Stage>
          <div className="min-h-9 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
            {note()}
          </div>
          <ShotStrip
            shots={shots?.held ?? NONE}
            thumbs={shots?.thumbs ?? new Map()}
            out={out}
            lost={lost}
            reference={kind === 'panorama' ? null : (on?.id ?? null)}
            onToggle={(id) =>
              setOut((before) => {
                const next = new Set(before);
                if (!next.delete(id)) next.add(id);
                return next;
              })
            }
          />
        </div>
      }
      submit={{ label: t('Merge'), run: canMerge ? run : null }}
      onClose={closeMerge}
    >
      <MergeForm
        kind={kind}
        settings={settings}
        onChange={(change) =>
          setSettings((before) => normalizeMerge({ ...before, ...change }))
        }
        reference={{
          value: isIn.some(({ id }) => id === reference)
            ? (reference ?? AUTO)
            : AUTO,
          options: [
            { value: AUTO, label: msg('Auto') },
            ...isIn.map(({ id, name }) => ({
              value: id,
              label: shortenMiddle(name, 16),
            })),
          ],
          onChange: (id) => setReference(id === AUTO ? null : id),
        }}
        showGhosts={showGhosts}
        onShowGhosts={setShowGhosts}
      />
    </SplitScreen>
  );
}

/**
 * Photos merged into one new photo, open or not: what comes of them on the
 * left as it will be, what can be set on the right. It goes on after the
 * dialog closes, and the photos stay as they are.
 */
export function MergeDialog() {
  const asked = useMergeAsk((s) => s.asked);
  return (
    <SplitDialog open={!!asked} onClose={closeMerge}>
      {asked ? <MergeScreen asked={asked} /> : null}
    </SplitDialog>
  );
}
