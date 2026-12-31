'use client';

import {
  cn,
  layerFrame,
  msg,
  type Photo,
  takeTool,
  useFinding,
  useT,
} from '@photo/editor';
import { eyesShut } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip, IconButton } from '@photo/ui-fields';
import { ChevronDownIcon, EyeOffIcon, RotateCcwIcon } from 'lucide-react';
import { useId, useRef } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import { ToolMenu, ToolSwitch } from '../../../shared/ui/tool-switch';
import {
  letGo,
  lookFor,
  moveTo,
  type PeopleKind,
  type PeopleSettings,
  type Picked,
  pick,
  put,
  type Someone,
  THING,
  tellApart,
  usePeople,
} from '../model/people';
import {
  FACE_PARTS,
  keyOf,
  keysShown,
  lineOf,
  type PartId,
  type Side,
  usePart,
  WORDS,
  withSide,
} from '../model/people-parts';
import { BODIES, FACES, LIQUIFY } from '../model/settings';
import { OpenEyes } from './open-eyes';
import { RESHAPING, RowMore, TakeAllBack, usePhotoOf } from './parts';

const TOOL: Readonly<Record<PeopleKind, string>> = {
  face: FACES,
  body: BODIES,
};

const ABOUT: Readonly<Record<PeopleKind, readonly string[]>> = {
  face: [
    msg(
      'Drag the points on the face, or set it here. Up to about 30 looks natural.',
    ),
    msg('Only this person moves: what is behind them stays as it is.'),
  ],
  body: [
    msg(
      'Drag the points on the body, or set it here. Up to about 30 looks natural.',
    ),
    msg('Only this person moves; longer legs stretch what is beside them too.'),
  ],
};

export function FaceOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Options photo={photo} kind="face" /> : null;
}

export function BodyOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Options photo={photo} kind="body" /> : null;
}

function Options({ photo, kind }: { photo: Photo; kind: PeopleKind }) {
  const t = useT();
  const { seen, found, picked } = usePeople(photo, kind);
  const part = usePart((s) => s.part);
  const side = useSide(picked);
  return (
    <div className="grid grid-cols-1 gap-3" data-people-options={kind}>
      <ToolSwitch photoId={photo.id} tool={TOOL[kind]} {...RESHAPING} />
      <div className="flex min-w-0 items-center gap-1.5">
        <Who photo={photo} kind={kind} found={found} picked={picked} />
        <HelpTip label={t('How it works')}>
          {ABOUT[kind].map((each) => (
            <p key={each} className="m-0">
              {t(each)}
            </p>
          ))}
        </HelpTip>
      </div>
      <ThingCard photoId={photo.id} things={[THING[kind]]} />
      {seen && !found.length ? <NoOne photo={photo} kind={kind} /> : null}
      {found.length ? (
        <>
          {kind === 'face' ? <Parts /> : null}
          {kind === 'face' && part === 'eyes' ? (
            <>
              <Eyes photo={photo} picked={picked} />
              {picked ? (
                <OpenEyes
                  key={picked.index}
                  photo={photo}
                  face={picked.someone}
                  side={side}
                />
              ) : null}
            </>
          ) : null}
          <div className="grid grid-cols-1">
            {keysShown(kind, part).map((key) => (
              <Setting
                key={key}
                photo={photo}
                kind={kind}
                name={key}
                picked={picked}
              />
            ))}
          </div>
          <Behind photo={photo} kind={kind} picked={picked} />
          <TakeAllBack
            photoId={photo.id}
            stepId={picked?.step?.id ?? null}
            label={kind === 'face' ? 'Take back face' : 'Take back body'}
          />
        </>
      ) : null}
    </div>
  );
}

/** Whom it is about: of several, one is picked here too. */
function Who({
  photo,
  kind,
  found,
  picked,
}: {
  photo: Photo;
  kind: PeopleKind;
  found: readonly Someone[];
  picked: Picked | null;
}) {
  const t = useT();
  const looking = useFinding(
    ({ now }) => now?.photoId === photo.id && now.thing === THING[kind],
  );
  const { one, which, numbered } = WORDS[kind];
  const frame = layerFrame(photo);
  const shut = found.map(
    ({ points }) => kind === 'face' && eyesShut(points, frame).length > 0,
  );
  const count = found.length;
  if (count > 1) {
    return (
      <fieldset
        aria-label={t(which)}
        className="m-0 flex min-w-0 flex-1 flex-wrap gap-1 border-0 p-0"
      >
        {Array.from({ length: count }, (_, index) => (
          <BarChip
            // biome-ignore lint/suspicious/noArrayIndexKey: they are told by where they stand
            key={index}
            data-pick-person={index}
            pressed={picked?.index === index}
            onClick={() => pick(photo.id, kind, index)}
            className="px-2"
          >
            {t(numbered, { number: index + 1 })}
            {shut[index] ? (
              <EyeOffIcon aria-label={t('Eyes closed')} className="size-3.5" />
            ) : null}
          </BarChip>
        ))}
      </fieldset>
    );
  }
  return (
    <span className="min-w-0 flex-1 text-xs whitespace-nowrap text-muted-foreground">
      {count ? t(one) : looking ? t('Looking…') : ''}
    </span>
  );
}

function NoOne({ photo, kind }: { photo: Photo; kind: PeopleKind }) {
  const t = useT();
  return (
    <div
      data-no-one
      className="grid grid-cols-1 gap-2 rounded-lg bg-foreground/5 p-2.5 text-xs"
    >
      <p className="m-0 [overflow-wrap:anywhere]">
        {kind === 'face'
          ? t(
              'No face was found. One turned far away, covered or very small isn’t seen.',
            )
          : t('No body was found.')}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <BarChip data-look-again onClick={() => lookFor(photo.id, kind)}>
          {t('Find again')}
        </BarChip>
        <BarChip onClick={() => takeTool(photo.id, LIQUIFY)}>
          {t('Liquify')}
        </BarChip>
      </div>
    </div>
  );
}

/** What of the face its lines are of. */
function Parts() {
  const t = useT();
  const part = usePart((s) => s.part);
  return (
    <fieldset
      aria-label={t('Part of the face')}
      className="m-0 flex min-w-0 gap-0.5 border-0 p-0"
    >
      {FACE_PARTS.map((each) => (
        <BarChip
          key={each.part}
          data-face-part={each.part}
          pressed={each.part === part}
          onClick={() => usePart.setState({ part: each.part })}
          className="min-w-0 flex-auto px-1.5"
        >
          {t(each.name)}
        </BarChip>
      ))}
    </fieldset>
  );
}

const SIDES: { side: Side; name: string }[] = [
  { side: 'both', name: msg('Both') },
  { side: 'left', name: msg('Left') },
  { side: 'right', name: msg('Right') },
];

/** Which eye it is about: set each by itself, it is about one of them. */
function useSide(picked: Picked | null): Side {
  const side = usePart((s) => s.side);
  return picked?.settings.eyesApart === true && side === 'both' ? 'left' : side;
}

/** Both eyes, or one of them by itself. */
function Eyes({ photo, picked }: { photo: Photo; picked: Picked | null }) {
  const t = useT();
  const apart = picked?.settings.eyesApart === true;
  const now = useSide(picked);
  return (
    <fieldset
      aria-label={t('Which eye')}
      className="m-0 flex min-w-0 gap-1 border-0 p-0"
    >
      {SIDES.map((each) => (
        <BarChip
          key={each.side}
          data-eye={each.side}
          pressed={each.side === now}
          onClick={() => {
            usePart.setState({ side: each.side });
            if (each.side === 'both' && apart) {
              put(photo.id, 'face', { eyesApart: false });
            }
          }}
          className="min-w-0 flex-1 px-1.5"
        >
          {t(each.name)}
        </BarChip>
      ))}
    </fieldset>
  );
}

/** One setting of whom is picked: dragged, typed, put back; its name held shows them without it. */
function Setting({
  photo,
  kind,
  name,
  picked,
}: {
  photo: Photo;
  kind: PeopleKind;
  name: string;
  picked: Picked | null;
}) {
  const t = useT();
  const id = useId();
  const apart = picked?.settings.eyesApart === true;
  const eye = useSide(picked);
  const key = apart ? keyOf(name, eye) : name;
  const held = useRef(false);
  const { least, most, start, ...line } = lineOf(kind, name);
  const label = t(line.name);
  const value = Number(
    (picked?.settings as Record<string, unknown> | undefined)?.[key] ?? start,
  );
  const span = Math.max(Math.abs(least), Math.abs(most));
  const both = least < 0;
  const skin = kind === 'face' && (name === 'skin' || name === 'texture');
  const off = !picked?.ready && !skin;
  const change = (next: number) =>
    withSide({ [keyOf(name, eye)]: next } as PeopleSettings, eye);
  const reset = both || name === 'texture' ? value !== start : value > 0;
  return (
    <div data-setting={name} className="flex min-w-0 items-center">
      <ValueLine
        id={id}
        name={label}
        value={value}
        least={least}
        most={most}
        both={both}
        disabled={!picked || off}
        toSlider={(v) => v / span}
        fromSlider={(at) => Math.round(at * span)}
        onPress={(down) => {
          held.current = down;
          if (!down) letGo();
        }}
        onChange={(next) => {
          // The skin is drawn by the photo itself; what moves, on the stage while it does.
          if (!skin && held.current) moveTo(photo.id, kind, change(next));
          else {
            put(photo.id, kind, change(next), {
              key: `people:${kind}:${key}`,
              live: skin,
            });
          }
        }}
        className="min-w-0 flex-1"
      />
      <IconButton
        label={t('Reset {name}', { name: label })}
        onClick={() => put(photo.id, kind, change(start))}
        icon={<RotateCcwIcon className="size-3.5" />}
        className={cn(
          'size-6 shrink-0 text-muted-foreground pointer-coarse:size-11',
          !reset && 'invisible',
        )}
      />
    </div>
  );
}

/** Whether what is behind them stays. */
function Behind({
  photo,
  kind,
  picked,
}: {
  photo: Photo;
  kind: PeopleKind;
  picked: Picked | null;
}) {
  const t = useT();
  const id = useId();
  const on = picked?.settings.background !== false;
  const alone = !!picked?.ready && on && !picked.person;
  return (
    <div className="grid grid-cols-1 gap-1">
      <div className="flex min-h-9 items-center justify-between gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={id}
          className="text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Keep the background')}
        </label>
        <Switch
          id={id}
          data-keep-background
          checked={on}
          disabled={!picked}
          onCheckedChange={(next) => {
            put(photo.id, kind, { background: next });
            if (next) tellApart(photo.id, kind);
          }}
        />
      </div>
      {alone ? (
        <p
          data-not-apart
          className="m-0 text-2xs text-muted-foreground [overflow-wrap:anywhere]"
        >
          {t(
            'They couldn’t be told apart from the background here: what is beside them moves too.',
          )}
        </p>
      ) : null}
    </div>
  );
}

/** The same in a phone's row. */
export function FaceRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Row photo={photo} kind="face" /> : null;
}

export function BodyRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  return photo ? <Row photo={photo} kind="body" /> : null;
}

/** A phone's menu: what it is on now, and the others. */
function Menu({
  label,
  now,
  all,
  onPick,
  ...props
}: {
  label: string;
  now: string;
  all: readonly { value: string; name: string }[];
  onPick: (value: string) => void;
} & Record<`data-${string}`, string>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarChip
            {...props}
            aria-label={label}
            className="h-11 shrink-0 gap-1 px-2"
          />
        }
      >
        {all.find(({ value }) => value === now)?.name ?? label}
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuRadioGroup value={now} onValueChange={onPick}>
          {all.map(({ value, name }) => (
            <DropdownMenuRadioItem
              key={value}
              value={value}
              closeOnClick
              className="pointer-coarse:min-h-11"
            >
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Row({ photo, kind }: { photo: Photo; kind: PeopleKind }) {
  const t = useT();
  const { found, picked } = usePeople(photo, kind);
  const part = usePart((s) => s.part);
  const { which, numbered } = WORDS[kind];
  return (
    <>
      <ToolMenu photoId={photo.id} tool={TOOL[kind]} {...RESHAPING} />
      {found.length > 1 ? (
        <Menu
          data-people-menu=""
          label={t(which)}
          now={`${picked?.index ?? ''}`}
          all={found.map((_, index) => ({
            value: `${index}`,
            name: t(numbered, { number: index + 1 }),
          }))}
          onPick={(next) => pick(photo.id, kind, Number(next))}
        />
      ) : null}
      {kind === 'face' && found.length ? (
        <Menu
          data-part-menu=""
          label={t('Part of the face')}
          now={part}
          all={FACE_PARTS.map((each) => ({
            value: each.part,
            name: t(each.name),
          }))}
          onPick={(next) => usePart.setState({ part: next as PartId })}
        />
      ) : null}
    </>
  );
}

export const PeopleMore = ({ photoId }: { photoId: string }) => (
  <RowMore photoId={photoId} />
);
