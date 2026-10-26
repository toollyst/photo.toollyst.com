import { PlusIcon } from 'lucide-react';

/**
 * Questions that open in place, each a card lined like a sticker (the
 * design canvas, 930); an open one casts a violet shadow and its plus turns
 * to a cross. Answers stay in the static HTML while closed.
 */
export function FaqList({
  items,
}: {
  items: readonly (readonly [question: string, answer: string])[];
}) {
  return (
    <div className="pop-faq grid gap-3.5 max-sm:gap-3">
      {items.map(([question, answer]) => (
        <details
          key={question}
          className="group rounded-[20px] border-[2.5px] border-pop-line bg-pop-card px-6 transition-shadow duration-150 open:shadow-[5px_5px_0_var(--pop-accent)] motion-reduce:transition-none max-sm:px-[18px]"
        >
          <summary className="flex min-h-[72px] cursor-pointer list-none items-center justify-between gap-4 text-[19px] font-semibold outline-none focus-visible:underline max-sm:min-h-16 max-sm:text-[17px]">
            {question}
            <PlusIcon
              aria-hidden
              strokeWidth={2.6}
              className="size-[22px] shrink-0 transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none"
            />
          </summary>
          <p className="m-0 mb-[22px] max-w-prose text-pop-soft text-pretty">
            {answer}
          </p>
        </details>
      ))}
    </div>
  );
}
