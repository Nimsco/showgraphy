import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export type MentionPerson = { username: string };

export function MentionText({ content, mentions = [] }: { content: string; mentions?: MentionPerson[] }) {
  const usernames = new Set(mentions.map((person) => person.username.toLowerCase()));
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const match of content.matchAll(/@[a-z0-9_]{3,24}/gi)) {
    const index = match.index ?? 0;
    if (index > cursor) pieces.push(content.slice(cursor, index));
    const username = match[0].slice(1);
    pieces.push(usernames.has(username.toLowerCase())
      ? <Link key={`${index}-${username}`} className="mention-link" to={`/u/${encodeURIComponent(username)}`}>{match[0]}</Link>
      : match[0]);
    cursor = index + match[0].length;
  }
  if (cursor < content.length) pieces.push(content.slice(cursor));
  return <>{pieces}</>;
}
