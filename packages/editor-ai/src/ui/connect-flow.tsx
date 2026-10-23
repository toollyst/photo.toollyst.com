'use client';

import { usePhotoStore } from '@photo/editor';
import { clipboard } from '@photo/editor/platform';
import type { AgentMode } from '@photo/platform';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@photo/ui/components/dialog';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from '@photo/ui/components/field';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { toast } from '@photo/ui/components/toast';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { DotWater } from '@photo/ui-scene';
import { EyeIcon, EyeOffIcon, MonitorIcon, TerminalIcon } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

import { latencyText, useAiState } from '../model/agent-state';
import { useAgents } from '../model/agents';
import {
  type AiApp,
  APP_NAMES,
  backConnect,
  chooseApp,
  closeConnect,
  connectAi,
  findClaudeDesktop,
  maskedCommand,
  openClaudeDesktop,
  revealKey,
  useConnect,
} from '../model/connect';
import {
  BELOW_ORB,
  BigLine,
  DoneLine,
  OrbStage,
  Spinner,
  StatusDot,
  WaterWords,
} from './scene-parts';

/** The modes, as the person chooses them. */
export const MODES: { mode: AgentMode; name: string; text: string }[] = [
  {
    mode: 'ask',
    name: 'Look only',
    text: 'Claude sees the photo and answers. It changes nothing.',
  },
  {
    mode: 'propose',
    name: 'Suggest changes',
    text: 'Claude’s edits wait for you. Keep them or throw them away.',
  },
  {
    mode: 'auto',
    name: 'Make changes',
    text: 'Claude edits right away. Undo takes any of it back.',
  },
];

/** What to say to the AI first, as an example. */
const EXAMPLE =
  'Open my latest photo in Toollyst and make it a poster for our party.';

/** How often 04 looks again for Claude Desktop by itself, in ms. */
const LOOK_AGAIN_MS = 3000;

const QUIET_LINK =
  'h-auto p-0 text-[13px] font-normal text-muted-foreground underline decoration-foreground/20 underline-offset-4 hover:text-foreground';

/** The bottom row: a status on the left, the way back on the right. */
function BottomRow({ status, back }: { status?: ReactNode; back: ReactNode }) {
  return (
    <div className="absolute inset-x-0 bottom-0 flex h-[60px] items-center gap-4 px-6">
      <span
        role="status"
        className="flex min-w-0 items-center gap-2 whitespace-nowrap text-muted-foreground"
      >
        {status}
      </span>
      <span className="ml-auto flex items-center gap-4">{back}</span>
    </div>
  );
}

/** Under the orb: the screen's heading, its line and what to do. */
function UnderOrb({ children }: { children: ReactNode }) {
  return (
    <div
      className="absolute inset-x-0 flex flex-col items-center gap-2.5 px-4"
      style={{ top: BELOW_ORB }}
    >
      {children}
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <DialogTitle className="m-0 text-center text-[30px] font-light tracking-[-0.02em]">
      {children}
    </DialogTitle>
  );
}

/** One AI to start with (03). */
function AppCard({
  app,
  icon,
  text,
  onClick,
}: {
  app: AiApp;
  icon: ReactNode;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 cursor-pointer items-center gap-3.5 rounded-2xl border border-border bg-foreground/[0.025] p-4 text-left outline-none hover:bg-foreground/[0.05] focus-visible:ring-3 focus-visible:ring-ring/30"
    >
      <span
        aria-hidden
        className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-foreground/5 text-brand [&_svg]:size-5"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-[3px]">
        <span className="text-[15px] font-medium whitespace-nowrap">
          {APP_NAMES[app]}
        </span>
        <span className="text-muted-foreground [overflow-wrap:anywhere]">
          {text}
        </span>
      </span>
    </button>
  );
}

/** 03: which AI. */
function Choose() {
  const agents = useAgents((s) => s.agents);
  const added = agents.some((agent) => agent.app === 'claude-desktop');
  return (
    <UnderOrb>
      <Heading>Start with AI</Heading>
      <DialogDescription className="m-0 mb-3 max-w-[50ch] text-center text-[15px] text-balance text-muted-foreground">
        Tell your AI what you want. It does the work right here, and your photos
        stay on this Mac.
      </DialogDescription>
      <div className="grid w-full max-w-[600px] grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-3">
        <AppCard
          app="claude-desktop"
          icon={<MonitorIcon />}
          text={
            added
              ? 'Added already. Open it to talk.'
              : 'The Claude app on your Mac'
          }
          onClick={() => {
            if (!added) return chooseApp('claude-desktop');
            closeConnect();
            void openClaudeDesktop();
          }}
        />
        <AppCard
          app="claude-code"
          icon={<TerminalIcon />}
          text="Claude in your terminal or editor"
          onClick={() => chooseApp('claude-code')}
        />
      </div>
      <Button
        variant="link"
        className={cn(QUIET_LINK, 'mt-3.5')}
        onClick={closeConnect}
      >
        Not now, I’ll edit by hand
      </Button>
    </UnderOrb>
  );
}

/** 04: is Claude Desktop on this Mac? Looks again by itself while missing. */
function Find() {
  const find = useConnect((s) => s.find);
  useEffect(() => {
    if (find !== 'missing') return;
    const again = () => void findClaudeDesktop({ quietly: true });
    const timer = setInterval(again, LOOK_AGAIN_MS);
    window.addEventListener('focus', again);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', again);
    };
  }, [find]);
  const looking = find === 'looking' || find === 'found';
  return (
    <>
      <DotWater
        className={cn(
          'absolute inset-x-0 bottom-0 h-[56vh] w-full',
          !looking && 'opacity-55',
        )}
        gridTop={0}
      />
      <WaterWords>
        <DialogTitle className="m-0 text-[13px] font-normal text-faint">
          Claude Desktop
        </DialogTitle>
        {find !== 'unsupported' ? (
          <DoneLine>This Mac can run it</DoneLine>
        ) : null}
        {looking ? (
          <BigLine>Looking for Claude Desktop…</BigLine>
        ) : find === 'unsupported' ? (
          <>
            <BigLine tone="warm">This Mac can’t run Claude Desktop.</BigLine>
            <DialogDescription className="m-0 max-w-[56ch] text-center leading-normal text-muted-foreground">
              It needs macOS 11 or later. You can still connect Claude Code.
            </DialogDescription>
          </>
        ) : (
          <>
            <BigLine tone="warm">Claude Desktop isn’t on this Mac yet.</BigLine>
            <DialogDescription className="m-0 max-w-[56ch] text-center leading-normal text-muted-foreground">
              Install it, open it once and sign in. Then come back; we look
              again by ourselves.
            </DialogDescription>
            <div className="mt-1.5 flex gap-2">
              <Button
                className="h-9 rounded-[10px] px-4"
                render={
                  <a
                    href="https://claude.ai/download"
                    target="_blank"
                    rel="noreferrer"
                  />
                }
                nativeButton={false}
              >
                Get Claude Desktop
              </Button>
              <Button
                variant="outline"
                className="h-9 rounded-[10px] px-4"
                onClick={() => void findClaudeDesktop()}
              >
                Check again
              </Button>
            </div>
          </>
        )}
      </WaterWords>
      <BottomRow
        status={
          looking ? (
            <>
              <Spinner />
              Checking this Mac
            </>
          ) : (
            <span className="flex items-center gap-2 text-warning">
              <StatusDot tone="warn" />
              {find === 'unsupported' ? 'Can’t run here' : 'Not found'}
            </span>
          )
        }
        back={
          <Button variant="link" className={QUIET_LINK} onClick={backConnect}>
            Back
          </Button>
        }
      />
    </>
  );
}

/** 05: what the AI may do with the photo. */
function Mode() {
  const app = useConnect((s) => s.app);
  const mode = useConnect((s) => s.mode);
  const busy = useConnect((s) => s.busy);
  return (
    <>
      <UnderOrb>
        <Heading>When Claude edits your photo</Heading>
        <DialogDescription className="m-0 mb-2.5 text-center text-[15px] text-muted-foreground">
          One choice before we connect. You can change it any time.
        </DialogDescription>
        <RadioGroup
          aria-label="How Claude makes changes"
          value={mode}
          onValueChange={(value) =>
            useConnect.setState({ mode: value as AgentMode })
          }
          className="grid w-full max-w-[720px] grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2.5"
        >
          {MODES.map((option) => (
            <FieldLabel
              key={option.mode}
              className="rounded-[14px] border-border bg-foreground/[0.025] has-data-checked:border-brand/55 has-data-checked:bg-brand/15"
            >
              <Field orientation="horizontal" className="gap-0 px-4 py-3.5">
                <FieldContent className="gap-1.5">
                  <FieldTitle className="text-sm font-medium whitespace-nowrap">
                    {option.name}
                  </FieldTitle>
                  <FieldDescription className="leading-[1.45] text-muted-foreground">
                    {option.text}
                  </FieldDescription>
                </FieldContent>
                <RadioGroupItem value={option.mode} className="sr-only" />
              </Field>
            </FieldLabel>
          ))}
        </RadioGroup>
        <div className="mt-3 flex w-full max-w-[720px] flex-wrap items-center gap-4">
          <p className="m-0 min-w-0 flex-1 basis-80 leading-normal text-faint">
            Only when Claude asks to look does a small copy of the photo leave
            this Mac. Claude saves files only where you allow.
          </p>
          <Button
            className="h-10 rounded-[10px] px-5"
            disabled={busy}
            onClick={() => void connectAi()}
          >
            {busy ? <Spinner /> : null}
            {`Connect ${APP_NAMES[app]}`}
          </Button>
        </div>
      </UnderOrb>
      <BottomRow
        back={
          <Button variant="link" className={QUIET_LINK} onClick={backConnect}>
            Back
          </Button>
        }
      />
    </>
  );
}

async function copy(text: string, what: string) {
  try {
    await clipboard().writeText(text);
    toast.add({ title: `Copied ${what}` });
  } catch {
    toast.add({ title: 'Could not copy', description: 'Select it and copy.' });
  }
}

/** A line to copy: the example request, or Claude Code's setup. */
function CopyBox({
  text,
  shown = text,
  what,
  mono,
  more,
}: {
  text: string;
  /** What shows, when not all of `text` should (a key as dots). */
  shown?: string;
  what: string;
  mono?: boolean;
  /** A button before Copy. */
  more?: ReactNode;
}) {
  return (
    <div className="mt-1 flex max-w-[min(720px,100%)] min-w-0 items-center gap-3 rounded-xl border border-border bg-deep/70 py-2 pr-2 pl-3.5 [text-shadow:none]">
      <span
        className={cn(
          'min-w-0 text-foreground/85 [overflow-wrap:anywhere]',
          mono && 'font-mono text-xs',
        )}
      >
        {mono ? shown : `“${shown}”`}
      </span>
      {more}
      <Button
        variant="outline"
        className="h-[30px] shrink-0 rounded-lg px-3"
        onClick={() => void copy(text, what)}
      >
        Copy
      </Button>
    </div>
  );
}

/**
 * 06: waiting for the AI's hello. Done once it opens a photo, or says
 * hello over the one open: the AI's layer takes it from there.
 */
function Waiting() {
  const app = useConnect((s) => s.app);
  const agentId = useConnect((s) => s.agentId);
  const command = useConnect((s) => s.command);
  const revealed = useConnect((s) => s.revealed);
  const agent = useAgents((s) =>
    s.agents.find((candidate) => candidate.id === agentId),
  );
  const activeId = usePhotoStore((s) => s.activeId);
  const startedOn = useRef(activeId);
  const connected = (agent?.sessions ?? 0) > 0;
  useEffect(() => {
    const opened = activeId !== null && activeId !== startedOn.current;
    if (opened || (connected && activeId !== null)) closeConnect();
  }, [activeId, connected]);
  const name = APP_NAMES[app];
  const latency = latencyText(agent ?? null);
  return (
    <>
      <DotWater
        className="absolute inset-x-0 bottom-0 h-[56vh] w-full"
        gridTop={0}
      />
      <WaterWords>
        <DoneLine>
          {connected
            ? `Toollyst is in ${name}`
            : app === 'claude-desktop'
              ? 'Sent to Claude Desktop'
              : 'Ready for Claude Code'}
        </DoneLine>
        <DialogTitle className="m-0 font-light" render={<div />}>
          <BigLine>
            {connected
              ? app === 'claude-desktop'
                ? 'Now say hello to Claude in Claude Desktop.'
                : 'Now say hello to Claude.'
              : app === 'claude-desktop'
                ? 'Click Install in Claude Desktop, then say hello to Claude.'
                : 'Run this in a terminal, then say hello to Claude.'}
          </BigLine>
        </DialogTitle>
        {command && !connected ? (
          // The key shows as dots (another AI may picture the window);
          // Copy gives the whole line, Show the key for the person.
          <CopyBox
            text={command}
            shown={revealed ? command : maskedCommand(command)}
            what="the setup"
            mono
            more={
              <IconButton
                label={revealed ? 'Hide the key' : 'Show the key'}
                icon={revealed ? <EyeOffIcon /> : <EyeIcon />}
                className="shrink-0"
                aria-pressed={revealed}
                onClick={() => revealKey(!revealed)}
              />
            }
          />
        ) : (
          <CopyBox text={EXAMPLE} what="the example" />
        )}
      </WaterWords>
      <BottomRow
        status={
          connected ? (
            <>
              <StatusDot tone="on" />
              {`Connected to ${name}`}
              {latency ? (
                <>
                  {' · '}
                  <span className="font-mono">{latency}</span>
                </>
              ) : null}
            </>
          ) : (
            <>
              <Spinner />
              Waiting for Claude
            </>
          )
        }
        back={
          <Button variant="link" className={QUIET_LINK} onClick={closeConnect}>
            {activeId ? 'Back to the photo' : 'Back to Home'}
          </Button>
        }
      />
    </>
  );
}

/**
 * Start with AI (03–06): full-window screens over Home or the editor, the
 * orb where Home has it. Escape leaves at any step.
 */
export function ConnectFlow() {
  const screen = useConnect((s) => s.screen);
  const { state } = useAiState();
  return (
    <Dialog
      open={screen !== null}
      onOpenChange={(open) => {
        if (!open) closeConnect();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-0 left-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none bg-deep p-0 font-studio text-[13px] text-foreground shadow-none ring-0 sm:max-w-none dark:ring-0"
      >
        <OrbStage state={state} />
        {screen === 'choose' ? <Choose /> : null}
        {screen === 'find' ? <Find /> : null}
        {screen === 'mode' ? <Mode /> : null}
        {screen === 'waiting' ? <Waiting /> : null}
      </DialogContent>
    </Dialog>
  );
}
