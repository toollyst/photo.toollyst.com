'use client';

import { DotWater, type SceneStep, SceneWords } from '@photo/ai-scene';
import {
  canMakeOne,
  makeOneWithMyPhoto,
  pauseReplay,
  playReplay,
  projectMaking,
  showMoment,
  stopReplay,
  useReplayStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  ButtonGroup,
  ButtonGroupText,
} from '@photo/ui/components/button-group';
import { cn } from '@photo/ui/lib/utils';
import { PauseIcon, PlayIcon } from 'lucide-react';
import { useEffect } from 'react';

/** The steps shown at once: older ones go, so what the AI says stays in view. */
const SHOWN_STEPS = 3;

/**
 * Watching how a sample was made with AI (20), over the editor: the photo
 * at each step shows on the stage underneath, and here the request, what
 * the AI said and the steps so far rise over the water. Clicking anywhere
 * (or Esc) goes back to the sample.
 */
export function SampleReplay({ photoId }: { photoId: string }) {
  const t = useT();
  const watching = useReplayStore((s) => s.photoId === photoId);
  const at = useReplayStore((s) => s.at);
  const playing = useReplayStore((s) => s.playing);
  const making = projectMaking(photoId);
  const shown = watching && making?.by === 'ai';

  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stopReplay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown]);

  if (!shown || !making) return null;
  const count = making.steps.length;
  const moment = making.steps[at];
  const from = Math.max(0, at + 1 - SHOWN_STEPS);
  const steps: SceneStep[] = making.steps
    .slice(from, at + 1)
    .map(({ label, tool }, index) => ({
      id: String(from + index),
      name: label,
      tool,
      state: 'done',
    }));

  return (
    <div className="absolute inset-0 z-30">
      <button
        type="button"
        aria-label={t('Back to the sample')}
        onClick={stopReplay}
        className="absolute inset-0 cursor-default bg-[linear-gradient(to_top,color-mix(in_oklab,var(--deep)_94%,transparent)_0%,color-mix(in_oklab,var(--deep)_86%,transparent)_18%,color-mix(in_oklab,var(--deep)_55%,transparent)_30%,transparent_42%)] outline-none"
      />
      <DotWater className="pointer-events-none absolute inset-x-0 bottom-0 h-[42%] w-full" />
      <SceneWords
        request={
          making.asked ? { from: t('The request'), text: making.asked } : null
        }
        say={moment?.say ?? null}
        steps={steps}
        className="pointer-events-none absolute inset-x-4 bottom-16 h-[34%] max-sm:bottom-[120px]"
      />
      <span className="pointer-events-none absolute bottom-5 left-6 whitespace-nowrap text-muted-foreground max-sm:top-16 max-sm:bottom-auto max-sm:left-4 max-sm:text-xs">
        {t('Replay · {step} of {count}', { step: at + 1, count })}
      </span>
      <p className="pointer-events-none absolute inset-x-0 bottom-5 m-0 text-center text-xs text-faint max-xl:hidden">
        {t('Click anywhere to go back')}
      </p>
      <div className="absolute right-5 bottom-3.5 flex items-center gap-2 max-sm:inset-x-4 max-sm:bottom-4 max-sm:flex-col max-sm:items-stretch">
        <ButtonGroup aria-label={t('Replay')} className="max-sm:self-center">
          <Button
            variant="outline"
            size="icon"
            aria-label={playing ? t('Pause') : t('Play')}
            onClick={playing ? pauseReplay : playReplay}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <ButtonGroupText
            role="group"
            aria-label={t('Steps')}
            className="h-9 gap-0 bg-transparent px-1"
          >
            {making.steps.map((step, index) => (
              <button
                // Steps repeat their labels; their place tells them apart.
                // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
                key={index}
                type="button"
                aria-label={step.label}
                aria-current={index === at ? 'step' : undefined}
                title={step.label}
                onClick={() => showMoment(index)}
                className="grid h-full w-[22px] place-items-center outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span
                  className={cn(
                    'h-1.5 rounded-full transition-[width] motion-reduce:transition-none',
                    index === at ? 'w-[18px]' : 'w-1.5',
                    index <= at ? 'bg-brand/80' : 'bg-foreground/20',
                  )}
                />
              </button>
            ))}
          </ButtonGroupText>
        </ButtonGroup>
        {canMakeOne() ? (
          <Button onClick={makeOneWithMyPhoto} className="max-sm:h-11">
            {t('Make one with my photo')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
