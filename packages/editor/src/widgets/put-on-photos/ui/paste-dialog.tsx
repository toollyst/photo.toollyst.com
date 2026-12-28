'use client';

import { PRESET_PARTS, type SyncPart } from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import { Label } from '@photo/ui/components/label';
import { Slider } from '@photo/ui/components/slider';
import { Spinner } from '@photo/ui/components/spinner';
import { Switch } from '@photo/ui/components/switch';
import { NumberInput } from '@photo/ui-fields';
import { useEffect, useId, useMemo, useState } from 'react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { DeletedRow, NameRow } from '../../../shared/ui/kept-rows';
import { Section } from '../../../shared/ui/split-dialog';
import { leftOf, ONE_PHOTOS, PART_NAMES } from '../lib/words';
import { closePut } from '../model/ask';
import { type Edits, editsOfPreset, useCopiedEdits } from '../model/edits';
import { type PasteHow, pasteMaking } from '../model/made';
import { lightOf } from '../model/paste';
import {
  loadPresets,
  removePreset,
  renamePreset,
  savePreset,
  usePresets,
} from '../model/presets';
import { runPaste } from '../model/run';
import { PutDialog, PutScreen, spread } from './frame';
import { Thumb } from './look-cell';
import { EditsRow, PresetRow } from './preset-row';
import { useLooks } from './use-looks';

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
  /** The preset whose name is asked for. */
  const [naming, setNaming] = useState<string>();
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
  const making = useMemo(
    () => (edits && how ? pasteMaking(edits, how) : null),
    [edits, how],
  );
  const small = useMemo(
    () =>
      presets?.map(({ name }) => ({
        id: name,
        making: async () => {
          const made = await editsOfPreset(name);
          return (
            made &&
            pasteMaking(made, { parts: made.parts, amount: 100, light: null })
          );
        },
      })) ?? null,
    [presets],
  );
  const { looks, pictures } = useLooks(shown, making, small);

  const left = edits && leftOf(edits, parts, t);
  const keeps = parts.some((part) =>
    (PRESET_PARTS as readonly SyncPart[]).includes(part),
  );
  const canPaste = !!edits && !!how && amount > 0 && (parts.length || evens);
  const isEmpty = !copied && presets?.length === 0;

  return (
    <PutScreen
      title={t('Paste edits')}
      shown={shown}
      count={ids.length}
      looks={looks}
      submit={{
        label:
          ids.length === 1
            ? t('Paste on 1 photo')
            : t('Paste on {count} photos', { count: ids.length }),
        run:
          edits && how && canPaste
            ? () => {
                closePut();
                void runPaste(edits, ids, how);
              }
            : null,
      }}
    >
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
              name={each.name}
              label={t('Preset name')}
              isNaming={naming === each.name}
              onNaming={(on) => setNaming(on ? each.name : undefined)}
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
            <DeletedRow
              name={gone.name}
              onUndo={() => {
                setGone(null);
                void gone.bring();
              }}
            />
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
          <Label className="font-normal whitespace-nowrap">{t('Amount')}</Label>
          <div className="flex items-center gap-3">
            <Slider
              aria-label={t('Amount')}
              min={0}
              max={200}
              value={[amount]}
              onValueChange={(value) => setAmount(Number([value].flat()[0]))}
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
            <Spinner className={cn('size-3.5', !measuring && 'invisible')} />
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
    </PutScreen>
  );
}

/**
 * Putting one photo's edits, or a preset, on many: which parts of them, how
 * far, and a few of the photos as they will be. It goes on after the dialog
 * closes, and is taken back whole.
 */
export const PasteDialog = () => (
  <PutDialog what="paste">{({ ids }) => <PasteScreen asked={ids} />}</PutDialog>
);
