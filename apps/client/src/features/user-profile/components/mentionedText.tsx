import { findMentionsOf } from "@openbts/shared/commentMentions";
import type { CommentMention } from "@openbts/shared/contract";
import type { ReactNode } from "react";

import { UserLink } from "./userLink";

type MentionedTextProps = {
  text: string;
  mentions: CommentMention[];
};

export function MentionedText({ text, mentions }: MentionedTextProps) {
  if (mentions.length === 0) return text;

  const usersByName = new Map(mentions.map(({ username, user }) => [username, user]));
  const parts: ReactNode[] = [];
  let end = 0;
  for (const { index, name } of findMentionsOf(new Set(usersByName.keys()), text)) {
    parts.push(
      text.slice(end, index),
      <UserLink key={index} user={usersByName.get(name.toLowerCase())} className="font-medium text-primary">
        @{name}
      </UserLink>,
    );
    end = index + name.length + 1;
  }
  parts.push(text.slice(end));
  return parts;
}
