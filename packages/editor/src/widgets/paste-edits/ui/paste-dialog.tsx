'use client';

import { PRESET_PARTS, type SyncPart } from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Label } from '@photo/ui/components/label';
import { Slider } from '@photo/ui/components/slider';
import { Spinner } from '@photo/ui/components/spinner';
import { Switch } from '@photo/ui/components/switch';
import { NumberInput } from '@photo/ui-fields';
import { useEffect, useId, useMemo, useState } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { leftOf, ONE_PHOTOS, PART_NAMES } from '../lib/words';
import { closePaste, usePasteAsk } from '../model/ask';
import { type Edits, editsOfPreset, useCopiedEdits } from '../model/edits';
import type { PasteHow } from '../model/made';
import { lightOf } from '../model/paste';
import {
  loadPresets,
  removePreset,
  renamePreset,
  savePreset,
  usePresets,
} from '../model/presets';
import { runPaste } from '../model/run';
import { LookCell, Thumb } from './look-cell';
import { EditsRow, NameRow, PresetRow } from './preset-row';
import { useLooks } from './use-looks';

/** How many photos are shown with the edits on them. */
const SHOWN = 6;
/** As large as one is drawn. */
const BOX = { width: 720, height: 720 };

/** Up to `SHOWN` of the photos, from all along them. */
function spread(ids: readonly string[]): string[] {
  if (ids.length <= SHOWN) return [...ids];
  return Array.from(
    { length: SHOWN },
    (_, n) => ids[Math.round((n * (ids.length - 1)) / (SHOWN - 1))],
  );
}

function useName(id: string) {
  const open = usePhotoStore((s) => s.photos[id]?.name);
  const kept = useWorksStore(
    (s) => s.works?.find((work) => work.id === id)?.name,
  );
  return open ?? kept ?? '';
}

function Cell(props: Omit<Parameters<typeof LookCell>[0], 'name'>) {
  return <LookCell {...props} name={useName(props.id)} />;
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3
        id={id}
        className="m-0 text-xs font-medium whitespace-nowrap text-muted-foreground"
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

function PasteScreen({ asked }: { asked: readonly string[] }) {
  const t = useT();
  const id = useId();
  const copied = useCopiedEdits((s) => s.edits);
  const presets = usePresets((s) => s.presets);
  useEffect(() => void loadPresets(), []);

  /** What goes on them: the edits copied, or the preset by this name. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [preset, setPreset] = useState<Edits | null>(null);
  const edits = chosen === null ? copied : preset;
  /** The parts turned the other way than they come. */
  const [turned, setTurned] = useState<ReadonlySet<SyncPart>>(new Set());
  const [amount, setAmount] = useState(100);
  const [isEven, setIsEven] = useState(false);
  /** How bright the copied photo is, once it is measured. */
  const [light, setLight] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  /** The preset deleted last, and what brings it back. */
  const [gone, setGone] = useState<{
    name: string;
    bring: () => Promise<void>;
  } | null>(null);

  // With nothing copied the first preset is it.
  const first = presets?.[0]?.name;
  if (!copied && chosen === null && first) setChosen(first);
  useEffect(() => {
    if (chosen === null) return;
    let isOpen = true;
    void editsOfPreset(chosen)
      .catch(() => null)
      .then((made) => {
        if (isOpen) setPreset(made);
      });
    return () => {
      isOpen = false;
    };
  }, [chosen]);

  // Not on the very photo they were copied from, unless it is all there is.
  const own = edits?.photoId;
  const ids = useMemo(() => {
    const others = asked.filter((each) => each !== own);
    return others.length && others.length < asked.length ? others : asked;
  }, [asked, own]);
  const shown = useMemo(() => spread(ids), [ids]);

  const parts = useMemo(
    () =>
      (edits?.parts ?? []).filter(
        (part) =>
          (edits?.photoId === null || !ONE_PHOTOS.has(part)) !==
          turned.has(part),
      ),
    [edits, turned],
  );
  const canEven = !!edits?.photoId;
  const evens = isEven && canEven;
  useEffect(() => {
    if (!evens || !edits || light !== null) return;
    let isOpen = true;
    void lightOf(edits)
      .catch(() => null)
      .then((measured) => {
        if (!isOpen) return;
        if (measured === null) setIsEven(false);
        else setLight(measured);
      });
    return () => {
      isOpen = false;
    };
  }, [evens, edits, light]);
  const measuring = evens && light === null;
  const how = useMemo<PasteHow | null>(
    () => (measuring ? null : { parts, amount, light: evens ? light : null }),
    [measuring, parts, amount, evens, light],
  );
  const { looks, pictures } = useLooks(shown, BOX, edits, how, presets);

  const left = edits && leftOf(edits, parts, t);
  const keeps = parts.some((part) =>
    (PRESET_PARTS as readonly SyncPart[]).includes(part),
  );
  const canPaste = !!edits && !!how && amount > 0 && (parts.length || evens);
  const isEmpty = !copied && presets?.length === 0;

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!edits || !how || !canPaste) return;
        closePaste();
        void runPaste(edits, ids, how);
      }}
    >
      <div className="flex min-w-0 flex-col gap-1 px-5 pt-5 pr-14 pb-3">
        <DialogTitle className="text-(length:--text-title) font-medium whitespace-nowrap">
          {t('Paste edits')}
        </DialogTitle>
        <DialogDescription className="m-0 text-xs [overflow-wrap:anywhere]">
          {shown.length < ids.length
            ? t(
                '{shown} of the {count} photos, as they will be. Hold one to see it before.',
                { shown: shown.length, count: ids.length },
              )
            : t('The photos as they will be. Hold one to see it before.')}
        </DialogDescription>
      </div>
      <div className="flex min-h-0 flex-1 max-sm:flex-col">
        <div
          className={cn(
            'grid min-h-0 min-w-0 flex-1 gap-2 px-5 pb-5',
            shown.length > 4
              ? 'grid-cols-3 grid-rows-2'
              : shown.length > 2
                ? 'grid-cols-2 grid-rows-2'
                : shown.length === 2
                  ? 'grid-cols-2'
                  : 'grid-cols-1',
            // A row under a thumb, which goes along.
            'max-sm:flex max-sm:h-[34dvh] max-sm:flex-none max-sm:snap-x max-sm:overflow-x-auto max-sm:pb-3 max-sm:scrollbar-none',
          )}
        >
          {shown.map((each) => (
            <Cell
              key={each}
              id={each}
              look={looks.get(each)}
              className={
                shown.length > 1
                  ? 'max-sm:w-[78%] max-sm:shrink-0 max-sm:snap-center'
                  : 'max-sm:w-full'
              }
            />
          ))}
        </div>
        <div className="flex w-76 shrink-0 scrollbar-thin flex-col gap-5 overflow-y-auto border-l border-border p-5 scrollbar-thumb-border scrollbar-track-transparent max-sm:min-h-0 max-sm:w-full max-sm:flex-1 max-sm:border-t max-sm:border-l-0 max-sm:py-4">
          {isEmpty ? (
            <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {t(
                'Nothing to paste yet. Choose Copy edits on a photo you have edited, then paste them here.',
              )}
            </p>
          ) : null}
          <Section title={t('From')}>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {copied ? (
                <EditsRow
                  name={copied.name}
                  hint={t('Copied edits')}
                  picture={
                    copied.photoId && (
                      <Thumb id={copied.photoId} className="object-cover" />
                    )
                  }
                  isOn={chosen === null}
                  onPick={() => setChosen(null)}
                />
              ) : null}
              {(presets ?? []).map((each) => (
                <PresetRow
                  key={each.name}
                  preset={each}
                  picture={pictures.get(each.name)}
                  isOn={chosen === each.name}
                  onPick={() => setChosen(each.name)}
                  onRename={async (next) => {
                    const refused = await renamePreset(each.name, next);
                    if (!refused && chosen === each.name) setChosen(next);
                    return refused;
                  }}
                  onRemove={async () => {
                    const { name } = each;
                    const bring = await removePreset(name);
                    if (!bring) return;
                    if (chosen === name) setChosen(null);
                    setGone({ name, bring });
                  }}
                />
              ))}
              {gone ? (
                <li className="flex min-h-11 items-center gap-2 pl-1.5">
                  <span
                    role="status"
                    className="min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                  >
                    {t('{name} is deleted', { name: gone.name })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setGone(null);
                      void gone.bring();
                    }}
                    className="pointer-coarse:h-11"
                  >
                    {t('Undo')}
                  </Button>
                </li>
              ) : null}
            </ul>
            {saving && edits ? (
              <NameRow
                label={t('Preset name')}
                onCancel={() => setSaving(false)}
                onName={async (name) => {
                  const refused = await savePreset(name, edits, { parts });
                  if (!refused) setSaving(false);
                  return refused;
                }}
              />
            ) : chosen === null && copied ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!keeps}
                onClick={() => setSaving(true)}
                className="self-start pointer-coarse:h-11"
              >
                {t('Keep as a preset…')}
              </Button>
            ) : null}
          </Section>
          {edits?.parts.length ? (
            <Section title={t('What goes')}>
              <div className="flex flex-col">
                {edits.parts.map((part) => (
                  <div
                    key={part}
                    className="flex h-8 items-center gap-2.5 pointer-coarse:h-11"
                  >
                    <Checkbox
                      id={`${id}-${part}`}
                      checked={parts.includes(part)}
                      onCheckedChange={() =>
                        setTurned((now) => {
                          const next = new Set(now);
                          if (!next.delete(part)) next.add(part);
                          return next;
                        })
                      }
                    />
                    <Label
                      htmlFor={`${id}-${part}`}
                      className="flex h-full flex-1 items-center font-normal whitespace-nowrap"
                    >
                      {t(PART_NAMES[part])}
                    </Label>
                  </div>
                ))}
              </div>
              {left ? (
                <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {left}
                </p>
              ) : null}
            </Section>
          ) : null}
          {edits ? (
            <div className="flex flex-col gap-2">
              <Label className="font-normal whitespace-nowrap">
                {t('Amount')}
              </Label>
              <div className="flex items-center gap-3">
                <Slider
                  aria-label={t('Amount')}
                  min={0}
                  max={200}
                  value={[amount]}
                  onValueChange={(value) =>
                    setAmount(Number([value].flat()[0]))
                  }
                />
                <NumberInput
                  label={t('Amount')}
                  value={amount}
                  min={0}
                  max={200}
                  unit="%"
                  onChange={setAmount}
                />
              </div>
            </div>
          ) : null}
          {canEven ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 pointer-coarse:min-h-11">
                <Label
                  htmlFor={`${id}-even`}
                  className="flex-1 font-normal whitespace-nowrap"
                >
                  {t('Same brightness in each photo')}
                </Label>
                {/* Its place is kept. */}
                <Spinner
                  className={cn('size-3.5', !measuring && 'invisible')}
                />
                <Switch
                  id={`${id}-even`}
                  checked={isEven}
                  onCheckedChange={setIsEven}
                />
              </div>
              <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {t(
                  'Each photo’s exposure is set by how bright it comes out, not by the same number.',
                )}
              </p>
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3.5">
        <Button
          type="button"
          variant="ghost"
          onClick={closePaste}
          className="pointer-coarse:h-11"
        >
          {t('Cancel')}
        </Button>
        <Button
          type="submit"
          disabled={!canPaste}
          className="tabular-nums pointer-coarse:h-11"
        >
          {ids.length === 1
            ? t('Paste on 1 photo')
            : t('Paste on {count} photos', { count: ids.length })}
        </Button>
      </div>
    </form>
  );
}

/**
 * Putting one photo's edits, or a preset, on many: which parts of them, how
 * far, and a few of the photos as they will be. It goes on after the dialog
 * closes, and is taken back whole.
 */
export function PasteDialog() {
  const ids = usePasteAsk((s) => s.ids);
  return (
    <Dialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) closePaste();
      }}
    >
      <DialogContent className="flex h-[min(88dvh,820px)] flex-col gap-0 overflow-hidden rounded-3xl p-0 font-studio max-sm:h-dvh max-sm:max-w-full max-sm:rounded-none sm:max-w-[min(1120px,calc(100%-3rem))]">
        {ids ? <PasteScreen asked={ids} /> : null}
      </DialogContent>
    </Dialog>
  );
}
