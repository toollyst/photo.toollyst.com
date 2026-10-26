import { cn } from '@photo/ui/lib/utils';
import type { ReactNode } from 'react';

/**
 * The site's pop look (the design canvas, 930 and 940), what classes can't
 * say on their own: the big type, a sticker's tail, tapes that drift, a star
 * that wobbles and the halftone dots, all on the tokens in the editor's
 * styles. With less motion nothing moves.
 */
const POP_CSS = `
.pop-display {
  font-family: var(--font-display);
  font-weight: 800;
  letter-spacing: -0.035em;
  line-height: 0.92;
  font-synthesis: none;
}
.pop-say {
  position: relative;
  display: inline-block;
  padding: 0.02em 0.16em 0.1em;
  border: 4px solid var(--pop-ink);
  border-radius: 0.2em;
  box-shadow: 8px 8px 0 var(--pop-ink);
}
.pop-say::after {
  content: '';
  position: absolute;
  left: 20%;
  bottom: -0.17em;
  width: 0.3em;
  height: 0.3em;
  background: inherit;
  border-right: 4px solid var(--pop-ink);
  border-bottom: 4px solid var(--pop-ink);
  transform: rotate(45deg);
}
@keyframes pop-drift { to { transform: translateX(-50%); } }
.pop-tape {
  display: flex;
  width: max-content;
  animation: pop-drift var(--run, 40s) linear infinite;
}
.pop-tape-back { animation-direction: reverse; }
@keyframes pop-wob {
  0%, 100% { transform: rotate(-8deg) scale(1); }
  50% { transform: rotate(8deg) scale(1.08); }
}
.pop-wob { animation: pop-wob 3.2s ease-in-out infinite; }
.pop-dots {
  background-image: radial-gradient(var(--pop-dot) 2px, transparent 2.4px);
  background-size: 16px 16px;
}
.pop-violet-field {
  background-color: var(--pop-field-violet);
  background-image: radial-gradient(var(--pop-violet-dot) 2px, transparent 2.4px);
  background-size: 16px 16px;
}
.pop-lane { scrollbar-width: none; }
.pop-lane::-webkit-scrollbar { display: none; }
.pop-faq summary::-webkit-details-marker { display: none; }
@media (prefers-reduced-motion: reduce) {
  .pop-tape, .pop-wob { animation: none; }
}
`;

/** The pop look's own rules, once on a page that uses it. */
export function PopStyles() {
  return <style>{POP_CSS}</style>;
}

/** A pill button lined in ink with a hard shadow; under the mouse the shadow grows. */
export const POP_BUTTON =
  'inline-flex h-14 items-center justify-center gap-2.5 rounded-full border-[2.5px] border-pop-ink px-6 text-[17px] font-semibold whitespace-nowrap outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-pop-violet/50 motion-reduce:transition-none max-sm:h-13 max-sm:px-5 max-sm:text-base';
/** The one action: violet with white words. */
export const POP_PRIMARY =
  'bg-pop-violet text-pop-white shadow-pop-md hover:shadow-[7px_7px_0_var(--pop-ink)]';
/** The other action: white with ink words. */
export const POP_SECONDARY =
  'bg-pop-white text-pop-ink shadow-pop-md hover:shadow-[7px_7px_0_var(--pop-ink)]';

/** A section's small name over its title. */
export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'font-mono text-[13px] tracking-[0.06em] whitespace-nowrap uppercase',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Words in a speech sticker, its tail at the bottom left. */
export function Say({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <span className={cn('pop-say', className)}>{children}</span>;
}

/** What a person asked, in a bubble: "You", then their words. */
export function YouSaid({
  you,
  words,
  className,
}: {
  /** "You", in the page's language. */
  you: string;
  words: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        'm-0 grid gap-1 rounded-[22px] border-[2.5px] border-pop-ink px-[18px] py-3.5 text-pop-ink shadow-pop-sm max-sm:px-4 max-sm:py-3',
        className,
      )}
    >
      <span className="font-mono text-[11px] tracking-[0.06em] uppercase">
        {you}
      </span>
      <span className="text-base leading-snug font-semibold text-pretty max-sm:text-[15px]">
        “{words}”
      </span>
    </p>
  );
}
