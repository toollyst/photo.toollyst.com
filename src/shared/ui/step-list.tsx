/** How-to steps as cards. An `ol`, so search engines still read them as ordered steps. */
export function StepList({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {steps.map((text) => (
        <li key={text} className="rounded-2xl border p-4 text-sm">
          {text}
        </li>
      ))}
    </ol>
  );
}
