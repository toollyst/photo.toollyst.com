'use client';

import {
  closeImport,
  cn,
  developPresets,
  duplicateFinder,
  Looker,
  loadWorks,
  runImport,
  turnRecent,
  useImportAsk,
  useIsPhone,
  useT,
  worksKept,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Input } from '@photo/ui/components/input';
import { Label } from '@photo/ui/components/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { Slider } from '@photo/ui/components/slider';
import { Switch } from '@photo/ui/components/switch';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { PhotoGrid } from '../../../shared/ui/photo-grid';
import { type Candidate, CandidateCell } from './candidate-cell';

/** As the photos' own small pictures are made: one look does for both. */
const LOOK = { width: 560, height: 1120 };
const HEIGHT = 148;
const PHONE_HEIGHT = 104;
const NONE = 'none';

const keyOf = (candidate: Candidate) => candidate.key;
/** Every one the same: nothing moves as their pictures come. */
const aspectOf = () => 1.2;

const folderOf = (file: File) =>
  file.webkitRelativePath.split('/').slice(0, -1);

/** The files as they may come in, those a work refers to already told apart. */
function useCandidates(files: readonly File[]) {
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  useEffect(() => {
    let isOpen = true;
    void loadWorks().then((works) => {
      if (!isOpen) return;
      const known = duplicateFinder(works.map((work) => work.source));
      setCandidates(
        files.map((file, index) => {
          const isHere = known.has(file);
          // The same file twice in a folder comes in once.
          known.add(file);
          return { key: String(index), file, isHere };
        }),
      );
    });
    return () => {
      isOpen = false;
    };
  }, [files]);
  return candidates;
}

/** The presets kept here, by name. */
function usePresets() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    void developPresets().then(
      (presets) => setNames(presets.map(({ name }) => name)),
      () => {},
    );
  }, []);
  return names;
}

function ImportScreen({ files }: { files: readonly File[] }) {
  const t = useT();
  const id = useId();
  const isPhone = useIsPhone();
  const [looker] = useState(() => new Looker(LOOK));
  const all = useCandidates(files);
  const presets = usePresets();
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [isKept, setIsKept] = useState(worksKept);
  const [subfolders, setSubfolders] = useState(true);
  /** Those pressed: the other way than they come. */
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [preset, setPreset] = useState(NONE);
  const [amount, setAmount] = useState(100);
  const [keywords, setKeywords] = useState('');
  const last = useRef<string | null>(null);

  const hasSubfolders = useMemo(
    () => files.some((file) => folderOf(file).length > 1),
    [files],
  );
  const shown = useMemo(
    () =>
      (all ?? []).filter(
        ({ file }) => subfolders || folderOf(file).length <= 1,
      ),
    [all, subfolders],
  );
  const chosen = shown.filter(({ key, isHere }) => isHere === turned.has(key));
  const here = shown.filter(({ isHere }) => isHere).length;

  const press = useCallback(
    (key: string, range: boolean) => {
      const from = range
        ? shown.findIndex((each) => each.key === last.current)
        : -1;
      const to = shown.findIndex((each) => each.key === key);
      last.current = key;
      setTurned((now) => {
        const next = new Set(now);
        const isIn = ({ key, isHere }: Candidate) => isHere === next.has(key);
        // A range goes the way the one pressed does.
        const want = !isIn(shown[to]);
        const run =
          from < 0
            ? [shown[to]]
            : shown.slice(Math.min(from, to), Math.max(from, to) + 1);
        for (const each of run) {
          if (isIn(each) === want) continue;
          if (!next.delete(each.key)) next.add(each.key);
        }
        return next;
      });
    },
    [shown],
  );
  const setAll = (want: boolean) =>
    setTurned(
      new Set(
        shown.filter(({ isHere }) => isHere === want).map(({ key }) => key),
      ),
    );

  const cell = useCallback(
    (candidate: Candidate) => (
      <CandidateCell
        candidate={candidate}
        looker={looker}
        isIn={candidate.isHere === turned.has(candidate.key)}
        onPress={press}
      />
    ),
    [looker, turned, press],
  );

  const bringIn = async () => {
    if (!isKept) {
      if (await turnRecent(true)) setIsKept(true);
      return;
    }
    const words = keywords
      .split(/[,\n]/)
      .map((word) => word.trim())
      .filter(Boolean);
    closeImport();
    void runImport(
      chosen.map(({ file }) => file),
      {
        // Those here already were asked for one by one.
        duplicates: true,
        look: (file) => looker.look(file),
        ...(preset !== NONE ? { preset, amount } : {}),
        ...(words.length ? { info: { addKeywords: words } } : {}),
      },
    );
  };

  const folder = files.map((file) => folderOf(file)[0]).find(Boolean);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-w-0 flex-col gap-1 px-5 pt-5 pr-14 pb-3">
        <DialogTitle className="text-(length:--text-title) font-medium whitespace-nowrap">
          {t('Import photos')}
        </DialogTitle>
        <DialogDescription className="m-0 text-xs [overflow-wrap:anywhere]">
          {folder
            ? t(
                'From {folder}. Your files stay where they are; nothing is copied.',
                { folder },
              )
            : t('Your files stay where they are; nothing is copied.')}
        </DialogDescription>
      </div>
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex h-10 shrink-0 items-center gap-1 px-5 pointer-coarse:h-12">
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {all
                ? t('{chosen} of {total} selected', {
                    chosen: chosen.length,
                    total: shown.length,
                  })
                : ''}
            </span>
            <span className="flex-1" />
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setAll(true)}
              className="pointer-coarse:h-11"
            >
              {t('All')}
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setAll(false)}
              className="pointer-coarse:h-11"
            >
              {t('None')}
            </Button>
          </div>
          <div
            ref={setScroller}
            className="min-h-0 flex-1 scrollbar-thin overflow-y-auto px-5 pb-5 scrollbar-thumb-border scrollbar-track-transparent"
          >
            <PhotoGrid
              items={shown}
              keyOf={keyOf}
              aspectOf={aspectOf}
              height={isPhone ? PHONE_HEIGHT : HEIGHT}
              scroller={scroller}
              label={t('Photos to import')}
            >
              {cell}
            </PhotoGrid>
          </div>
        </div>
        <div className="flex w-64 shrink-0 scrollbar-thin flex-col gap-5 overflow-y-auto border-l border-border p-5 scrollbar-thumb-border scrollbar-track-transparent max-sm:max-h-[40%] max-sm:w-full max-sm:border-t max-sm:border-l-0 max-sm:py-4">
          {hasSubfolders ? (
            <div className="flex items-center gap-2">
              <Label
                htmlFor={`${id}-subfolders`}
                className="flex-1 font-normal whitespace-nowrap"
              >
                {t('Subfolders too')}
              </Label>
              <Switch
                id={`${id}-subfolders`}
                checked={subfolders}
                onCheckedChange={setSubfolders}
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <Label
              htmlFor={`${id}-preset`}
              className="font-normal whitespace-nowrap"
            >
              {t('Preset')}
            </Label>
            <Select
              value={preset}
              onValueChange={(value) => setPreset(String(value))}
              disabled={!presets.length}
            >
              <SelectTrigger
                id={`${id}-preset`}
                className="w-full pointer-coarse:h-11!"
              >
                <SelectValue>
                  {(value: string) =>
                    value === NONE
                      ? presets.length
                        ? t('None')
                        : t('No presets yet')
                      : value
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t('None')}</SelectItem>
                {presets.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div
              className={cn(
                'flex items-center gap-3 pt-1',
                preset === NONE && 'invisible max-sm:hidden',
              )}
            >
              <Slider
                aria-label={t('Amount')}
                min={0}
                max={200}
                value={[amount]}
                onValueChange={(value) => setAmount(Number([value].flat()[0]))}
              />
              <span className="w-[4ch] text-right text-xs tabular-nums">
                {amount}
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label
              htmlFor={`${id}-keywords`}
              className="font-normal whitespace-nowrap"
            >
              {t('Keywords')}
            </Label>
            <Input
              id={`${id}-keywords`}
              value={keywords}
              placeholder={t('trip, paris')}
              onChange={(event) => setKeywords(event.target.value)}
              className="pointer-coarse:h-11"
            />
          </div>
          {here ? (
            <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {here === 1
                ? t(
                    '1 is here already, so it is left out. Press it to bring it in again.',
                  )
                : t(
                    '{count} are here already, so they are left out. Press one to bring it in again.',
                    { count: here },
                  )}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3.5">
        {isKept ? null : (
          <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {t('Photos come into Recent, which is off.')}
          </p>
        )}
        <Button
          variant="ghost"
          onClick={closeImport}
          className="pointer-coarse:h-11"
        >
          {t('Cancel')}
        </Button>
        <Button
          disabled={isKept && !chosen.length}
          onClick={() => void bringIn()}
          className="tabular-nums pointer-coarse:h-11"
        >
          {!isKept
            ? t('Turn on Recent')
            : chosen.length === 1
              ? t('Import 1 photo')
              : t('Import {count} photos', { count: chosen.length })}
        </Button>
      </div>
    </div>
  );
}

/**
 * Bringing photos in: every one found shown, to take some out before they
 * are here, with the preset and the keywords they get. The import goes on
 * after it closes; nothing of the person's is copied.
 */
export function ImportDialog() {
  const files = useImportAsk((s) => s.files);
  return (
    <Dialog
      open={files !== null}
      onOpenChange={(open) => {
        if (!open) closeImport();
      }}
    >
      <DialogContent className="flex h-[min(88dvh,820px)] flex-col gap-0 overflow-hidden rounded-3xl p-0 font-studio max-sm:h-dvh max-sm:max-w-full max-sm:rounded-none sm:max-w-[min(1120px,calc(100%-3rem))]">
        {files ? <ImportScreen files={files} /> : null}
      </DialogContent>
    </Dialog>
  );
}
