/** Questions that open in place. Answers stay in the static HTML while closed. */
export function FaqList({
  items,
}: {
  items: readonly (readonly [question: string, answer: string])[];
}) {
  return (
    <div className="divide-y border-y">
      {items.map(([question, answer]) => (
        <details key={question} className="group py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
            {question}
            <span className="shrink-0 font-mono text-muted-foreground group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">
            {answer}
          </p>
        </details>
      ))}
    </div>
  );
}
