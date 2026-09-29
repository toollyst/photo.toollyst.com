/** Numbered how-to steps as cards. An `ol`, so search engines can read it as a list. */
export function StepList({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {steps.map((text, index) => (
        <li
          key={text}
          className="grid content-start gap-2 rounded-2xl border p-4 text-sm"
        >
          <span className="grid size-6 place-items-center rounded-lg bg-muted font-mono text-xs font-semibold">
            {index + 1}
          </span>
          {text}
        </li>
      ))}
    </ol>
  );
}
