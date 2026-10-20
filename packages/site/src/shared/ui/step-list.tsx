/** How-to steps, numbered down the page. An `ol`, so search engines still read them as ordered steps. */
export function StepList({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="grid grid-cols-1 border-t">
      {steps.map((text, index) => (
        <li
          key={text}
          className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-baseline gap-3 border-b py-5"
        >
          <span className="font-mono text-sm text-brand">
            {String(index + 1).padStart(2, '0')}
          </span>
          <p className="text-lg text-pretty [overflow-wrap:anywhere]">{text}</p>
        </li>
      ))}
    </ol>
  );
}
