'use client';

import { cullVerdict } from '@photo/doc';
import {
  cn,
  PhotoLooks,
  shortenMiddle,
  useKeyLabels,
  useModelsNeed,
  useT,
  useWorksStore,
  type Work,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import {
  ArrowLeftIcon,
  Columns2Icon,
  FocusIcon,
  InfoIcon,
  ListXIcon,
  ScanFaceIcon,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  besideNext,
  type LookSet,
  without,
} from '../../../shared/lib/look-set';
import { LABELS, STAR_WORDS } from '../../../shared/lib/words';
import {
  askSearch,
  changeLook,
  loadLookLikes,
  toggleBeside,
  useLook,
  useLookLikes,
} from '../../../shared/model/look';
import { markPhotos } from '../../../shared/model/marks';
import { usePhotoLook } from '../lib/use-look';
import { useLookKeys } from '../lib/use-look-keys';
import { leaveLook, openLooked, toggleFocus } from '../model/act';
import { LOOK_KEYS } from '../model/keys';
import { toggleZoom } from '../model/screen';
import { FACE_MODELS, LookFaces, Reasons } from './look-faces';
import { LookMarks } from './look-marks';
import { LookStage } from './look-stage';
import { LookStrip } from './look-strip';

/** Opens photos in the editor. */
type OpenPhotos = (ids: readonly string[]) => Promise<void>;
/** What is said of photos, to read and to say. */
type InfoOf = (ids: readonly string[]) => ReactNode;

const TOUCH = 'pointer-coarse:size-11';

/** The way back, which photo it is, and how it is looked at. */
function Bar({
  work,
  set,
  onOpen,
}: {
  work: Work;
  set: LookSet;
  onOpen: () => void;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const zoom = useLook((s) => s.zoom);
  const { faces, focus, info } = useLookLikes();
  const total = set.ids.length;
  const number = set.ids.indexOf(set.at) + 1;
  const level = `${Math.round((zoom?.scale ?? 1) * 100)}%`;
  return (
    <div className="flex h-12 shrink-0 items-center gap-1.5 px-3 max-sm:gap-0 max-sm:px-1">
      <IconButton
        label={t('All photos')}
        shortcut={keyOf(LOOK_KEYS.close.id)}
        icon={<ArrowLeftIcon />}
        onClick={leaveLook}
        className={TOUCH}
      />
      <span
        title={work.name}
        className="min-w-0 text-(length:--text-ui) [overflow-wrap:anywhere] max-sm:hidden"
      >
        {shortenMiddle(work.name)}
      </span>
      {/* On a phone the row of photos says where it is among them. */}
      <span className="grid font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums max-sm:hidden">
        <span aria-hidden className="invisible [grid-area:1/1]">
          {total} / {total}
        </span>
        <span className="[grid-area:1/1]">
          {number} / {total}
        </span>
      </span>
      <span className="flex-1" />
      <Button
        variant="ghost"
        size="sm"
        aria-label={zoom ? t('Show it whole') : t('Look at 100%')}
        title={keyOf(LOOK_KEYS.zoom.id)}
        onClick={() => toggleZoom()}
        className="font-mono text-2xs text-muted-foreground tabular-nums pointer-coarse:h-11"
      >
        {/* As wide as the longest. */}
        <span className="grid">
          {['1600%', t('Whole')].map((widest) => (
            <span
              key={widest}
              aria-hidden
              className="invisible [grid-area:1/1]"
            >
              {widest}
            </span>
          ))}
          <span className="[grid-area:1/1]">{zoom ? level : t('Whole')}</span>
        </span>
      </Button>
      <IconButton
        label={t('Compare with the next')}
        shortcut={keyOf(LOOK_KEYS.beside.id)}
        icon={<Columns2Icon />}
        onClick={() => changeLook(besideNext)}
        className={TOUCH}
      />
      <IconButton
        label={t('Find photos to set aside')}
        icon={<ListXIcon />}
        onClick={() => askSearch(set.ids)}
        className={cn('max-sm:hidden', TOUCH)}
      />
      <IconButton
        label={t('Where it was focused')}
        shortcut={keyOf(LOOK_KEYS.marks.id)}
        icon={<FocusIcon />}
        aria-pressed={focus}
        onClick={toggleFocus}
        className={cn(focus && 'bg-accent text-foreground', TOUCH)}
      />
      <IconButton
        label={t('Faces')}
        shortcut={keyOf(LOOK_KEYS.faces.id)}
        icon={<ScanFaceIcon />}
        aria-pressed={faces}
        onClick={() => toggleBeside('faces')}
        className={cn(faces && 'bg-accent text-foreground', TOUCH)}
      />
      <IconButton
        label={t('Information')}
        shortcut={keyOf(LOOK_KEYS.info.id)}
        icon={<InfoIcon />}
        aria-pressed={info}
        onClick={() => toggleBeside('info')}
        className={cn(info && 'bg-accent text-foreground', TOUCH)}
      />
      <Button
        size="sm"
        onClick={onOpen}
        className="ml-1 max-sm:px-2 pointer-coarse:h-11"
      >
        {t('Open')}
      </Button>
    </div>
  );
}

/** Why the photo stood out, over what is said of it: as read now, else as it was found. */
function Why({ looks, set }: { looks: PhotoLooks; set: LookSet }) {
  const t = useT();
  const { reading } = usePhotoLook(looks, set.at);
  const found = useLook((s) => s.found);
  const read = reading ? cullVerdict(set.at, reading).reasons : [];
  const reasons = read.length ? read : (found?.[set.at] ?? []);
  return (
    // Its room is there with nothing to say, so nothing moves.
    <div className="flex min-h-7 flex-wrap items-center justify-center gap-x-3 gap-y-1">
      {reasons.length ? <Reasons reasons={reasons} /> : null}
      {found && set.ids.length > 1 ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void markPhotos(set.ids, { flag: 'reject' })}
          className="h-7 px-2.5 text-xs pointer-coarse:h-11"
        >
          {t('Reject all {count}', { count: set.ids.length })}
        </Button>
      ) : null}
    </div>
  );
}

/** What a reader hears as another photo comes, or something is said of this one. */
function useSaid(work: Work, set: LookSet) {
  const t = useT();
  const { flag, rating, label } = work.info;
  return [
    t('{name}, {number} of {total}', {
      name: work.name,
      number: set.ids.indexOf(work.id) + 1,
      total: set.ids.length,
    }),
    flag === 'pick' ? t('Picked') : flag === 'reject' ? t('Rejected') : null,
    rating ? t(STAR_WORDS[rating]) : null,
    label ? t(LABELS[label].word) : null,
  ]
    .filter(Boolean)
    .join(', ');
}

function Looking({
  set,
  works,
  work,
  onOpen,
  info,
}: {
  set: LookSet;
  works: ReadonlyMap<string, Work>;
  work: Work;
  onOpen: OpenPhotos;
  info: InfoOf;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const [looks] = useState(() => new PhotoLooks());
  const { faces: wantsFaces, info: wantsInfo } = useLookLikes();
  const looked = useMemo(() => [set.at], [set.at]);
  const found = useLook((s) => s.found);
  const isHere = useModelsNeed(FACE_MODELS).state === 'here';
  const open = useCallback(() => void openLooked(onOpen), [onOpen]);
  useLookKeys(root, open);
  const said = useSaid(work, set);

  useEffect(() => () => void looks.close(), [looks]);
  useEffect(() => {
    loadLookLikes();
    root.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={t('Looking at photos')}
      tabIndex={-1}
      // The photos keep the keys whatever is pressed with the mouse.
      onMouseDown={(event) => event.preventDefault()}
      className="absolute inset-0 z-30 flex touch-manipulation flex-col bg-deep outline-none"
    >
      <Bar work={work} set={set} onOpen={open} />
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        <LookStage
          looks={looks}
          set={set}
          works={works}
          reads={(wantsFaces || !!found) && isHere}
        />
        {wantsFaces ? <LookFaces looks={looks} id={set.at} /> : null}
        {wantsInfo ? (
          <aside
            aria-label={t('Information')}
            // Its fields take the mouse, which the photos otherwise never let go of.
            onMouseDown={(event) => event.stopPropagation()}
            className="w-72 shrink-0 scrollbar-thin overflow-y-auto border-l border-border bg-background p-4 scrollbar-thumb-border scrollbar-track-transparent max-sm:max-h-[45%] max-sm:w-full max-sm:border-t max-sm:border-l-0"
          >
            {info(looked)}
          </aside>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col gap-1.5 px-3 pt-1 pb-3 max-sm:px-1.5">
        {wantsFaces || found ? <Why looks={looks} set={set} /> : null}
        <LookMarks work={work} />
        {set.ids.length > 1 ? <LookStrip set={set} works={works} /> : null}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}

/** Home's photos looked at large (S-41), over them while there is something to look at. */
export function PhotoLook({
  onOpen,
  info,
}: {
  onOpen: OpenPhotos;
  info: InfoOf;
}) {
  const set = useLook((s) => s.set);
  const all = useWorksStore((s) => s.works);
  const works = useMemo(
    () => new Map((all ?? []).map((work) => [work.id, work])),
    [all],
  );
  // One taken away meanwhile is looked at no more.
  useEffect(() => {
    if (set && all) changeLook((now) => without(now, (id) => works.has(id)));
  }, [set, all, works]);
  const work = set && works.get(set.at);
  if (!set || !work) return null;
  return (
    <Looking set={set} works={works} work={work} onOpen={onOpen} info={info} />
  );
}
