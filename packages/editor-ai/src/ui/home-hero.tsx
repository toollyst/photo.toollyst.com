'use client';

import { Button } from '@photo/ui/components/button';
import { AiMark, DotOrb } from '@photo/ui-scene';

import { useAiState } from '../model/agent-state';
import { startWithAi, useConnect } from '../model/connect';

/**
 * Home's top on desktop (`home-hero`): the AI's orb, as it is now
 * (connected, working, closed or not connected), the question, and Start
 * with AI. Home draws the ways in by hand under it and scrolls it: the
 * words fade (`home-fade`) and the orb dims behind the works (`home-dim`).
 * The orb's middle is its radius and 4.5% of the window above the words, as
 * on Start with AI's screens, so it stays put when they open over Home.
 */
export function HomeHero() {
  const { state } = useAiState();
  // Start with AI draws the same orb in the same place over Home.
  const connecting = useConnect((s) => s.screen !== null);
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-end">
      <div className="relative flex flex-col items-center gap-5">
        {connecting ? null : (
          <div
            aria-hidden
            className="home-dim pointer-events-none absolute bottom-[calc(100%+4.5vh)] left-1/2 -translate-x-1/2"
          >
            <DotOrb state={state} />
          </div>
        )}
        <div className="home-fade flex flex-col items-center gap-5">
          <h1 className="m-0 text-center text-(length:--text-display) font-light tracking-[-0.02em]">
            What are we making?
          </h1>
          <Button
            className="h-12 gap-2.5 rounded-full pr-6 pl-5 text-md"
            onClick={startWithAi}
          >
            <AiMark />
            Start with AI
          </Button>
        </div>
      </div>
    </div>
  );
}
