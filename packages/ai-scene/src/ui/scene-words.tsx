'use client';

import { cn } from '@photo/ui/lib/utils';
import { type CSSProperties, Fragment, useEffect, useRef } from 'react';

import { ripple, speak } from '../motion';
import { SceneStyles } from './scene-styles';

/** One thing the AI does, as the person reads it. */
export type SceneStep = {
  /** Tells it apart when a list shows only its latest steps. */
  id?: string;
  /** "Title: Rooftop Sessions" */
  name: string;
  /** The tool it calls, shown small in mono: "add_layer". */
  tool?: string | null;
  state: 'done' | 'working' | 'pending';
};

/** Who asked, and what: "You, in Claude Desktop" · "Make it a poster". */
export type SceneRequest = { from: string; text: string };

const SHADOW =
  '[text-shadow:0_0_8px_color-mix(in_oklab,var(--deep)_85%,transparent)]';

function Mark({ state }: { state: SceneStep['state'] }) {
  if (state === 'done') {
    return (
      <span aria-hidden className="w-3.5 shrink-0 text-center text-success">
        ✓
      </span>
    );
  }
  if (state === 'working') {
    return (
      <span
        aria-hidden
        className="size-3 shrink-0 animate-spin rounded-full border-[1.5px] border-foreground/15 border-t-brand motion-reduce:animate-none"
      />
    );
  }
  return (
    <span aria-hidden className="grid size-3.5 shrink-0 place-items-center">
      <span className="size-[5px] rounded-full bg-faint/70" />
    </span>
  );
}

/** The AI's sentence, word by word. */
function Say({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <p className="ai-scene-rise m-0 w-full max-w-[640px] text-center text-[clamp(19px,2.6vh,24px)] leading-[1.35] font-light tracking-[-0.012em] [overflow-wrap:anywhere]">
      {words.map((word, index) => (
        // Words repeat; their place tells them apart.
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed sentence
        <Fragment key={index}>
          {index ? ' ' : null}
          <span
            className="ai-scene-word"
            style={{ '--i': index } as CSSProperties}
          >
            {word}
          </span>
        </Fragment>
      ))}
    </p>
  );
}

/**
 * The words over the water: who asked and what, the AI's sentence, and the
 * steps it takes (done ✓, working, waiting), each with its tool in mono.
 * New lines rise in, the sentence word by word, and older lines fade out
 * at the top. A new sentence swells the water, a new step rings it. Fills
 * its box from the bottom; place it above the bottom of the window.
 */
export function SceneWords({
  request,
  say,
  steps = [],
  className,
}: {
  request?: SceneRequest | null;
  say?: string | null;
  steps?: SceneStep[];
  className?: string;
}) {
  const said = useRef<string | null>(null);
  const stepCount = useRef(steps.length);

  useEffect(() => {
    if (!say || say === said.current) return;
    said.current = say;
    speak(say.split(/\s+/).length * 75 + 600);
    ripple(0.42 + Math.random() * 0.16, 0.15, 0.55);
  }, [say]);

  useEffect(() => {
    if (steps.length > stepCount.current) {
      ripple(0.38 + Math.random() * 0.24, 0.12, 0.4);
    }
    stepCount.current = steps.length;
  }, [steps.length]);

  return (
    <div
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-end gap-2.5 overflow-hidden text-[13px] text-foreground',
        '[mask-image:linear-gradient(to_bottom,transparent_0%,#000_45%)]',
        SHADOW,
        className,
      )}
    >
      <SceneStyles />
      {request ? (
        <p
          key={`${request.from}·${request.text}`}
          className="ai-scene-rise m-0 w-full max-w-[640px] text-center text-faint opacity-70 [overflow-wrap:anywhere]"
        >
          <span className="text-muted-foreground">{request.from}</span>
          {' · '}
          {request.text}
        </p>
      ) : null}
      {say ? <Say key={say} text={say} /> : null}
      {steps.length ? (
        <ul className="m-0 mt-1 flex w-full max-w-[640px] list-none flex-col items-center gap-1.5 p-0">
          {steps.map((step, index) => (
            <li
              // Steps are added in order and never reordered.
              key={step.id ?? index}
              data-step={step.state}
              className={cn(
                'ai-scene-rise flex max-w-full min-w-0 items-center gap-2.5',
                step.state === 'done' && 'text-foreground',
                step.state === 'working' && 'text-muted-foreground',
                step.state === 'pending' && 'text-faint',
              )}
            >
              <Mark state={step.state} />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {step.name}
              </span>
              {step.tool ? (
                <span className="shrink-0 font-mono text-[11px] text-faint">
                  {step.tool}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
