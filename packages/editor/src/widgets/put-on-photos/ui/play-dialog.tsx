'use client';

import { type ActionChange, changedAction } from '@photo/doc';
import { useEffect, useMemo, useState } from 'react';

import { type KeptAction, savedAction } from '../../../entities/action';
import { useT } from '../../../shared/i18n';
import { DeletedRow } from '../../../shared/ui/kept-rows';
import { Section } from '../../../shared/ui/split-dialog';
import {
  ActionDraft,
  loadActions,
  renameAction,
  takeAction,
  useActions,
} from '../model/action-list';
import { closePut, type PutAsk } from '../model/ask';
import { actionMaking } from '../model/played';
import { runAction } from '../model/run';
import { Commands } from './commands';
import { PutDialog, PutScreen, spread } from './frame';
import { PresetRow } from './preset-row';
import { useLooks } from './use-looks';

type Play = Extract<PutAsk, { what: 'play' }>;

function PlayScreen({ ask }: { ask: Play }) {
  const t = useT();
  const actions = useActions((s) => s.actions);
  useEffect(() => void loadActions(), []);

  const [chosen, setChosen] = useState<string | null>(ask.action ?? null);
  const [kept, setKept] = useState<KeptAction | null>(null);
  /** The same as it was read: another once it is changed here. */
  const [read, setRead] = useState<KeptAction | null>(null);
  /** The one whose name is asked for: one just recorded has none yet. */
  const [naming, setNaming] = useState(ask.isNew ? ask.action : undefined);
  const [gone, setGone] = useState<{
    name: string;
    bring: () => Promise<void>;
  } | null>(null);
  const [draft] = useState(() => new ActionDraft());
  useEffect(() => () => void draft.flush(), [draft]);

  // The newest, where none was asked for.
  const last = actions?.at(-1)?.id;
  if (chosen === null && last) setChosen(last);
  useEffect(() => {
    if (chosen === null) return;
    let isOpen = true;
    void draft
      .flush()
      .then(() => savedAction(chosen))
      .catch(() => null)
      .then((made) => {
        if (!isOpen) return;
        setKept(made);
        setRead(made);
      });
    return () => {
      isOpen = false;
    };
  }, [chosen, draft]);

  /** How many times each was changed here and left: its small picture is drawn again. */
  const [versions, setVersions] = useState<Record<string, number>>({});
  const pick = (id: string) => {
    if (id === chosen) return;
    if (kept && kept !== read) {
      const { id: left } = kept.action;
      setVersions((now) => ({ ...now, [left]: (now[left] ?? 0) + 1 }));
    }
    setChosen(id);
  };

  const { ids } = ask;
  const shown = useMemo(() => spread(ids), [ids]);
  const making = useMemo(() => kept && actionMaking(kept), [kept]);
  const listed = actions?.map(({ id }) => id).join(' ');
  const small = useMemo(
    () =>
      listed === undefined
        ? null
        : listed
            .split(' ')
            .filter(Boolean)
            .map((id) => ({
              id,
              version: versions[id],
              making: async () => {
                await draft.flush();
                const made = await savedAction(id);
                return made && actionMaking(made);
              },
            })),
    [listed, versions, draft],
  );
  const { looks, pictures } = useLooks(shown, making, small);

  const change = (by: ActionChange) => {
    if (!kept) return;
    const action = changedAction(kept.action, by);
    if (!action) return;
    setKept({ ...kept, action });
    draft.set(action);
  };
  const isOn = !!kept?.action.commands.some(({ on, pixels }) => on && !pixels);

  return (
    <PutScreen
      title={t('Actions')}
      shown={shown}
      count={ids.length}
      looks={looks}
      empty={t('To play one, select photos on Home and choose Play an action.')}
      submit={
        ids.length
          ? {
              label:
                ids.length === 1
                  ? t('Play on 1 photo')
                  : t('Play on {count} photos', { count: ids.length }),
              run:
                kept && isOn
                  ? () => {
                      closePut();
                      void runAction(kept, ids);
                    }
                  : null,
            }
          : null
      }
    >
      {actions?.length === 0 && !gone ? (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'No actions yet. In the editor, choose Record an action in the photo’s menu, or keep the edits you have made from its history.',
          )}
        </p>
      ) : (
        <Section title={t('Actions')}>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {(actions ?? []).map(({ id, name, commands }) => (
              <PresetRow
                key={id}
                name={name}
                hint={
                  commands.length === 1
                    ? t('1 step')
                    : t('{count} steps', { count: commands.length })
                }
                label={t('Action name')}
                picture={
                  // The one being changed, as it is now.
                  (chosen === id ? looks.get(shown[0])?.after : undefined) ??
                  pictures.get(id)
                }
                isOn={chosen === id}
                isNaming={naming === id}
                onNaming={(on) => setNaming(on ? id : undefined)}
                onPick={() => pick(id)}
                onRename={async (next) => {
                  if (id === kept?.action.id) {
                    change({ name: next });
                    await draft.flush();
                  } else await renameAction(id, next);
                  return null;
                }}
                onRemove={async () => {
                  await draft.flush();
                  const bring = await takeAction(id);
                  if (!bring) return;
                  if (chosen === id) {
                    setChosen(null);
                    setKept(null);
                  }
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
        </Section>
      )}
      {kept ? (
        <Section title={t('Steps')}>
          <Commands
            key={kept.action.id}
            action={kept.action}
            onChange={change}
          />
        </Section>
      ) : null}
    </PutScreen>
  );
}

/** Playing an action on photos, and changing the actions kept here: their steps, what they set, their order. */
export const PlayDialog = () => (
  <PutDialog what="play">{(ask) => <PlayScreen ask={ask} />}</PutDialog>
);
