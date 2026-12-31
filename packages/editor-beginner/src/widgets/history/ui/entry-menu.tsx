'use client';

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@photo/ui/components/context-menu';
import {
  type ReactElement,
  type SyntheticEvent,
  useRef,
  useState,
} from 'react';

import {
  type Moment,
  momentKey,
  OPENED,
} from '../../../shared/model/stage/moments';
import { useMomentActions } from '../model/moment-actions';

function Items({ photoId, moment }: { photoId: string; moment: Moment }) {
  return useMomentActions(photoId, moment).map(({ label, Icon, run }) => (
    <ContextMenuItem
      key={label}
      onClick={run}
      className="pointer-coarse:min-h-11"
    >
      <Icon />
      {label}
    </ContextMenuItem>
  ));
}

/**
 * The one menu of the history's lines, however many there are: about the
 * line that was right-clicked, held by a finger, or whose own button was
 * pressed. `at`: the moment of a line by its place, none where there is
 * nothing to pick. `children` draws the list, given the moment it is open
 * about.
 */
export function EntryMenu({
  photoId,
  at,
  children,
}: {
  photoId: string;
  at: (index: number) => Moment | null;
  children: (about: string | null) => ReactElement;
}) {
  const [about, setAbout] = useState<Moment>(OPENED);
  const [open, setOpen] = useState(false);
  /** The line pressed last: what the menu is about once it opens. */
  const pressed = useRef<Moment>(OPENED);
  /** What of it: the keys are back on it as the menu closes. */
  const from = useRef<HTMLElement | null>(null);
  /** Ahead of the menu's own; where there is nothing to pick it hears nothing. */
  const point = (event: SyntheticEvent) => {
    const target = event.target as Element;
    const line = target.closest<HTMLElement>('[data-index]');
    const moment = line && at(Number(line.dataset.index));
    if (moment) {
      pressed.current = moment;
      from.current = target.closest('button');
    } else event.stopPropagation();
  };
  return (
    <ContextMenu
      open={open}
      onOpenChange={(next) => {
        if (next) setAbout(pressed.current);
        setOpen(next);
      }}
    >
      <ContextMenuTrigger
        onContextMenuCapture={point}
        onTouchStartCapture={point}
        render={children(open ? momentKey(about) : null)}
      />
      <ContextMenuContent
        finalFocus={() => from.current ?? true}
        className="w-max whitespace-nowrap"
      >
        <Items photoId={photoId} moment={about} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
