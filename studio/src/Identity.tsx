/**
 * An identity, cut in the middle where it does not fit: the end is the part that tells one
 * participant from the next. All of it is in the text, and shown on hover.
 */
export function Identity({ children }: { children: string }) {
  const end = children.slice(children.lastIndexOf(':') + 1).slice(-24);
  return (
    <span className="identity studio-identity" title={children}>
      <span>{children.slice(0, children.length - end.length)}</span>
      <span>{end}</span>
    </span>
  );
}
