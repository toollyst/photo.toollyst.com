'use client';

import { type AutoPart, autoHeld, type Feature } from '@photo/doc';
import {
  cn,
  type FeatureId,
  isRawPhoto,
  type Photo,
  pickPicture,
  pressFeature,
  type Thing,
  type Translate,
  takeTool,
  toolCommand,
  useFeatures,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { WandSparklesIcon } from 'lucide-react';
import { type ComponentProps, Fragment, type ReactNode, useState } from 'react';

import { openSheet } from '../../../features/data-sheet';
import { startPattern } from '../../../features/patterns';
import {
  type FeatureForm,
  featureFormOf,
} from '../../../shared/lib/feature-forms';
import { toolsInOrder } from '../../../shared/lib/tool-order';
import {
  type FeatureGroup,
  featureGroups,
} from '../../../shared/model/feature-list';
import { triedHeld } from '../../../shared/model/held';
import { type Target, useTarget } from '../../../shared/model/looking';
import {
  closeView,
  leaveViews,
  openView,
} from '../../../shared/model/opened-view';
import { ThingCard } from '../../../shared/ui/thing-card';

/** Of the photo itself, before its values: not a second time under them. */
const BEFORE = ['auto-settings'] as const;

/** What a press finds in the photo: it says under itself what it needs, and one looked for after another takes its place. */
const FOUND: Partial<Record<string, Thing>> = {
  'select-subject': 'subject',
  'select-sky': 'sky',
};

/** Runs features one at a time: a press while one runs does nothing. */
function usePress(photoId: string) {
  const [running, setRunning] = useState<string | null>(null);
  const others = usePhotoStore((s) => s.tabs).filter((id) => id !== photoId);
  /** `parts`: what of Auto; all of it when left out. */
  const press = async (id: FeatureId, parts?: readonly AutoPart[]) => {
    if (running) return;
    const form = featureFormOf(id);
    if (form) return openView(photoId, id);
    if (id === 'data-sets') return openSheet(photoId);
    if (FOUND[id]) return void pressFeature(photoId, id);
    if (id === 'replace-contents') {
      const file = await pickPicture();
      if (file) await pressFeature(photoId, id, { file });
      return;
    }
    setRunning(id);
    // It opens where it repeats, and says so itself.
    if (id === 'make-pattern') {
      await startPattern(photoId);
      return setRunning(null);
    }
    // Kept, it is seen among the others, to be named.
    if (id === 'save-selection') {
      if (await pressFeature(photoId, id))
        openView(photoId, 'saved-selections');
      return setRunning(null);
    }
    await (id === 'match-exposure'
      ? pressFeature(photoId, id, { to: others })
      : id === 'auto-settings'
        ? pressFeature(photoId, id, parts && { parts: [...parts] })
        : pressFeature(photoId, id));
    setRunning(null);
  };
  return { running, press, others: others.length };
}

/** What its button says: how many photos change, where that isn’t this one alone. */
const saidOf = ({ id, name }: Feature, others: number, t: Translate) =>
  id === 'match-exposure'
    ? others === 1
      ? t('Match the other photo’s exposure')
      : t('Match exposure on {count} photos', { count: others })
    : t(name);

/** A group of rows under its name. */
function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    // Named by its heading, not a landmark: the editor has one of these names.
    <fieldset className="m-0 grid min-w-0 grid-cols-1 border-0 p-0">
      <legend className="contents">
        <h3 className="flex h-9 items-end pb-1.5 text-xs font-medium whitespace-nowrap">
          {name}
        </h3>
      </legend>
      {children}
    </fieldset>
  );
}

const ROW =
  '-mx-2 h-auto min-h-8 rounded-md px-2 py-1.5 text-left text-(length:--text-ui) font-normal pointer-coarse:min-h-11';

/** Every tool there is, in the order of their tiles; pressed, it is in hand. */
function Tools({ photoId }: { photoId: string }) {
  const t = useT();
  const keyOf = useKeyLabels();
  return (
    <Group name={t('Tools')}>
      {toolsInOrder().map((tool) => {
        if (tool.kind === 'held' && tool.fits?.(photoId) === false) return null;
        const Icon = tool.icon;
        const shortcut = keyOf(toolCommand(tool.id));
        return (
          <Button
            key={tool.id}
            variant="ghost"
            data-tool={tool.id}
            onClick={() => {
              leaveViews();
              takeTool(photoId, tool.id);
            }}
            className={cn(
              ROW,
              'justify-start gap-2',
              tool.kind === 'held' && tool.mouseOnly && 'pointer-coarse:hidden',
            )}
          >
            <Icon className="size-4 text-muted-foreground" />
            <span className="flex-1 whitespace-nowrap">{t(tool.name)}</span>
            {shortcut ? (
              <span className="text-xs text-muted-foreground pointer-coarse:hidden">
                {shortcut}
              </span>
            ) : null}
          </Button>
        );
      })}
    </Group>
  );
}

function Groups({
  photo,
  groups,
  described,
}: {
  photo: Photo;
  groups: FeatureGroup[];
  /** What each does, under its name. */
  described?: boolean;
}) {
  const t = useT();
  const { running, press, others } = usePress(photo.id);
  return groups.map(({ id, label, features }) => (
    <Group key={id} name={t(label)}>
      {features.map((feature) => {
        const thing = FOUND[feature.id];
        return (
          <Fragment key={feature.id}>
            <Button
              variant="ghost"
              data-feature={feature.id}
              aria-busy={running === feature.id}
              onClick={() => press(feature.id as FeatureId)}
              className={cn(ROW, 'flex-col items-start justify-center gap-0.5')}
            >
              <span className="whitespace-nowrap">
                {saidOf(feature, others, t)}
              </span>
              {described ? (
                <p className="m-0 text-xs whitespace-normal text-muted-foreground [overflow-wrap:anywhere]">
                  {t(feature.description)}
                </p>
              ) : null}
            </Button>
            {thing ? <ThingCard photoId={photo.id} things={[thing]} /> : null}
          </Fragment>
        );
      })}
    </Group>
  ));
}

/**
 * Auto beside the values it sets, all of them or the `parts` given; nothing
 * where it can't work. While a layer they are on is hidden or locked the
 * panel says so, and it does nothing more.
 */
function Auto({
  photo,
  parts,
  children,
  ...button
}: {
  photo: Photo;
  parts?: readonly AutoPart[];
} & Pick<ComponentProps<typeof Button>, 'aria-label' | 'children'>) {
  const { running, press } = usePress(photo.id);
  const auto = useFeatures(photo.id, photo).find(({ id }) => id === BEFORE[0]);
  if (!auto) return null;
  return (
    <Button
      {...button}
      size="sm"
      variant="secondary"
      // The feature's own button; a part of it is with its values.
      data-feature={parts ? undefined : auto.id}
      aria-busy={running !== null}
      onClick={() => {
        const held = autoHeld(photo, isRawPhoto(photo.id), parts);
        if (held.length) triedHeld();
        else press(BEFORE[0], parts);
      }}
      className="pointer-coarse:h-11"
    >
      <WandSparklesIcon />
      {children}
    </Button>
  );
}

/** Auto, before the photo's values. */
export function AutoButton({ photo }: { photo: Photo }) {
  const t = useT();
  return <Auto photo={photo}>{t('Auto')}</Auto>;
}

const WHITE_BALANCE = ['white-balance'] as const;

/** Auto for the white balance alone, on its line. */
export function AutoWhiteBalance({ photo }: { photo: Photo }) {
  const t = useT();
  return (
    <Auto
      photo={photo}
      parts={WHITE_BALANCE}
      aria-label={t('Auto white balance')}
    >
      {t('Auto')}
    </Auto>
  );
}

/** What else can be done with one kind of thing: a row each. */
export function FeatureRows({
  photo,
  of,
}: {
  photo: Photo;
  of: Target['kind'];
}) {
  const features = useFeatures(photo.id, photo);
  return (
    <Groups
      photo={photo}
      groups={featureGroups(features, of, of === 'photo' ? BEFORE : [])}
    />
  );
}

/** What else can be done with what the column is about, under its values, and the way to it all. */
export function FeatureList({ photo }: { photo: Photo }) {
  const t = useT();
  const { target } = useTarget(photo);
  return (
    <div className="grid grid-cols-1 gap-1 pr-2 pb-2">
      <FeatureRows photo={photo} of={target.kind} />
      <Button
        variant="outline"
        size="sm"
        onClick={() => openView(photo.id, 'all')}
        className="mt-3 w-full pointer-coarse:h-11"
      >
        {t('All features')}
      </Button>
    </div>
  );
}

/** Back, and Apply where there is something to apply, over what it is of. */
function Opened({
  children,
  apply,
}: {
  children: ReactNode;
  apply?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-3 pt-1 pr-2">
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => closeView()}
          className="flex-1 pointer-coarse:h-11"
        >
          {t('Back', undefined, 'panel')}
        </Button>
        {apply}
      </div>
      <div className="grid grid-cols-1 gap-1">{children}</div>
    </div>
  );
}

/** Every tool, then every feature of what the column is about, with what each does. */
export function AllFeatures({ photo }: { photo: Photo }) {
  const { target } = useTarget(photo);
  const features = useFeatures(photo.id, photo);
  return (
    <Opened>
      <Tools photoId={photo.id} />
      <Groups
        photo={photo}
        groups={featureGroups(features, target.kind)}
        described
      />
    </Opened>
  );
}

function FormOf({ photo, form }: { photo: Photo; form: FeatureForm }) {
  const t = useT();
  const [value, setValue] = useState(() => form.start(photo));
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    if (busy) return;
    setBusy(true);
    // What didn't work can be changed and tried again.
    if (
      await (form.run?.(photo, value) ?? pressFeature(photo.id, form.id, value))
    ) {
      closeView({ applied: true });
    }
    setBusy(false);
  };
  return (
    <Opened
      apply={
        <Button
          size="sm"
          aria-busy={busy}
          onClick={apply}
          className="flex-1 pointer-coarse:h-11"
        >
          {t('Apply')}
        </Button>
      }
    >
      <form.Form photo={photo} value={value} onChange={setValue} />
    </Opened>
  );
}

/** What feature `id` asks for before it does its work, or the list it keeps. */
export function FeatureValues({ photo, id }: { photo: Photo; id: FeatureId }) {
  const form = featureFormOf(id);
  if (!form) return null;
  if ('Screen' in form) {
    return (
      <Opened>
        <form.Screen photo={photo} />
      </Opened>
    );
  }
  return <FormOf key={id} photo={photo} form={form} />;
}
