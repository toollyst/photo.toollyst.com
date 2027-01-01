'use client';

import { inksOf, setColorSettings } from '@photo/doc';
import {
  forgetPress,
  type KeptPress,
  keptPresses,
  type Photo,
  pickFiles,
  setKeptPress,
  setPrinterProfile,
  useKeptPresses,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  type BlackGeneration,
  type Intent,
  MAX_TRAP,
  PAPERS,
  type PrintPaper,
  resolveColor,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@photo/ui/components/collapsible';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@photo/ui/components/select';
import { HelpTip, IconButton } from '@photo/ui-fields';
import { ChevronRightIcon, FolderOpenIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

import {
  DOTS,
  keepInPress,
  limitOf,
  usePrint,
} from '../../../shared/model/stage/print';
import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { SwitchLine } from '../../../shared/ui/switch-line';
import { BLACKS, INTENT_NAMES, PAPER_NAMES } from '../model/words';

type ColorChange = Parameters<typeof setColorSettings>[1];

function Pick<V extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly (readonly [V, string])[];
  value: V;
  onChange: (value: V) => void;
}) {
  const t = useT();
  const named = items.map(([id, name]) => ({ value: id, label: t(name) }));
  return (
    <Select
      items={named}
      value={value}
      onValueChange={(next) => next && onChange(next as V)}
    >
      <SelectTrigger
        aria-label={label}
        className="h-8! min-w-0 pointer-coarse:h-11!"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {named.map((each) => (
          <SelectItem key={each.value} value={each.value}>
            {each.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** What it is printed on: our three papers, the printers' own profiles kept, or another. */
function Printers({ photo }: { photo: Photo }) {
  const t = useT();
  const kept = useKeptPresses((s) => s.presses) ?? keptPresses();
  const { press, cmyk } = resolveOf(photo);
  const own = press && 'asset' in press ? press : null;
  // The photo's own, though it is kept no more (a project from elsewhere).
  const listed: KeptPress[] =
    own && !kept.some(({ asset }) => asset === own.asset)
      ? [...kept, own]
      : kept;
  const edit = (change: ColorChange) =>
    usePhotoStore
      .getState()
      .edit(photo.id, (now) => setColorSettings(now, change));
  const value = press ? (own?.asset ?? 'older') : cmyk.inks;
  return (
    <div className="grid grid-cols-1 gap-0.5">
      <RadioGroup
        aria-label={t('Printed on')}
        value={value}
        onValueChange={(next) => {
          const paper = PAPERS.find((each) => each === next);
          if (paper) {
            // Another paper is printed as that one is: its gain, its inks.
            edit({ press: null, cmyk: null });
            if (paper !== 'coated') edit({ cmyk: { inks: paper } });
            return;
          }
          const picked = listed.find(({ asset }) => asset === next);
          if (picked) void setKeptPress(photo.id, picked);
        }}
        className="gap-0.5"
      >
        {PAPERS.map((paper: PrintPaper) => (
          <Choice key={paper} value={paper} name={t(PAPER_NAMES[paper])} />
        ))}
        {listed.map(({ asset, name }) => (
          <Choice
            key={asset}
            value={asset}
            name={name}
            end={
              own?.asset === asset ? null : (
                <IconButton
                  label={t('Take {name} from the list', { name })}
                  icon={<XIcon className="size-4" />}
                  onClick={(event) => {
                    event.preventDefault();
                    forgetPress(asset);
                  }}
                  className="size-7 pointer-coarse:size-11"
                />
              )
            }
          />
        ))}
      </RadioGroup>
      <Button
        variant="ghost"
        size="sm"
        onClick={async () => {
          const [file] = await pickFiles({
            accept: '.icc,.icm',
            multiple: false,
          });
          if (file) await setPrinterProfile(photo.id, file);
        }}
        className="justify-start gap-2.5 px-2.5 font-normal pointer-coarse:h-11"
      >
        <FolderOpenIcon className="size-4" />
        {t('Open a printer profile (.icc)…')}
      </Button>
    </div>
  );
}

function Choice({
  value,
  name,
  end,
}: {
  value: string;
  name: string;
  end?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-8 items-center gap-1 rounded-lg pr-0.5 hover:bg-accent has-data-checked:bg-accent pointer-coarse:min-h-11">
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the radio inside is its control. */}
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2.5 py-1.5">
        <RadioGroupItem value={value} />
        <span className="min-w-0 text-(length:--text-ui) [overflow-wrap:anywhere]">
          {name}
        </span>
      </label>
      {end}
    </div>
  );
}

const resolveOf = (photo: Photo) => {
  const color = photo.layout?.color;
  return { ...resolveColor(color), press: color?.press ?? null };
};

/** The smallest dots the press holds, and the photo's whites and blacks kept to them by a press. */
function PressDots({ photo }: { photo: Photo }) {
  const t = useT();
  const [dots, setDots] = useState(DOTS);
  const field = (key: keyof typeof DOTS, name: string) => (
    <NamedLine name={name}>
      <SettledNumber
        label={name}
        mark="%"
        value={dots[key]}
        min={key === 'light' ? 0 : 50}
        max={key === 'light' ? 20 : 100}
        onChange={(next) => setDots({ ...dots, [key]: next })}
        className="w-20"
      />
    </NamedLine>
  );
  return (
    <>
      {field('light', t('Lightest dot'))}
      {field('dark', t('Darkest dot'))}
      <Button
        variant="secondary"
        size="sm"
        onClick={() => keepInPress(photo, dots)}
        className="my-1 pointer-coarse:h-11"
      >
        {t('Keep whites and blacks to them')}
      </Button>
    </>
  );
}

/**
 * What the photo is printed on and how its colors go there: the photo's own
 * settings, which its CMYK file follows too.
 */
export function PressSettings({ photo }: { photo: Photo }) {
  const t = useT();
  const color = resolveOf(photo);
  const { cmyk, press } = color;
  const limit = usePrint((s) => s.limit);
  const edit = (change: ColorChange) =>
    usePhotoStore
      .getState()
      .edit(photo.id, (now) => setColorSettings(now, change));
  const ink = (change: NonNullable<ColorChange['cmyk']>) =>
    edit({ cmyk: change });
  return (
    <div className="grid grid-cols-1 gap-3">
      <Printers photo={photo} />
      <div className="grid grid-cols-1 border-t pt-2">
        <SwitchLine
          name={t('Show the paper’s color')}
          hint={
            <HelpTip label={t('Show the paper’s color')}>
              {t(
                'White as the paper is, and black as light as its ink dries. It looks dull at first: the eye takes the paper for white in a moment.',
              )}
            </HelpTip>
          }
          checked={color.proof.paper}
          onChange={(paper) => edit({ proof: { paper: paper || null } })}
        />
      </div>
      <Collapsible className="grid grid-cols-1">
        <CollapsibleTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              className="group -mx-1 justify-start gap-1 px-1 pointer-coarse:h-11"
            />
          }
        >
          <ChevronRightIcon className="size-4 transition-transform group-data-panel-open:rotate-90 motion-reduce:transition-none" />
          {t('More')}
        </CollapsibleTrigger>
        <CollapsibleContent className="grid grid-cols-1">
          <NamedLine name={t('Colors it can’t print')}>
            <Pick<Intent>
              label={t('Colors it can’t print')}
              items={INTENT_NAMES}
              value={color.intent}
              onChange={(intent) => edit({ intent })}
            />
          </NamedLine>
          <SwitchLine
            name={t('Keep the detail in blacks')}
            checked={color.blackPoint}
            onChange={(blackPoint) => edit({ blackPoint })}
          />
          {press && 'model' in press && press.model === 'rgb' ? null : (
            <PressDots photo={photo} />
          )}
          <SwitchLine
            name={t('Overprint black')}
            hint={
              <HelpTip label={t('Overprint black')}>
                {t(
                  'Plain black (text, lines) is laid over what is under it, so no paper shows round it when the plates are a little off.',
                )}
              </HelpTip>
            }
            checked={photo.layout?.color?.overprintBlack === true}
            onChange={(on) => edit({ overprintBlack: on || null })}
          />
          {inksOf(photo).length ? (
            <NamedLine name={t('Overlap of spot colors')}>
              <SettledNumber
                label={t('Overlap of spot colors')}
                mark="mm"
                value={photo.layout?.color?.trap ?? 0}
                min={0}
                max={MAX_TRAP}
                step={0.05}
                onChange={(trap) => edit({ trap: trap || null })}
                className="w-24 [&>input]:pl-7.5"
              />
            </NamedLine>
          ) : null}
          <NamedLine name={t('Ink limit')}>
            <SettledNumber
              label={t('Ink limit')}
              mark="%"
              value={press ? limitOf(photo, limit) : cmyk.totalLimit}
              min={200}
              max={400}
              step={10}
              onChange={(next) =>
                press
                  ? usePrint.setState({ limit: Math.round(next) })
                  : ink({ totalLimit: Math.round(next) })
              }
              className="w-20"
            />
          </NamedLine>
          {press ? null : (
            <>
              <NamedLine name={t('Dot gain')}>
                <SettledNumber
                  label={t('Dot gain')}
                  mark="%"
                  value={cmyk.dotGain}
                  min={0}
                  max={40}
                  onChange={(next) => ink({ dotGain: Math.round(next) })}
                  className="w-20"
                />
              </NamedLine>
              <NamedLine name={t('Black ink')}>
                <Pick<BlackGeneration>
                  label={t('Black ink')}
                  items={BLACKS}
                  value={cmyk.blackGeneration}
                  onChange={(blackGeneration) => ink({ blackGeneration })}
                />
              </NamedLine>
              <SwitchLine
                name={t('Black in place of gray in colors')}
                checked={cmyk.separation === 'gcr'}
                onChange={(gcr) => ink({ separation: gcr ? 'gcr' : 'ucr' })}
              />
            </>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
