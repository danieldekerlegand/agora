import type { ReactNode } from 'react';

const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b/g;

/** JSON text with its keys, strings and values told apart. The text itself is untouched. */
export function Json({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(TOKEN)) {
    const [whole, quoted, colon] = match;
    const kind = quoted === undefined ? 'value' : colon === undefined ? 'string' : 'key';
    const token = kind === 'key' ? quoted! : whole;
    parts.push(
      text.slice(at, match.index),
      <span key={match.index} className={`studio-json-${kind}`}>
        {token}
      </span>,
    );
    at = match.index + token.length;
  }
  return [...parts, text.slice(at)];
}
