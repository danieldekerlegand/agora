/**
 * Text cut in the middle where it does not fit, since the end is often the part that tells one
 * participant from the next. All of it is in the text, and shown on hover.
 */
function Cut({ text, end, className }: { text: string; end: string; className: string }) {
  return (
    <span className={`${className} studio-cut`} title={text}>
      <span>{text.slice(0, text.length - end.length)}</span>
      <span>{end}</span>
    </span>
  );
}

export function Identity({ children }: { children: string }) {
  const end = children.slice(children.lastIndexOf(':') + 1).slice(-24);
  return <Cut className="identity" text={children} end={end} />;
}

/** What a participant is called. Its last word is kept, unless that is most of it. */
export function Name({ children }: { children: string }) {
  const last = children.slice(children.lastIndexOf(' ') + 1);
  return <Cut className="label" text={children} end={last.length <= 12 && last !== children ? last : ''} />;
}
