'use client';

import { AiMark } from '@photo/ai-scene';
import { openNewCanvas, openPhotosFromPicker } from '@photo/editor';
import { Button } from '@photo/ui/components/button';

import { useAiState } from '../model/agent-state';
import { startWithAi, useConnect } from '../model/connect';
import { BELOW_ORB, OrbStage } from './scene-parts';

/*
 * As Home scrolls, the words under the orb fade and the orb dims behind the
 * works: a scroll-driven animation on the words' own view, which the orb
 * (fixed, so it stays) shares through the hero's timeline scope.
 */
const HERO_CSS = `
@keyframes ai-hero-fade { to { opacity: 0; } }
@keyframes ai-hero-dim { to { opacity: 0.6; } }
.ai-hero { timeline-scope: --ai-hero; }
.ai-hero-words {
  view-timeline-name: --ai-hero;
  animation: ai-hero-fade linear both;
  animation-timeline: --ai-hero;
  animation-range: exit 0% exit 70%;
}
.ai-hero-orb {
  animation: ai-hero-dim linear both;
  animation-timeline: --ai-hero;
  animation-range: exit 0% exit 100%;
}
`;

/** A way in that is not the AI: a quiet link with its key. */
function Way({
  label,
  keys,
  onClick,
}: {
  label: string;
  keys: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="link"
      className="h-8 gap-2 px-1 text-[13px] font-normal text-muted-foreground no-underline hover:text-foreground hover:no-underline"
      onClick={onClick}
    >
      {label}
      <kbd className="font-mono text-[11px] text-faint">{keys}</kbd>
    </Button>
  );
}

/**
 * Home's top on desktop (`home-hero`): the AI's orb, as it is now
 * (connected, working, closed or not connected), the question, and the
 * ways in: with the AI, or by hand from a photo or a blank canvas.
 */
export function HomeHero() {
  const { state } = useAiState();
  // Start with AI draws the same orb in the same place over Home.
  const connecting = useConnect((s) => s.screen !== null);
  return (
    <section aria-labelledby="ai-hero-title" className="ai-hero font-studio">
      <style href="photo-ai-hero" precedence="default">
        {HERO_CSS}
      </style>
      {connecting ? null : <OrbStage state={state} className="ai-hero-orb" />}
      <div
        className="ai-hero-words relative flex flex-col items-center gap-5 px-4 pb-10"
        style={{ paddingTop: BELOW_ORB }}
      >
        <h1
          id="ai-hero-title"
          className="m-0 text-center text-[30px] font-light tracking-[-0.02em]"
        >
          What are we making?
        </h1>
        <Button
          className="h-12 gap-2.5 rounded-full pr-6 pl-5 text-[15px]"
          onClick={startWithAi}
        >
          <AiMark />
          Start with AI
        </Button>
        <div className="flex flex-wrap items-center justify-center gap-x-7">
          <Way
            label="Open a photo"
            keys="⌘O"
            onClick={() => void openPhotosFromPicker()}
          />
          <Way label="New canvas" keys="⌘N" onClick={openNewCanvas} />
        </div>
      </div>
    </section>
  );
}
