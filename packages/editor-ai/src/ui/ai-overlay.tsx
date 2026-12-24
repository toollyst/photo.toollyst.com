'use client';

import {
  useEscape,
  useLinger,
  usePhotoStore,
  useProposalCompare,
  useProposalStore,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import { DotWater, SceneWords } from '@photo/ui-scene';
import { EyeIcon, XIcon } from 'lucide-react';
import { useEffect } from 'react';

import { changesText, shortName } from '../lib/words';
import { latencyText } from '../model/agent-state';
import { useAgents } from '../model/agents';
import { openClaudeDesktop } from '../model/connect';
import {
  discardSuggestion,
  dismissClosed,
  hideScene,
  keepSuggestion,
  useScene,
} from '../model/scene';
import { Spinner, StatusDot } from './scene-parts';

/** How long the water takes to settle once the layer goes. */
const SETTLE_MS = 1200;

/** Hold to see the photo as it was before the suggestion. */
function HoldBefore() {
  const setHolding = useProposalCompare((s) => s.setHolding);
  useEffect(() => () => setHolding(false), [setHolding]);
  return (
    <IconButton
      label="Hold to see the photo before"
      icon={<EyeIcon />}
      className="size-9 rounded-lg border border-border bg-secondary"
      onPointerDown={() => setHolding(true)}
      onPointerUp={() => setHolding(false)}
      onPointerLeave={() => setHolding(false)}
      onPointerCancel={() => setHolding(false)}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Enter') setHolding(true);
      }}
      onKeyUp={() => setHolding(false)}
      onBlur={() => setHolding(false)}
    />
  );
}

/**
 * The AI at work over the editor (07–09): the scrim and the water along
 * the bottom, who asked what, the AI's sentence and its steps; how it is
 * connected or how far it got; and, once a suggestion waits, Keep all and
 * Discard. A click anywhere goes back to the dock; the AI keeps working.
 */
function Scene({ photoId, shown }: { photoId: string; shown: boolean }) {
  const turn = useScene((s) => s.turn);
  const hello = useScene((s) => s.hello);
  const agents = useAgents((s) => s.agents);
  const name = usePhotoStore((s) => s.photos[photoId]?.name ?? 'your photo');
  const proposal = useProposalStore((s) => s.proposals[photoId]);
  const agentId = turn?.agentId ?? hello?.agentId;
  const agent = agents.find((candidate) => candidate.id === agentId) ?? null;
  const app = turn?.by ?? hello?.by ?? agent?.name ?? 'The AI';
  const ai = shortName(app);
  const working = turn !== null && !turn.ended;
  const review = !working && proposal !== undefined && proposal.by === app;

  // The scene alone: what was going on under it stays.
  useEscape('scene', () => {
    if (shown) hideScene();
    return shown;
  });

  const say = hello
    ? `Connected. I can see ${name}. What should we make?`
    : (turn?.say ?? null);
  const steps = turn?.steps ?? [];
  const finished = steps.filter((step) => step.state === 'done').length;
  const latency = latencyText(agent);

  return (
    <>
      {/*
       * A press on the column goes back too, and changes nothing there: a
       * value changed would drop the suggestion. The one of the two it is
       * at: on the right, or under the photo.
       */}
      {(['right', 'below'] as const).map((at) => (
        <button
          key={at}
          type="button"
          aria-label="Back to the editor"
          tabIndex={-1}
          data-scene-column={at}
          className={cn(
            'fixed right-0 bottom-0 z-30 cursor-default bg-background/45 backdrop-blur-[2px] transition-opacity duration-500 motion-reduce:transition-none',
            at === 'right'
              ? 'top-12 w-(--editor-column,0px)'
              : 'left-0 h-(--editor-below,0px)',
            shown ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
          onClick={hideScene}
        />
      ))}
      <div
        data-ai-scene={review ? 'review' : working ? 'working' : 'hello'}
        // Over the photo alone: the column beside it (`--editor-column`) is
        // only put out of reach.
        className={cn(
          '@container fixed top-12 right-(--editor-column,0px) bottom-(--editor-below,0px) left-0 z-30 font-studio text-(length:--text-ui) transition-opacity duration-500 motion-reduce:transition-none',
          shown ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <button
          type="button"
          aria-label="Back to the dock"
          tabIndex={shown ? 0 : -1}
          className="absolute inset-0 cursor-default bg-[linear-gradient(to_top,color-mix(in_oklab,var(--deep)_94%,transparent)_0%,color-mix(in_oklab,var(--deep)_86%,transparent)_22%,color-mix(in_oklab,var(--deep)_55%,transparent)_38%,transparent_54%)] outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
          onClick={hideScene}
        />
        <DotWater
          open={shown}
          className={cn(
            'absolute inset-x-0 bottom-0 h-[56vh] w-full',
            review && 'opacity-80',
          )}
        />
        <SceneWords
          request={
            turn?.asked ? { from: `You, in ${app}`, text: turn.asked } : null
          }
          say={say}
          // What is still to come is in the dock's list, not over the photo;
          // the last two done, so the sentence above them has room.
          steps={steps.filter((step) => step.state !== 'pending').slice(-2)}
          // Over the row at the bottom, or the two of a narrow window.
          className="pointer-events-none absolute inset-x-0 bottom-16 h-[calc(38vh-40px)] px-4 @max-[640px]:bottom-24"
        />
        {/* Narrow, without the words in the middle; narrower, in two rows. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[60px] @max-[640px]:h-24">
          <p className="absolute inset-x-0 top-1/2 m-0 -translate-y-1/2 text-center text-xs text-faint @max-[900px]:hidden">
            {review
              ? 'Click anywhere to go back. The suggestion waits.'
              : working
                ? `Click anywhere to go back. ${ai} keeps working.`
                : 'Click anywhere to go back'}
          </p>
          <span
            role="status"
            className="absolute top-1/2 left-6 flex -translate-y-1/2 items-center gap-2 whitespace-nowrap text-muted-foreground @max-[640px]:top-1/4"
          >
            {review ? (
              `Suggested · ${changesText(proposal?.labels.length ?? 0)}`
            ) : working ? (
              <>
                <Spinner />
                {turn?.told
                  ? `Working · ${finished} of ${steps.length}`
                  : 'Working'}
              </>
            ) : (
              <>
                <StatusDot tone="on" />
                {`Connected to ${app}`}
                {latency ? (
                  <>
                    {' · '}
                    <span className="font-mono">{latency}</span>
                  </>
                ) : null}
              </>
            )}
          </span>
          {review ? (
            <div className="pointer-events-auto absolute top-1/2 right-5 flex -translate-y-1/2 items-center gap-2 @max-[640px]:top-2/3">
              <HoldBefore />
              <Button
                variant="outline"
                className="h-9 rounded-lg px-4"
                onClick={() => discardSuggestion(photoId)}
              >
                Discard
              </Button>
              <Button
                className="h-9 rounded-lg px-4"
                onClick={() => keepSuggestion(photoId)}
              >
                Keep all
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

/**
 * Claude Desktop went away while the photo was open (16): the photo is
 * safe, and it opens again from here.
 */
function ClosedNotice({ by }: { by: string }) {
  return (
    <div
      role="status"
      className="fixed bottom-[calc(82px+var(--editor-floor,0px))] max-sm:bottom-(--editor-floor,82px) left-[calc((100vw-var(--editor-column,0px))/2)] z-30 flex h-12 max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3.5 rounded-xl border border-warning/20 bg-popover/95 pr-2 pl-4 font-studio text-(length:--text-ui) shadow-2xl"
    >
      <StatusDot tone="warn" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {`${by} closed. Your photo and edits are safe here.`}
      </span>
      <Button
        className="h-8 shrink-0 rounded-lg px-3"
        onClick={() => void openClaudeDesktop()}
      >
        {`Open ${by}`}
      </Button>
      <IconButton
        label="Dismiss"
        icon={<XIcon />}
        className="shrink-0"
        onClick={dismissClosed}
      />
    </div>
  );
}

/**
 * Over the editor (`overlay`): the AI's layer while it says hello, works
 * or waits with a suggestion, and the notice when its app has closed.
 */
export function AiOverlay({ photoId }: { photoId: string }) {
  const shown = useScene(
    (s) => s.shown && (s.turn !== null || s.hello !== null),
  );
  const closed = useScene((s) => s.closed);
  const drawn = useLinger(shown, SETTLE_MS);
  return (
    <>
      {drawn ? <Scene photoId={photoId} shown={shown} /> : null}
      {closed && !shown ? <ClosedNotice by={closed.by} /> : null}
    </>
  );
}
