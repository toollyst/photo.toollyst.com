'use client';

import { usePhotoStore, useProposalStore } from '@photo/editor';
import type { AgentMode } from '@photo/platform';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { cn } from '@photo/ui/lib/utils';
import { DotOrb, type SceneStep } from '@photo/ui-scene';
import { type ReactNode, useState } from 'react';

import { sentWords } from '../lib/sent';
import { changesText } from '../lib/words';
import { latencyText, useAiState } from '../model/agent-state';
import { sentToday, useCallLog } from '../model/call-log';
import {
  openClaudeDesktop,
  showConnections,
  startConnect,
} from '../model/connect';
import { showScene, useScene } from '../model/scene';
import { Spinner, StatusDot } from './scene-parts';

const LABELS = {
  on: 'AI · connected',
  working: 'AI · working',
  off: 'AI · not connected',
  closed: 'AI · its app is closed',
} as const;

/** What the agent does with this photo, in its mode. */
const DOES: Record<AgentMode, string> = {
  ask: 'answers about it and changes nothing',
  propose: 'suggests changes for you to keep or discard',
  auto: 'makes changes you can undo',
};

function Head({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 whitespace-nowrap">
      {children}
      {aside ? (
        <span className="ml-auto font-mono text-2xs text-faint">{aside}</span>
      ) : null}
    </div>
  );
}

function Text({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 leading-normal text-muted-foreground [overflow-wrap:anywhere]">
      {children}
    </p>
  );
}

function Acts({ children }: { children: ReactNode }) {
  return <div className="flex gap-1.5">{children}</div>;
}

const ACT = 'h-[30px] rounded-lg px-3 text-(length:--text-ui)';

function StepList({ steps }: { steps: SceneStep[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-[7px] p-0">
      {steps.map((step, index) => (
        <li
          // Steps are added in order and never reordered.
          // biome-ignore lint/suspicious/noArrayIndexKey: an append-only list
          key={index}
          className={cn(
            'flex min-w-0 items-center gap-2.5',
            step.state === 'pending' && 'text-faint',
          )}
        >
          {step.state === 'done' ? (
            <span aria-hidden className="w-3 shrink-0 text-center text-success">
              ✓
            </span>
          ) : step.state === 'working' ? (
            <Spinner />
          ) : (
            <span aria-hidden className="grid w-3 shrink-0 place-items-center">
              <span className="size-[5px] rounded-full bg-faint/70" />
            </span>
          )}
          <span className="min-w-0 [overflow-wrap:anywhere]">{step.name}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The AI at the dock's end (`dock-end`): its orb (connected, working, not
 * connected, Claude Desktop closed) and, on a click, what it is doing and
 * the one thing to do next. Never named: the orb is the AI, so the words
 * say "the AI" for it, and name its app only where the person acts in it
 * (ask there, open it).
 */
export function DockOrb({ photoId }: { photoId: string }) {
  const { state, agent } = useAiState();
  const [open, setOpen] = useState(false);
  const name = usePhotoStore((s) => s.photos[photoId]?.name ?? 'this photo');
  const turn = useScene((s) => s.turn);
  const waiting = useProposalStore((s) => s.proposals[photoId]);
  const latency = latencyText(agent);
  const sent = sentToday(
    useCallLog((s) => s.sent),
    agent?.id ?? '',
  );
  const done = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const settings = done(showConnections);

  let body: ReactNode;
  if (state === 'working') {
    const steps = turn?.steps ?? [];
    const finished = steps.filter((step) => step.state === 'done').length;
    body = (
      <>
        <Head aside={turn?.told ? `${finished} of ${steps.length}` : null}>
          The AI is working
        </Head>
        {steps.length ? <StepList steps={steps} /> : null}
        <Acts>
          <Button className={ACT} onClick={done(showScene)}>
            Watch
          </Button>
          {turn?.stop ? (
            <Button
              variant="outline"
              className={ACT}
              onClick={done(() => turn.stop?.())}
            >
              Stop
            </Button>
          ) : null}
        </Acts>
      </>
    );
  } else if (state === 'on' && agent) {
    const app = agent.name;
    body = (
      <>
        <Head aside={latency}>
          <StatusDot tone="on" />
          {`${app} is connected`}
        </Head>
        {waiting ? (
          <Text>
            {`The AI’s suggestion waits: ${changesText(waiting.labels.length)}.`}
          </Text>
        ) : (
          <Text>
            {`Ask in ${app}. It can see ${name} and ${DOES[agent.mode]}.`}
          </Text>
        )}
        {sent.tokens ? (
          <p className="m-0 font-mono text-2xs text-faint [overflow-wrap:anywhere]">
            {`Given the AI today: ${sentWords(sent)}`}
          </p>
        ) : null}
        <Acts>
          {waiting ? (
            <Button className={ACT} onClick={done(showScene)}>
              Review
            </Button>
          ) : null}
          <Button variant="outline" className={ACT} onClick={settings}>
            Connection settings
          </Button>
        </Acts>
      </>
    );
  } else if (state === 'closed' && agent) {
    // Its app is closed: the one to open is the one it was paired in.
    const app = agent.name;
    body = (
      <>
        <Head>
          <StatusDot tone="warn" />
          {`${app} is closed`}
        </Head>
        <Text>
          {`Your photo and edits are safe here. Open ${app} to keep going.`}
        </Text>
        <Acts>
          <Button
            className={ACT}
            onClick={done(() => void openClaudeDesktop())}
          >
            {`Open ${app}`}
          </Button>
          <Button variant="outline" className={ACT} onClick={settings}>
            Settings
          </Button>
        </Acts>
      </>
    );
  } else {
    body = (
      <>
        <Head>
          <StatusDot tone="off" />
          No AI connected
        </Head>
        <Text>
          Connect one, then ask it to edit this photo in your own words.
        </Text>
        <Acts>
          <Button className={ACT} onClick={done(startConnect)}>
            Connect an AI
          </Button>
        </Acts>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={LABELS[state]}
        title={LABELS[state]}
        data-ai={state}
        className="grid h-[38px] w-[42px] shrink-0 cursor-pointer pointer-coarse:size-11 place-items-center rounded-lg outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/30 data-[popup-open]:bg-accent"
      >
        <DotOrb variant="small" size={32} state={state} />
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={10}
        aria-label="AI"
        className="w-[300px] gap-3 rounded-xl p-3.5 text-(length:--text-ui)"
      >
        {body}
      </PopoverContent>
    </Popover>
  );
}
