/** How-to steps as cards. An `ol`, so search engines still read them as ordered steps. */
export function StepList({ steps }: { steps: readonly string[] }) {
  return (
    // Columns by the room there is, not the screen: the canvas can be narrow.
    <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(12rem,100%),1fr))] gap-3">
      {steps.map((text) => (
        <li key={text} className="rounded-2xl border p-4 text-sm">
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}
