'use client';

import {
  behindModal,
  isTypingTarget,
  keyRows,
  PHOTO_KEYS,
  type Photo,
  pressCommand,
  useKeymap,
  usePhotoStore,
  usePicked,
  useT,
  useTools,
} from '@photo/editor';
import { appMenu } from '@photo/editor/platform';
import { useEffect } from 'react';

import { commandOf, menusFrom } from '../model/app-menus';
import { commandsNow } from '../model/commands';

/** What the menus follow is still for this long before they are made again. */
const STILL_MS = 200;

const NO_PHOTO = {
  id: '',
  steps: [],
  groups: {},
  selection: { kind: 'output' },
  source: { width: 1, height: 1 },
} as unknown as Photo;

/** A text field's own Undo, which a Mac's menu takes the key of. */
function undoTyping(id: string) {
  if (id === PHOTO_KEYS.undo.id) document.execCommand('undo');
  if (id === PHOTO_KEYS.redo.id) document.execCommand('redo');
}

/** Does a line of the menus: picked there, or by the key it shows, which is then the field's the keyboard is in. */
function runLine(how: string, id: string) {
  const { activeId } = usePhotoStore.getState();
  if (!activeId || behindModal()) return;
  const command = commandOf(commandsNow(activeId), id);
  if (how === 'key' && command?.key) {
    const at = document.activeElement ?? document.body;
    if (!pressCommand(command.key, at) && isTypingTarget(at)) undoTyping(id);
    return;
  }
  if (command && !command.why) void command.run();
}

/** Keeps the app's own menus filled with what can be done now, where there are any (the desktop app). */
export function AppMenus() {
  const t = useT();
  useEffect(() => {
    const menu = appMenu();
    if (!menu?.showItems) return;
    let sent = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      const { activeId } = usePhotoStore.getState();
      const bindings = new Map(
        keyRows().flatMap(({ id, keys }) => (id ? [[id, keys[0]]] : [])),
      );
      const next = menusFrom(
        commandsNow(activeId, NO_PHOTO),
        t,
        (id) => bindings.get(id) ?? null,
        !!activeId,
      );
      const said = JSON.stringify(next);
      if (said === sent) return;
      sent = said;
      menu.showItems?.(next);
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Not while something is dragged: it is asked again once that ends.
        if (useTools.getState().following) soon();
        else show();
      }, STILL_MS);
    };
    soon();
    const stops = [
      usePhotoStore.subscribe((now, before) => {
        if (
          now.activeId !== before.activeId ||
          now.photos !== before.photos ||
          now.tabs !== before.tabs
        ) {
          soon();
        }
      }),
      usePicked.subscribe(soon),
      useKeymap.subscribe(soon),
      menu.listen((command) => {
        const [, how, id] = /^(do|key):(.+)$/.exec(command) ?? [];
        if (how && id) runLine(how, id);
      }),
    ];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [t]);
  return null;
}
